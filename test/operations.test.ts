import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { normalizeConfig } from '../src/config.ts'
import type {
  PersistenceSnapshotLike,
  SessionControllerLike,
  SessionPersistenceLike,
  SessionStoreLike,
  WorkspaceRegistryLike,
} from '../src/dsh.ts'
import { HistoryOperations } from '../src/host/operations.ts'
import { HistoryError } from '../src/host/paths.ts'
import type { SessionSummaryLike } from '../src/dsh.ts'
import type { TrashMeta } from '../src/shared/types.ts'

interface Env {
  readonly root: string
  readonly home: string
  readonly sessionsRoot: string
  readonly trashRoot: string
  readonly snapshots: PersistenceSnapshotLike[]
  readonly summaries: Map<string, SessionSummaryLike>
  readonly live: Set<string>
  readonly archived: Set<string>
  readonly pinned: Set<string>
  readonly registryCalls: string[]
  readonly warnings: string[]
}

interface SessionOptions {
  readonly size?: number
  readonly title?: string
  readonly cwd?: string
  readonly origin?: 'subagent'
  readonly parentSession?: string
}

async function makeEnv(t: { after(fn: () => Promise<void>): void }): Promise<Env> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-hcc-ops-'))
  t.after(async () => { await rm(root, { recursive: true, force: true }) })
  const home = join(root, 'home')
  const sessionsRoot = join(home, 'sessions')
  const trashRoot = join(root, 'trash')
  await mkdir(sessionsRoot, { recursive: true })
  return {
    root,
    home,
    sessionsRoot,
    trashRoot,
    snapshots: [],
    summaries: new Map(),
    live: new Set(),
    archived: new Set(),
    pinned: new Set(),
    registryCalls: [],
    warnings: [],
  }
}

async function addSession(env: Env, project: string, id: string, options: SessionOptions = {}): Promise<PersistenceSnapshotLike> {
  const sessionDir = join(env.sessionsRoot, project, id)
  await mkdir(sessionDir, { recursive: true })
  const logPath = join(sessionDir, 'session.v4.jsonl.zstd')
  const size = options.size ?? 100
  await writeFile(logPath, 'x'.repeat(size))
  const snapshot: PersistenceSnapshotLike = {
    header: {
      id,
      createdAt: 1_700_000_000_000,
      cwd: options.cwd ?? join(env.root, project),
      ...options.origin === undefined ? {} : { origin: options.origin },
      ...options.parentSession === undefined ? {} : { parentSession: options.parentSession },
    },
    formatStatus: 'current',
    sizeBytes: size,
    location: { kind: 'jsonl', path: logPath },
  }
  env.snapshots.push(snapshot)
  env.summaries.set(id, {
    sessionId: id,
    updatedAt: 1_700_000_000_000 + env.snapshots.length,
    running: false,
    blank: false,
    agentAvailable: false,
    ...options.origin === undefined ? {} : { origin: options.origin },
    ...options.parentSession === undefined ? {} : { parentSessionId: options.parentSession },
    projections: { values: { title: options.title ?? id } },
  })
  return snapshot
}

function makeOps(env: Env, options: { readonly trashDir?: string; readonly renameFile?: (from: string, to: string) => Promise<void> } = {}): HistoryOperations {
  const persistence: SessionPersistenceLike = {
    list: async () => env.snapshots,
    stat: async (id) => env.snapshots.find(snapshot => snapshot.header.id === id && existsSync(snapshot.location?.path ?? '')),
  }
  const controller: SessionControllerLike = {
    list: async () => ({ items: [...env.summaries.values()] }),
  }
  const store: SessionStoreLike = {
    get: id => env.live.has(id) ? { id } : undefined,
  }
  const registry: WorkspaceRegistryLike = {
    get archivedSessionIds() { return [...env.archived] },
    get pinnedSessionIds() { return [...env.pinned] },
    async unarchiveSession(id) {
      env.registryCalls.push(`unarchive:${id}`)
      env.archived.delete(id)
    },
    async unpinSession(id) {
      env.registryCalls.push(`unpin:${id}`)
      env.pinned.delete(id)
    },
  }
  return new HistoryOperations({
    persistence: () => persistence,
    sessionController: () => controller,
    sessions: () => store,
    workspaceRegistry: () => registry,
    profileContext: () => ({ home: env.home }),
    config: normalizeConfig({
      trashDir: options.trashDir ?? env.trashRoot,
      maxBatch: 20,
    }, message => env.warnings.push(message)),
    logger: { info: () => undefined, warn: message => env.warnings.push(message) },
    now: () => 1_700_000_000_000,
    ...options.renameFile === undefined ? {} : { renameFile: options.renameFile },
  })
}

async function onlyEntry(env: Env): Promise<string> {
  const entries = await readdir(env.trashRoot, { withFileTypes: true })
  const directories = entries.filter(entry => entry.isDirectory() && !entry.isSymbolicLink())
  assert.equal(directories.length, 1)
  return directories[0]!.name
}

