/**
 * Host-side history operations: overview, trash, restore, and permanent purge.
 * The class owns one mutation queue, validates every target against the
 * stored-session catalog, and moves real directories only after all safety
 * checks pass. It keeps Node I/O behind dependency getters so tests can drive
 * it with temporary directories and fake DSH services.
 * @module dsh-chat-history-cleaner/host-operations
 */

import { randomUUID } from 'node:crypto'
import { lstat, readdir, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { looksAbsolute, type CleanerConfig } from '../config.ts'
import type {
  Logger,
  PersistenceSnapshotLike,
  ProfileContextLike,
  SessionControllerLike,
  SessionPersistenceLike,
  SessionStoreLike,
  SessionSummaryLike,
  WorkspaceRegistryLike,
} from '../dsh.ts'
import {
  TRASH_FORMAT_VERSION,
  titleOf,
  type BlockedReason,
  type MutationValue,
  type OperationResult,
  type OverviewValue,
  type SessionRowView,
  type TrashEntryView,
  type TrashItemRequest,
  type TrashMeta,
  type TrashMetaSession,
  type TrashSessionView,
  type TrashSource,
} from '../shared/types.ts'
import {
  assertNoSymlinkComponents,
  assertRealDirectory,
  assertSafeSegment,
  encodeDirName,
  ensureDirectory,
  fileSize,
  HistoryError,
  isPathInside,
  isRealDirectory,
  readJsonFile,
  removeRealDirectory,
  resolveRelativeSessionPath,
  sessionPathParts,
  writeJsonAtomic,
  type SessionPathParts,
} from './paths.ts'

/** Services the operations resolve lazily, once per request. */
export interface HistoryDeps {
  readonly persistence: () => SessionPersistenceLike | undefined
  readonly sessionController: () => SessionControllerLike | undefined
  readonly sessions: () => SessionStoreLike | undefined
  readonly workspaceRegistry: () => WorkspaceRegistryLike | undefined
  readonly profileContext: () => ProfileContextLike | undefined
  readonly config: CleanerConfig
  readonly logger: Logger
  readonly now?: () => number
  /** Test seam for filesystem rename failures; defaults to `fs.rename`. */
  readonly renameFile?: (from: string, to: string) => Promise<void>
}

/** One loaded Session snapshot enriched with list metadata and path facts. */
interface LoadedSession {
  readonly snapshot: PersistenceSnapshotLike
  readonly summary?: SessionSummaryLike
  readonly sizeBytes: number
  readonly parts?: SessionPathParts
  readonly live: boolean
  readonly running: boolean
  readonly updatedAt: number
}

/** One directory move planned by a trash request. */
interface PlannedMove {
  readonly id: string
  readonly title?: string
  readonly originalDir: string
  readonly storedRoot: string
  readonly relativePath: string
  readonly storedDirName: string
  readonly sizeBytes: number
  readonly origin?: 'subagent'
  readonly parentSession?: string
  readonly cwd?: string
  readonly createdAt?: number
  readonly archived: boolean
  readonly pinned: boolean
}

/** One validated trash request group (a requested Session plus its subagents). */
interface TrashGroup {
  readonly requestedId: string
  readonly title?: string
  readonly moves: readonly PlannedMove[]
}

function timeoutSignal(parent: AbortSignal | undefined, ms: number): AbortSignal {
  const timer = AbortSignal.timeout(ms)
  return parent === undefined ? timer : AbortSignal.any([parent, timer])
}

async function fileMtime(path: string): Promise<number> {
  try {
    return (await lstat(path)).mtimeMs
  } catch {
    return 0
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch {
    return false
  }
}

function formatTimestamp(ms: number): string {
  const date = new Date(ms)
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0')
  return `${String(date.getUTCFullYear())}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`
    + `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}${pad(date.getUTCMilliseconds(), 3)}Z`
}

function titleFromSummary(summary: SessionSummaryLike | undefined, snapshot: PersistenceSnapshotLike): string {
  const projected = summary?.projections?.values?.title
  return titleOf(typeof projected === 'string' ? projected : undefined, snapshot.header.cwd, snapshot.header.id)
}

function titleResult(title: string | undefined, fallback: string): { title: string } {
  const chosen = title?.trim()
  return { title: chosen === undefined || chosen === '' ? fallback : chosen }
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  const candidate = record[key]
  return typeof candidate === 'string' && candidate !== '' ? candidate : undefined
}

function optionalNumber(record: Record<string, unknown>, key: string): number | undefined {
  const candidate = record[key]
  return typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0 ? candidate : undefined
}

function parseMetaSession(value: unknown): TrashMetaSession {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HistoryError('invalid', 'trash meta session is not an object')
  }
  const record = value as Record<string, unknown>
  const id = optionalString(record, 'id')
  const relativePath = optionalString(record, 'relativePath')
  const storedRoot = optionalString(record, 'storedRoot')
  const storedDirName = optionalString(record, 'storedDirName')
  if (id === undefined || id.length > 300) throw new HistoryError('invalid', 'trash meta session id is invalid')
  if (relativePath === undefined) throw new HistoryError('invalid', 'trash meta session path is missing')
  if (storedRoot === undefined || !looksAbsolute(storedRoot)) throw new HistoryError('invalid', 'trash meta root is invalid')
  if (storedDirName === undefined) throw new HistoryError('invalid', 'trash meta directory is missing')
  assertSafeSegment(storedDirName, 'stored session directory')
  const parts = relativePath.split('/')
  if (parts.length !== 2) throw new HistoryError('invalid', 'trash meta session path is not two segments')
  assertSafeSegment(parts[0] ?? '', 'project directory')
  assertSafeSegment(parts[1] ?? '', 'session directory')
  const title = optionalString(record, 'title')
  const cwd = optionalString(record, 'cwd')
  const createdAt = optionalNumber(record, 'createdAt')
  const sizeBytes = optionalNumber(record, 'sizeBytes')
  const parentSession = optionalString(record, 'parentSession')
  return {
    id,
    ...title === undefined ? {} : { title },
    ...cwd === undefined ? {} : { cwd },
    ...createdAt === undefined ? {} : { createdAt },
    ...sizeBytes === undefined ? {} : { sizeBytes },
    ...record.origin === 'subagent' ? { origin: 'subagent' as const } : {},
    ...parentSession === undefined ? {} : { parentSession },
    relativePath,
    storedRoot,
    storedDirName,
    ...record.archived === true ? { archived: true } : {},
    ...record.pinned === true ? { pinned: true } : {},
  }
}

function parseTrashMeta(value: unknown): TrashMeta {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HistoryError('invalid', 'trash meta is not an object')
  }
  const record = value as Record<string, unknown>
  if (record.version !== TRASH_FORMAT_VERSION) throw new HistoryError('invalid', 'unsupported trash meta version')
  if (typeof record.deletedAt !== 'number' || !Number.isFinite(record.deletedAt)) {
    throw new HistoryError('invalid', 'trash meta has no deletion time')
  }
  if (!Array.isArray(record.sessions) || record.sessions.length === 0) {
    throw new HistoryError('invalid', 'trash meta has no sessions')
  }
  const source = record.source === 'menu' || record.source === 'settings' ? record.source : undefined
  return {
    version: TRASH_FORMAT_VERSION,
    deletedAt: record.deletedAt,
    ...source === undefined ? {} : { source },
    sessions: record.sessions.map(parseMetaSession),
  }
}

