/**
 * Filesystem safety primitives for the history cleaner: path containment,
 * session-layout parsing, safe directory names, symlink rejection, and atomic
 * JSON writes. Every destructive operation in this plugin goes through these
 * helpers so a malformed request or tampered trash entry cannot reach paths
 * outside the configured roots.
 * @module dsh-chat-history-cleaner/host-paths
 */

import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

/** Stable error codes surfaced by the Host routes. */
export type HistoryErrorCode = 'invalid' | 'unsafe' | 'unavailable' | 'not-found' | 'failed'

/** A typed failure that route handlers map to HTTP statuses. */
export class HistoryError extends Error {
  constructor(
    readonly code: HistoryErrorCode,
    message: string,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options)
    this.name = 'HistoryError'
  }
}

const SAFE_SEGMENT = /^[A-Za-z0-9._~-]{1,200}$/u
const RESERVED_WINDOWS_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/iu

/**
 * Require one path segment that cannot traverse, alias a device, or carry a
 * separator. Used for project/session directory names and trash entry names.
 * @param name - candidate segment.
 * @param label - diagnostic label.
 */
export function assertSafeSegment(name: string, label: string): void {
  if (!SAFE_SEGMENT.test(name) || name === '.' || name === '..' || RESERVED_WINDOWS_NAME.test(name)
    || name.endsWith('.') || name.endsWith(' ')) {
    throw new HistoryError('invalid', `${label} is not a safe path segment: ${JSON.stringify(name)}`)
  }
}

function normalizeForCompare(value: string): string {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

/**
 * Whether `child` is strictly inside `parent` (not equal), after resolution.
 * Windows comparison is case-insensitive.
 * @param parent - containing directory.
 * @param child - candidate descendant.
 */
export function isPathInside(parent: string, child: string): boolean {
  const from = normalizeForCompare(resolve(parent))
  const to = normalizeForCompare(resolve(child))
  const rel = relative(from, to)
  if (rel === '' || isAbsolute(rel)) return false
  const first = rel.split(/[\\/]+/u)[0]
  return first !== '..'
}

/** Parsed layout of one JSONL Session artifact. */
export interface SessionPathParts {
  /** Sessions root (`<...>/sessions`). */
  readonly root: string
  /** Human-readable project directory segment. */
  readonly projectName: string
  /** Session-owned directory segment. */
  readonly sessionName: string
  /** `<projectName>/<sessionName>` for trash metadata. */
  readonly relativePath: string
}

/**
 * Derive the sessions-root layout from one stored log path:
 * `<root>/<project>/<session>/session.vN.jsonl[.zstd]`.
 * @param locationPath - absolute artifact path from `stat().location.path`.
 * @returns the parsed layout, or undefined when the path is not this shape.
 */
export function sessionPathParts(locationPath: string): SessionPathParts | undefined {
  let sessionDir: string
  try {
    sessionDir = dirname(resolve(locationPath))
  } catch {
    return undefined
  }
  const projectDir = dirname(sessionDir)
  const root = dirname(projectDir)
  const sessionName = basename(sessionDir)
  const projectName = basename(projectDir)
  try {
    assertSafeSegment(projectName, 'project directory')
    assertSafeSegment(sessionName, 'session directory')
  } catch {
    return undefined
  }
  const parts = relative(root, sessionDir).split(/[\\/]+/u).filter(part => part !== '')
  if (parts.length !== 2) return undefined
  return { root, projectName, sessionName, relativePath: `${projectName}/${sessionName}` }
}

/**
 * Resolve a two-segment relative session path under a sessions root.
 * @param root - sessions root.
 * @param relativePath - `<projectName>/<sessionName>`.
 * @returns absolute project and session directories.
 */
export function resolveRelativeSessionPath(
  root: string,
  relativePath: string,
): { readonly projectDir: string; readonly sessionDir: string; readonly projectName: string; readonly sessionName: string } {
  const parts = relativePath.split('/')
  if (parts.length !== 2) throw new HistoryError('invalid', `invalid session path: ${JSON.stringify(relativePath)}`)
  const projectName = parts[0]
  const sessionName = parts[1]
  if (projectName === undefined || sessionName === undefined) {
    throw new HistoryError('invalid', `invalid session path: ${JSON.stringify(relativePath)}`)
  }
  assertSafeSegment(projectName, 'project directory')
  assertSafeSegment(sessionName, 'session directory')
  const projectDir = join(root, projectName)
  const sessionDir = join(projectDir, sessionName)
  if (!isPathInside(root, sessionDir)) throw new HistoryError('invalid', 'session path escapes its root')
  return { projectDir, sessionDir, projectName, sessionName }
}

/**
 * Derive a stable, filesystem-safe directory name for one Session inside a
 * trash entry. The original id lives in `meta.json`; this name only needs to
 * be unique and safe.
 * @param id - Session id.
 */
export function encodeDirName(id: string): string {
  const digest = createHash('sha256').update(id, 'utf8').digest('hex').slice(0, 32)
  return `s-${digest}`
}

/**
 * Whether a path is an existing real directory (not a symlink or junction).
 * @param path - candidate path.
 */
export async function isRealDirectory(path: string): Promise<boolean> {
  try {
    const stats = await lstat(path)
    return stats.isDirectory() && !stats.isSymbolicLink()
  } catch {
    return false
  }
}

/**
 * Require an existing real directory.
 * @param path - candidate path.
 * @param label - diagnostic label.
 */
export async function assertRealDirectory(path: string, label: string): Promise<void> {
  let stats
  try {
    stats = await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new HistoryError('not-found', `${label} does not exist`, { cause: error })
    }
    throw new HistoryError('failed', `cannot inspect ${label}`, { cause: error })
  }
  if (stats.isSymbolicLink()) throw new HistoryError('unsafe', `${label} is a symbolic link`)
  if (!stats.isDirectory()) throw new HistoryError('unsafe', `${label} is not a directory`)
}