async function readMeta(env: Env, entry: string): Promise<TrashMeta> {
  return JSON.parse(await readFile(join(env.trashRoot, entry, 'meta.json'), 'utf8')) as TrashMeta
}

test('trash moves a session and its cache, restore brings it back, purge removes it', async (t) => {
  const env = await makeEnv(t)
  const snapshot = await addSession(env, '--proj--', 'session-1', { size: 1234, title: 'Alpha' })
  const cache = join(env.home, 'storages', 'session_projcache', 'sessions', 'session-1.json')
  await mkdir(dirname(cache), { recursive: true })
  await writeFile(cache, '{}')
  const ops = makeOps(env)

  const moved = await ops.trash([{ id: 'session-1', title: 'Alpha' }], 'menu')
  assert.equal(moved.results[0]?.code, 'moved')
  assert.equal(existsSync(snapshot.location!.path), false)
  assert.equal(existsSync(cache), false)
  const entry = moved.trashEntry!
  const meta = await readMeta(env, entry)
  assert.equal(meta.version, 1)
  assert.equal(meta.sessions.length, 1)
  assert.equal(meta.sessions[0]?.title, 'Alpha')
  assert.equal(meta.sessions[0]?.relativePath, '--proj--/session-1')

  const restored = await ops.restore([entry])
  assert.equal(restored.results[0]?.code, 'restored')
  assert.equal(existsSync(snapshot.location!.path), true)
  assert.equal(existsSync(join(env.trashRoot, entry)), false)

  const trashedAgain = await ops.trash([{ id: 'session-1' }], 'settings')
  assert.equal(trashedAgain.results[0]?.code, 'moved')
  const purged = await ops.purge([trashedAgain.trashEntry!], false)
  assert.equal(purged.results[0]?.code, 'purged')
  assert.equal(existsSync(join(env.trashRoot, trashedAgain.trashEntry!)), false)
})

test('a parent session carries its subagent descendants into one trash entry', async (t) => {
  const env = await makeEnv(t)
  const parent = await addSession(env, '--proj--', 'parent', { size: 100, title: 'Parent' })
  const child = await addSession(env, '--proj--', 'child', { size: 50, title: 'Child', origin: 'subagent', parentSession: 'parent' })
  const ops = makeOps(env)

  const overview = await ops.overview()
  assert.equal(overview.sessions.length, 1)
  assert.equal(overview.sessions[0]?.id, 'parent')
  assert.equal(overview.sessions[0]?.childCount, 1)
  assert.equal(overview.sessions[0]?.sizeBytes, 150)

  const moved = await ops.trash([{ id: 'parent' }], 'menu')
  assert.equal(moved.results[0]?.code, 'moved')
  assert.deepEqual(new Set(moved.results[0]?.movedSessionIds), new Set(['parent', 'child']))
  assert.equal(existsSync(parent.location!.path), false)
  assert.equal(existsSync(child.location!.path), false)
  assert.equal((await readMeta(env, moved.trashEntry!)).sessions.length, 2)
})

test('live, running, subagent, unsupported, and unknown targets are refused', async (t) => {
  const env = await makeEnv(t)
  const parent = await addSession(env, '--proj--', 'parent', { title: 'Parent' })
  const child = await addSession(env, '--proj--', 'child', { origin: 'subagent', parentSession: 'parent', size: 10 })
  env.snapshots.push({
    header: { id: 'legacy', createdAt: 1_700_000_000_000 },
    location: { kind: 'sqlite', path: join(env.root, 'legacy.db') },
    sizeBytes: 1,
  })
  env.summaries.set('legacy', {
    sessionId: 'legacy', updatedAt: 1_700_000_000_000, running: false, blank: false, agentAvailable: false,
    projections: { values: { title: 'Legacy' } },
  })
  const ops = makeOps(env)

  env.live.add('parent')
  assert.equal((await ops.trash([{ id: 'parent' }], 'menu')).results[0]?.code, 'live')
  env.live.clear()

  env.live.add('child')
  assert.equal((await ops.trash([{ id: 'parent' }], 'menu')).results[0]?.code, 'child-live')
  assert.equal((await ops.trash([{ id: 'child' }], 'menu')).results[0]?.code, 'subagent')
  env.live.clear()

  assert.equal((await ops.trash([{ id: 'legacy' }], 'menu')).results[0]?.code, 'unsupported-storage')
  assert.equal((await ops.trash([{ id: 'missing' }], 'menu')).results[0]?.code, 'not-found')
  assert.equal(existsSync(parent.location!.path), true)
  assert.equal(existsSync(child.location!.path), true)

  const overview = await ops.overview()
  assert.equal(overview.sessions.find(row => row.id === 'legacy')?.deletable, false)
  assert.equal(overview.sessions.find(row => row.id === 'legacy')?.blockedReason, 'unsupported-storage')
})