/**
 * One full history-cleaner runtime. Route handlers call these methods; the
 * class serializes every mutation so two requests cannot move or remove the
 * same entry concurrently.
 */
export class HistoryOperations {
  private tail: Promise<unknown> = Promise.resolve()
  private readonly renameFile: (from: string, to: string) => Promise<void>

  constructor(private readonly deps: HistoryDeps) {
    this.renameFile = deps.renameFile ?? rename
  }

  private get config(): CleanerConfig {
    return this.deps.config
  }

  private get logger(): Logger {
    return this.deps.logger
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private home(): string | undefined {
    return this.deps.profileContext()?.home
  }

  private trashRoot(): string {
    const configured = this.config.trashDir
    if (configured !== undefined) return resolve(configured)
    const home = this.home()
    if (home === undefined) {
      throw new HistoryError('unavailable', 'cannot resolve the trash directory without a profile home; set config.trashDir')
    }
    return join(home, 'trash', 'chat-history')
  }

  private requirePersistence(): SessionPersistenceLike {
    const persistence = this.deps.persistence()
    if (persistence === undefined) throw new HistoryError('unavailable', 'session persistence is unavailable')
    return persistence
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.tail.then(operation, operation)
    this.tail = run.then(() => undefined, () => undefined)
    return run
  }

  private async loadSessions(signal?: AbortSignal): Promise<LoadedSession[]> {
    const persistence = this.requirePersistence()
    let snapshots: readonly PersistenceSnapshotLike[]
    try {
      snapshots = await persistence.list(signal === undefined ? {} : { signal })
    } catch (error) {
      throw new HistoryError('failed', 'cannot list stored sessions', { cause: error })
    }
    let summaryMap = new Map<string, SessionSummaryLike>()
    const controller = this.deps.sessionController()
    if (controller !== undefined) {
      try {
        const value = await controller.list({}, timeoutSignal(signal, 8000))
        summaryMap = new Map(value.items.map(item => [item.sessionId, item]))
      } catch (error) {
        this.logger.warn(`session-controller list failed; titles fall back to cwd: ${errorMessage(error)}`)
      }
    }
    const store = this.deps.sessions()
    return await Promise.all(snapshots.map(async (snapshot) => {
      const id = snapshot.header.id
      const summary = summaryMap.get(id)
      const location = snapshot.location
      const parts = location !== undefined && location.kind === 'jsonl' ? sessionPathParts(location.path) : undefined
      const sizeBytes = snapshot.sizeBytes ?? (location === undefined ? 0 : await fileSize(location.path))
      const live = store?.get(id) !== undefined || summary?.agentAvailable === true || summary?.running === true
      const running = summary?.running === true
      const updatedAt = summary?.updatedAt ?? (location === undefined ? snapshot.header.createdAt : await fileMtime(location.path))
      return {
        snapshot,
        ...summary === undefined ? {} : { summary },
        sizeBytes,
        ...parts === undefined ? {} : { parts },
        live,
        running,
        updatedAt,
      }
    }))
  }

  private currentSessionsRoot(sessions: readonly LoadedSession[]): string | undefined {
    for (const session of sessions) {
      if (session.parts !== undefined) return session.parts.root
    }
    const home = this.home()
    return home === undefined ? undefined : join(home, 'sessions')
  }

  private childrenMap(sessions: readonly LoadedSession[]): Map<string, LoadedSession[]> {
    const children = new Map<string, LoadedSession[]>()
    for (const session of sessions) {
      const parent = session.snapshot.header.parentSession
      if (parent === undefined || session.snapshot.header.origin !== 'subagent') continue
      const list = children.get(parent) ?? []
      list.push(session)
      children.set(parent, list)
    }
    return children
  }

  private descendantsOf(id: string, children: Map<string, LoadedSession[]>): LoadedSession[] {
    const out: LoadedSession[] = []
    const seen = new Set<string>([id])
    const stack = [id]
    while (stack.length > 0) {
      const current = stack.pop()
      if (current === undefined) break
      for (const child of children.get(current) ?? []) {
        const childId = child.snapshot.header.id
        if (seen.has(childId)) continue
        seen.add(childId)
        out.push(child)
        stack.push(childId)
      }
    }
    return out
  }

  private async assertTrashRootSafe(trashRoot: string, sessions: readonly LoadedSession[]): Promise<void> {
    const sessionsRoot = this.currentSessionsRoot(sessions)
    if (sessionsRoot === undefined) return
    const trash = resolve(trashRoot)
    const root = resolve(sessionsRoot)
    if (trash === root || isPathInside(trash, root) || isPathInside(root, trash)) {
      throw new HistoryError('unsafe', 'the trash directory must not overlap the sessions directory')
    }
  }

  private async readTrashEntries(): Promise<TrashEntryView[]> {
    const root = this.trashRoot()
    let entries
    try {
      entries = await readdir(root, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      this.logger.warn(`cannot read trash directory: ${errorMessage(error)}`)
      return []
    }
    const views: TrashEntryView[] = []
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      const name = entry.name
      try {
        assertSafeSegment(name, 'trash entry')
      } catch {
        continue
      }
      const entryDir = join(root, name)
      try {
        const meta = parseTrashMeta(await readJsonFile(join(entryDir, 'meta.json')))
        const sessions: TrashSessionView[] = meta.sessions.map(session => ({
          id: session.id,
          ...session.title === undefined ? {} : { title: session.title },
          ...session.sizeBytes === undefined ? {} : { sizeBytes: session.sizeBytes },
        }))
        views.push({
          entry: name,
          deletedAt: meta.deletedAt,
          totalBytes: meta.sessions.reduce((sum, session) => sum + (session.sizeBytes ?? 0), 0),
          sessionCount: meta.sessions.length,
          sessions,
        })
      } catch (error) {
        this.logger.warn(`trash entry ${name} is invalid: ${errorMessage(error)}`)
        views.push({ entry: name, deletedAt: 0, totalBytes: 0, sessionCount: 0, sessions: [], invalid: true })
      }
    }
    return views.sort((left, right) => right.deletedAt - left.deletedAt)
  }

  /**
   * Read the full settings-page overview: top-level Sessions, their subagent
   * aggregate sizes, and every trash entry.
   * @param signal - caller cancellation.
   */
  async overview(signal?: AbortSignal): Promise<OverviewValue> {
    const sessions = await this.loadSessions(signal)
    const children = this.childrenMap(sessions)
    const registry = this.deps.workspaceRegistry()
    const archived = new Set(registry?.archivedSessionIds ?? [])
    const pinned = new Set(registry?.pinnedSessionIds ?? [])
    const rows: SessionRowView[] = []
    for (const session of sessions) {
      const header = session.snapshot.header
      if (header.origin === 'subagent') continue
      const id = header.id
      const descendants = this.descendantsOf(id, children)
      const childBytes = descendants.reduce((sum, child) => sum + child.sizeBytes, 0)
      const childLive = descendants.some(child => child.live)
      const unsupported = session.parts === undefined || descendants.some(child => child.parts === undefined)
      const blockedReason: BlockedReason | undefined = session.live
        ? 'live'
        : childLive
          ? 'child-live'
          : unsupported
            ? 'unsupported-storage'
            : undefined
      const title = titleFromSummary(session.summary, session.snapshot)
      rows.push({
        id,
        title,
        displayTitle: title,
        ...header.cwd === undefined ? {} : { cwd: header.cwd },
        createdAt: header.createdAt,
        updatedAt: session.updatedAt,
        sizeBytes: session.sizeBytes + childBytes,
        childCount: descendants.length,
        childBytes,
        archived: archived.has(id),
        pinned: pinned.has(id),
        live: session.live,
        running: session.running,
        ...session.snapshot.formatStatus === undefined ? {} : { formatStatus: session.snapshot.formatStatus },
        deletable: blockedReason === undefined,
        ...blockedReason === undefined ? {} : { blockedReason },
      })
    }
    rows.sort((left, right) => right.updatedAt - left.updatedAt || left.title.localeCompare(right.title))
    let trash: TrashEntryView[] = []
    try {
      await this.assertTrashRootSafe(this.trashRoot(), sessions)
      trash = await this.readTrashEntries()
    } catch (error) {
      this.logger.warn(`trash overview skipped: ${errorMessage(error)}`)
    }
    return {
      version: 1,
      sessions: rows,
      trash,
      totals: {
        sessions: rows.length,
        bytes: rows.reduce((sum, row) => sum + row.sizeBytes, 0),
        trashEntries: trash.length,
        trashBytes: trash.reduce((sum, entry) => sum + entry.totalBytes, 0),
      },
    }
  }

  /**
   * Move the requested Sessions and their subagent descendants into one new
   * trash entry. Runs after the overview snapshot so the same query-only code
   * determines what is deletable.
   * @param items - requested Session identities and optional titles.
   * @param source - diagnostics origin recorded in `meta.json`.
   */
  async trash(items: readonly TrashItemRequest[], source: TrashSource = 'menu'): Promise<MutationValue> {
    return await this.enqueue(async () => {
      const unique: TrashItemRequest[] = []
      const seen = new Set<string>()
      for (const item of items) {
        if (typeof item.id !== 'string' || item.id === '' || item.id.length > 300) {
          throw new HistoryError('invalid', 'each item must carry a non-empty session id')
        }
        if (seen.has(item.id)) continue
        seen.add(item.id)
        unique.push(item)
      }
      if (unique.length === 0) throw new HistoryError('invalid', 'no sessions requested')
      if (unique.length > this.config.maxBatch) {
        throw new HistoryError('invalid', `at most ${String(this.config.maxBatch)} sessions may be moved at once`)
      }
      const sessions = await this.loadSessions()
      const byId = new Map(sessions.map(session => [session.snapshot.header.id, session]))
      const children = this.childrenMap(sessions)
      const trashRoot = this.trashRoot()
      await this.assertTrashRootSafe(trashRoot, sessions)
      const registry = this.deps.workspaceRegistry()
      const archived = new Set(registry?.archivedSessionIds ?? [])
      const pinned = new Set(registry?.pinnedSessionIds ?? [])
      const results: OperationResult[] = []
      const groups: TrashGroup[] = []
      const requestedSet = new Set(unique.map(item => item.id))
      for (const item of unique) {
        const session = byId.get(item.id)
        if (session === undefined) {
          results.push({ id: item.id, code: 'not-found', ...item.title === undefined ? {} : { title: item.title } })
          continue
        }
        const header = session.snapshot.header
        if (header.origin === 'subagent') {
          results.push({ id: item.id, code: 'subagent', message: 'subagent sessions cannot be deleted individually' })
          continue
        }
        let parent = header.parentSession
        const guard = new Set<string>()
        let hasRequestedAncestor = false
        while (parent !== undefined && !guard.has(parent)) {
          if (requestedSet.has(parent)) {
            hasRequestedAncestor = true
            break
          }
          guard.add(parent)
          parent = byId.get(parent)?.snapshot.header.parentSession
        }
        if (hasRequestedAncestor) continue
        if (session.live) {
          results.push({ id: item.id, code: 'live', ...titleResult(item.title, titleFromSummary(session.summary, session.snapshot)) })
          continue
        }
        const descendants = this.descendantsOf(item.id, children)
        if (descendants.some(child => child.live)) {
          results.push({ id: item.id, code: 'child-live', ...titleResult(item.title, titleFromSummary(session.summary, session.snapshot)) })
          continue
        }
        const groupSessions = [session, ...descendants]
        const unsupported = groupSessions.find(candidate => candidate.parts === undefined)
        if (unsupported !== undefined) {
          results.push({
            id: item.id,
            code: 'unsupported-storage',
            message: 'this backend does not keep one JSONL artifact per session',
          })
          continue
        }
        const roots = new Set(groupSessions.map(candidate => candidate.parts?.root))
        if (roots.size !== 1) {
          results.push({ id: item.id, code: 'unsupported-storage', message: 'the sessions span multiple persistence roots' })
          continue
        }
        const moves: PlannedMove[] = []
        const storedNames = new Set<string>()
        let supported = true
        for (const candidate of groupSessions) {
          const parts = candidate.parts
          if (parts === undefined) {
            supported = false
            break
          }
          const originalDir = join(parts.root, parts.projectName, parts.sessionName)
          if (!await isRealDirectory(originalDir)) {
            supported = false
            break
          }
          let storedDirName = encodeDirName(candidate.snapshot.header.id)
          let suffix = 1
          while (storedNames.has(storedDirName)) {
            storedDirName = `${encodeDirName(candidate.snapshot.header.id)}-${String(suffix)}`
            suffix += 1
          }
          storedNames.add(storedDirName)
          moves.push({
            id: candidate.snapshot.header.id,
            title: titleFromSummary(candidate.summary, candidate.snapshot),
            originalDir,
            storedRoot: parts.root,
            relativePath: parts.relativePath,
            storedDirName,
            sizeBytes: candidate.sizeBytes,
            ...candidate.snapshot.header.origin === undefined ? {} : { origin: candidate.snapshot.header.origin },
            ...candidate.snapshot.header.parentSession === undefined ? {} : { parentSession: candidate.snapshot.header.parentSession },
            ...candidate.snapshot.header.cwd === undefined ? {} : { cwd: candidate.snapshot.header.cwd },
            createdAt: candidate.snapshot.header.createdAt,
            archived: archived.has(candidate.snapshot.header.id),
            pinned: pinned.has(candidate.snapshot.header.id),
          })
        }
        if (!supported) {
          results.push({
            id: item.id,
            code: 'unsupported-storage',
            message: 'a session directory is missing, a symlink, or not a directory',
          })
          continue
        }
        groups.push({ requestedId: item.id, title: titleFromSummary(session.summary, session.snapshot), moves })
      }
      if (groups.length === 0) {
        return { ok: results.every(result => result.code === 'not-found'), results }
      }
      const roots = new Set(groups.flatMap(group => group.moves.map(move => move.storedRoot)))
      if (roots.size !== 1) {
        for (const group of groups) {
          results.push({ id: group.requestedId, code: 'failed', ...titleResult(group.title, group.requestedId), message: 'selected sessions span multiple persistence roots' })
        }
        return { ok: false, results }
      }
      const entryName = `${formatTimestamp(this.now())}-${randomUUID().replace(/-/gu, '').slice(0, 8)}`
      const entryDir = join(trashRoot, entryName)
      const entrySessionsDir = join(entryDir, 'sessions')
      const moved: PlannedMove[] = []
      try {
        await ensureDirectory(entrySessionsDir)
        for (const group of groups) {
          for (const move of group.moves) {
            await this.renameFile(move.originalDir, join(entrySessionsDir, move.storedDirName))
            moved.push(move)
          }
        }
        const meta: TrashMeta = {
          version: TRASH_FORMAT_VERSION,
          deletedAt: this.now(),
          source,
          sessions: moved.map(move => ({
            id: move.id,
            ...move.title === undefined ? {} : { title: move.title },
            ...move.cwd === undefined ? {} : { cwd: move.cwd },
            ...move.createdAt === undefined ? {} : { createdAt: move.createdAt },
            ...move.sizeBytes === undefined ? {} : { sizeBytes: move.sizeBytes },
            ...move.origin === undefined ? {} : { origin: move.origin },
            ...move.parentSession === undefined ? {} : { parentSession: move.parentSession },
            relativePath: move.relativePath,
            storedRoot: move.storedRoot,
            storedDirName: move.storedDirName,
            ...move.archived ? { archived: true } : {},
            ...move.pinned ? { pinned: true } : {},
          })),
        }
        await writeJsonAtomic(join(entryDir, 'meta.json'), meta)
      } catch (error) {
        this.logger.warn(`trash move failed; rolling back: ${errorMessage(error)}`)
        for (const move of moved.reverse()) {
          try {
            await ensureDirectory(dirname(move.originalDir))
            await this.renameFile(join(entrySessionsDir, move.storedDirName), move.originalDir)
          } catch (rollbackError) {
            this.logger.warn(`rollback failed for ${move.id}: ${errorMessage(rollbackError)}`)
          }
        }
        await rm(entryDir, { recursive: true, force: true }).catch(() => undefined)
        for (const group of groups) {
          results.push({ id: group.requestedId, code: 'failed', ...titleResult(group.title, group.requestedId), message: errorMessage(error) })
        }
        return { ok: false, results }
      }
      const movedIds = moved.map(move => move.id)
      await this.removeProjectionCache(movedIds)
      for (const group of groups) {
        const groupIds = group.moves.map(move => move.id)
        const groupBytes = group.moves.reduce((sum, move) => sum + move.sizeBytes, 0)
        results.push({
          id: group.requestedId,
          code: 'moved',
          ...titleResult(group.title, group.requestedId),
          sizeBytes: groupBytes,
          movedSessionIds: groupIds,
        })
      }
      const bytes = moved.reduce((sum, move) => sum + move.sizeBytes, 0)
      this.logger.info(`moved ${String(moved.length)} session(s) to trash ${entryName} (${String(bytes)} bytes)`)
      return { ok: results.every(result => result.code === 'moved' || result.code === 'not-found'), results, trashEntry: entryName, bytes }
    })
  }

  /**
   * Restore one or more trash entries to the current sessions root.
   * @param entries - trash entry names.
   */
  async restore(entries: readonly string[]): Promise<MutationValue> {
    return await this.enqueue(async () => {
      const names = this.uniqueEntryNames(entries)
      const sessions = await this.loadSessions()
      const trashRoot = this.trashRoot()
      await this.assertTrashRootSafe(trashRoot, sessions)
      const currentRoot = this.currentSessionsRoot(sessions)
      if (currentRoot === undefined) {
        throw new HistoryError('unavailable', 'cannot resolve the sessions root for restore')
      }
      await ensureDirectory(currentRoot)
      const results: OperationResult[] = []
      for (const entry of names) {
        const entryDir = join(trashRoot, entry)
        if (!isPathInside(trashRoot, entryDir) && resolve(trashRoot) !== resolve(entryDir)) {
          results.push({ id: entry, code: 'invalid-entry', message: 'entry is outside the trash directory' })
          continue
        }
        let meta: TrashMeta
        try {
          await assertRealDirectory(entryDir, 'trash entry')
          await assertNoSymlinkComponents(trashRoot, entryDir)
          meta = parseTrashMeta(await readJsonFile(join(entryDir, 'meta.json')))
        } catch (error) {
          results.push({ id: entry, code: 'invalid-entry', message: errorMessage(error) })
          continue
        }
        const remaining: TrashMetaSession[] = []
        let restored = 0
        let restoreError: string | undefined
        for (const session of meta.sessions) {
          try {
            const target = resolveRelativeSessionPath(currentRoot, session.relativePath)
            const entrySessionDir = join(entryDir, 'sessions', session.storedDirName)
            await assertRealDirectory(entrySessionDir, 'trashed session directory')
            await assertNoSymlinkComponents(entryDir, entrySessionDir)
            if (await pathExists(target.sessionDir)) {
              remaining.push(session)
              restoreError ??= `target already exists: ${session.relativePath}`
              continue
            }
            await assertNoSymlinkComponents(currentRoot, target.projectDir)
            await ensureDirectory(target.projectDir)
            await this.renameFile(entrySessionDir, target.sessionDir)
            restored += 1
          } catch (error) {
            remaining.push(session)
            restoreError ??= errorMessage(error)
          }
        }
        if (remaining.length === 0) {
          try {
            await removeRealDirectory(entryDir, 'trash entry')
          } catch (error) {
            this.logger.warn(`restored ${entry} but could not remove its empty trash entry: ${errorMessage(error)}`)
          }
          results.push({ id: entry, code: 'restored', ...restored > 0 ? { message: `restored ${String(restored)} session(s)` } : {} })
        } else {
          await writeJsonAtomic(join(entryDir, 'meta.json'), { ...meta, sessions: remaining })
          results.push({
            id: entry,
            code: 'failed',
            message: restoreError ?? `restored ${String(restored)} session(s); ${String(remaining.length)} could not be restored`,
          })
        }
      }
      const restoredAny = results.some(result => result.code === 'restored')
      if (restoredAny) this.logger.info(`restored ${String(results.filter(result => result.code === 'restored').length)} trash entr(ies)`)
      return { ok: results.every(result => result.code === 'restored'), results }
    })
  }

  /**
   * Permanently remove trash entries and clean dangling workspace references.
   * @param entries - named entries, or every entry when `all` is true.
   * @param all - remove every current trash entry.
   */
  async purge(entries?: readonly string[], all = false): Promise<MutationValue> {
    return await this.enqueue(async () => {
      const trashRoot = this.trashRoot()
      const names = all ? await this.listTrashEntryNames() : this.uniqueEntryNames(entries ?? [])
      if (names.length === 0) {
        if (all) return { ok: true, results: [] }
        throw new HistoryError('invalid', 'no trash entries requested')
      }
      if (names.length > this.config.maxBatch) {
        throw new HistoryError('invalid', `at most ${String(this.config.maxBatch)} entries may be purged at once`)
      }
      const results: OperationResult[] = []
      for (const entry of names) {
        const entryDir = join(trashRoot, entry)
        if (!isPathInside(trashRoot, entryDir) && resolve(trashRoot) !== resolve(entryDir)) {
          results.push({ id: entry, code: 'invalid-entry', message: 'entry is outside the trash directory' })
          continue
        }
        const metaIds = await this.trashEntrySessionIds(entryDir)
        try {
          if (!await isRealDirectory(entryDir)) {
            results.push({ id: entry, code: 'not-found' })
            continue
          }
          await assertNoSymlinkComponents(trashRoot, entryDir)
          await removeRealDirectory(entryDir, 'trash entry')
          await this.cleanupWorkspaceReferences(metaIds)
          results.push({ id: entry, code: 'purged', ...metaIds.length === 0 ? {} : { movedSessionIds: metaIds } })
        } catch (error) {
          results.push({ id: entry, code: 'failed', message: errorMessage(error) })
        }
      }
      this.logger.info(`purged ${String(results.filter(result => result.code === 'purged').length)} trash entr(ies)`)
      return { ok: results.every(result => result.code === 'purged'), results }
    })
  }

  private uniqueEntryNames(entries: readonly string[]): string[] {
    const names: string[] = []
    const seen = new Set<string>()
    for (const entry of entries) {
      if (typeof entry !== 'string') throw new HistoryError('invalid', 'each trash entry must be a string')
      assertSafeSegment(entry, 'trash entry')
      if (seen.has(entry)) continue
      seen.add(entry)
      names.push(entry)
    }
    if (names.length === 0) throw new HistoryError('invalid', 'no trash entries requested')
    if (names.length > this.config.maxBatch) {
      throw new HistoryError('invalid', `at most ${String(this.config.maxBatch)} entries may be handled at once`)
    }
    return names
  }

  private async listTrashEntryNames(): Promise<string[]> {
    const root = this.trashRoot()
    try {
      const entries = await readdir(root, { withFileTypes: true })
      return entries
        .filter(entry => entry.isDirectory() && !entry.isSymbolicLink())
        .map(entry => entry.name)
        .filter((name) => {
          try {
            assertSafeSegment(name, 'trash entry')
            return true
          } catch {
            return false
          }
        })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new HistoryError('failed', 'cannot list the trash directory', { cause: error })
    }
  }

  private async trashEntrySessionIds(entryDir: string): Promise<string[]> {
    try {
      const meta = parseTrashMeta(await readJsonFile(join(entryDir, 'meta.json')))
      return meta.sessions.map(session => session.id)
    } catch {
      return []
    }
  }

  private async cleanupWorkspaceReferences(ids: readonly string[]): Promise<void> {
    const registry = this.deps.workspaceRegistry()
    const persistence = this.deps.persistence()
    if (registry === undefined || persistence === undefined || ids.length === 0) return
    for (const id of ids) {
      try {
        if (await persistence.stat(id) !== undefined) continue
        if (registry.archivedSessionIds.includes(id)) await registry.unarchiveSession(id)
        if (registry.pinnedSessionIds.includes(id)) await registry.unpinSession(id)
      } catch (error) {
        this.logger.warn(`cannot clean workspace references for ${id}: ${errorMessage(error)}`)
      }
    }
  }

  private async removeProjectionCache(ids: readonly string[]): Promise<void> {
    const home = this.home()
    if (home === undefined) return
    for (const id of ids) {
      if (!/^[A-Za-z0-9._-]{1,150}$/u.test(id)) continue
      try {
        await rm(join(home, 'storages', 'session_projcache', 'sessions', `${id}.json`), { force: true })
      } catch (error) {
        this.logger.warn(`cannot remove projection cache for ${id}: ${errorMessage(error)}`)
      }
    }
  }
}

/**
 * Format an unknown error for a route result or a log line.
 * @param error - thrown value.
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