/**
 * Reject a symlink/junction in any existing component between `root` and
 * `target`. This is a defence-in-depth check beside path containment.
 * @param root - trusted root directory.
 * @param target - candidate path inside the root.
 */
export async function assertNoSymlinkComponents(root: string, target: string): Promise<void> {
  if (!isPathInside(root, target) && resolve(root) !== resolve(target)) {
    throw new HistoryError('unsafe', 'target is outside its trusted root')
  }
  const rel = relative(resolve(root), resolve(target))
  if (rel === '') return
  let current = resolve(root)
  for (const part of rel.split(/[\\/]+/u)) {
    if (part === '' || part === '.') continue
    current = join(current, part)
    let stats
    try {
      stats = await lstat(current)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') break
      throw new HistoryError('failed', `cannot inspect a path component`, { cause: error })
    }
    if (stats.isSymbolicLink()) throw new HistoryError('unsafe', `refusing to traverse a symbolic link at ${current}`)
    if (!stats.isDirectory() && current !== resolve(target)) {
      throw new HistoryError('unsafe', `path component is not a directory: ${current}`)
    }
  }
}

/**
 * Remove an existing real directory after verifying it is not a symlink.
 * @param path - directory to remove.
 * @param label - diagnostic label.
 */
export async function removeRealDirectory(path: string, label: string): Promise<void> {
  await assertRealDirectory(path, label)
  await rm(path, { recursive: true, force: true, maxRetries: 3 })
}

/**
 * Create a directory recursively (no-op when it exists).
 * @param path - directory to create.
 */
export async function ensureDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true })
}

/**
 * Size in bytes of a regular file; zero for a missing or non-regular path.
 * @param path - file path.
 */
export async function fileSize(path: string): Promise<number> {
  try {
    const stats = await lstat(path)
    return stats.isFile() ? stats.size : 0
  } catch {
    return 0
  }
}

/**
 * Write JSON atomically through a temporary sibling file.
 * @param path - destination file.
 * @param value - JSON value.
 */
export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  const temporary = `${path}.tmp-${randomUUID()}`
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    await rename(temporary, path)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined)
    throw new HistoryError('failed', `cannot write ${path}`, { cause: error })
  }
}

/**
 * Read and parse a JSON file.
 * @param path - source file.
 * @returns parsed value.
 */
export async function readJsonFile(path: string): Promise<unknown> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new HistoryError('not-found', `file does not exist: ${path}`, { cause: error })
    }
    throw new HistoryError('failed', `cannot read ${path}`, { cause: error })
  }
  try {
    return JSON.parse(text) as unknown
  } catch (error) {
    throw new HistoryError('invalid', `file is not valid JSON: ${path}`, { cause: error })
  }
}