test('a rename failure rolls every moved directory back', async (t) => {
  const env = await makeEnv(t)
  const first = await addSession(env, '--proj--', 'first', { size: 10 })
  const second = await addSession(env, '--proj--', 'second', { size: 20 })
  let calls = 0
  const renameFile = async (from: string, to: string): Promise<void> => {
    calls += 1
    if (calls === 2) throw new Error('injected rename failure')
    await rename(from, to)
  }
  const ops = makeOps(env, { renameFile })
  const value = await ops.trash([{ id: 'first' }, { id: 'second' }], 'settings')
  assert.equal(value.ok, false)
  assert.equal(value.results.every(result => result.code === 'failed'), true)
  assert.equal(existsSync(first.location!.path), true)
  assert.equal(existsSync(second.location!.path), true)
  assert.equal((await readdir(env.trashRoot)).length, 0)
})

test('restore reports an existing target and leaves the entry restorable', async (t) => {
  const env = await makeEnv(t)
  const snapshot = await addSession(env, '--proj--', 'session-1', { title: 'Alpha' })
  const ops = makeOps(env)
  const moved = await ops.trash([{ id: 'session-1' }], 'menu')
  const entry = moved.trashEntry!
  const originalDir = dirname(snapshot.location!.path)
  await mkdir(originalDir, { recursive: true })
  await writeFile(join(originalDir, 'session.v4.jsonl.zstd'), 'blocked')

  const blocked = await ops.restore([entry])
  assert.equal(blocked.results[0]?.code, 'failed')
  assert.match(blocked.results[0]?.message ?? '', /target already exists/u)
  assert.equal(existsSync(join(env.trashRoot, entry)), true)

  await rm(originalDir, { recursive: true, force: true })
  const restored = await ops.restore([entry])
  assert.equal(restored.results[0]?.code, 'restored')
  assert.equal(existsSync(snapshot.location!.path), true)
})

test('invalid entry names and unsafe trash roots are refused', async (t) => {
  const env = await makeEnv(t)
  await addSession(env, '--proj--', 'session-1')
  const ops = makeOps(env)
  await assert.rejects(() => ops.restore(['..']), (error: unknown) => error instanceof HistoryError && error.code === 'invalid')
  await assert.rejects(() => ops.purge(['a/b']), (error: unknown) => error instanceof HistoryError && error.code === 'invalid')

  const overlapping = makeOps(env, { trashDir: join(env.sessionsRoot, 'trash') })
  await assert.rejects(
    () => overlapping.trash([{ id: 'session-1' }], 'menu'),
    (error: unknown) => error instanceof HistoryError && error.code === 'unsafe',
  )
})

test('an invalid trash entry is shown as damaged and can be purged', async (t) => {
  const env = await makeEnv(t)
  await mkdir(env.trashRoot, { recursive: true })
  const entry = '20261117T000000000Z-badbad00'
  await mkdir(join(env.trashRoot, entry), { recursive: true })
  await writeFile(join(env.trashRoot, entry, 'meta.json'), '{not json')
  const ops = makeOps(env)

  const overview = await ops.overview()
  assert.equal(overview.trash.length, 1)
  assert.equal(overview.trash[0]?.invalid, true)
  const purged = await ops.purge([entry], false)
  assert.equal(purged.results[0]?.code, 'purged')
  assert.equal(existsSync(join(env.trashRoot, entry)), false)
})

test('purging a trashed session cleans dangling archive and pin references', async (t) => {
  const env = await makeEnv(t)
  await addSession(env, '--proj--', 'session-1')
  env.archived.add('session-1')
  env.pinned.add('session-1')
  const ops = makeOps(env)
  const moved = await ops.trash([{ id: 'session-1' }], 'menu')
  assert.equal(moved.results[0]?.code, 'moved')
  assert.equal(env.archived.has('session-1'), true)
  const purged = await ops.purge([moved.trashEntry!], false)
  assert.equal(purged.results[0]?.code, 'purged')
  assert.equal(env.archived.has('session-1'), false)
  assert.equal(env.pinned.has('session-1'), false)
  assert.deepEqual(env.registryCalls.sort(), ['unarchive:session-1', 'unpin:session-1'])
})

test('a symlinked trash entry is never followed by purge', async (t) => {
  if (process.platform !== 'win32') {
    // Junctions are a Windows-only privilege-free link; POSIX coverage is not required here.
    t.skip('junction test runs on Windows only')
    return
  }
  const env = await makeEnv(t)
  await addSession(env, '--proj--', 'session-1')
  const ops = makeOps(env)
  const moved = await ops.trash([{ id: 'session-1' }], 'menu')
  const entry = moved.trashEntry!
  const entryDir = join(env.trashRoot, entry)
  const decoy = join(env.root, 'decoy')
  await mkdir(decoy, { recursive: true })
  await writeFile(join(decoy, 'keep.txt'), 'keep')
  await rm(entryDir, { recursive: true, force: true })
  try {
    await symlink(decoy, entryDir, 'junction')
  } catch {
    t.skip('junction creation is not permitted')
    return
  }
  const purged = await ops.purge([entry], false)
  assert.notEqual(purged.results[0]?.code, 'purged')
  assert.equal(existsSync(join(decoy, 'keep.txt')), true)
})
