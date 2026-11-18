import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  assertSafeSegment,
  encodeDirName,
  HistoryError,
  isPathInside,
  readJsonFile,
  resolveRelativeSessionPath,
  sessionPathParts,
  writeJsonAtomic,
} from '../src/host/paths.ts'

async function fixture(t: { after(fn: () => Promise<void>): void }): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-hcc-paths-'))
  t.after(async () => { await rm(root, { recursive: true, force: true }) })
  return root
}

test('sessionPathParts derives the sessions root and two relative segments', async (t) => {
  const root = await fixture(t)
  const sessionsRoot = join(root, 'sessions')
  const log = join(sessionsRoot, '--proj--', 'session-1', 'session.v4.jsonl.zstd')
  await mkdir(join(sessionsRoot, '--proj--', 'session-1'), { recursive: true })
  await writeFile(log, 'x')
  assert.deepEqual(sessionPathParts(log), {
    root: sessionsRoot,
    projectName: '--proj--',
    sessionName: 'session-1',
    relativePath: '--proj--/session-1',
  })
})

test('sessionPathParts accepts JSONL project keys with ~ escapes', async (t) => {
  const root = await fixture(t)
  const project = '--E-~4F60~597D-sample--'
  const sessionsRoot = join(root, 'sessions')
  const log = join(sessionsRoot, project, 'session-1', 'session.v4.jsonl.zstd')
  assert.deepEqual(sessionPathParts(log), {
    root: sessionsRoot,
    projectName: project,
    sessionName: 'session-1',
    relativePath: `${project}/session-1`,
  })
})

test('sessionPathParts refuses paths without safe project and session segments', async (t) => {
  const root = await fixture(t)
  const driveRoot = process.platform === 'win32' ? 'C:\\session.v4.jsonl.zstd' : '/session.v4.jsonl.zstd'
  assert.equal(sessionPathParts(driveRoot), undefined)
  assert.equal(sessionPathParts(join(root, 'project with space', 'session-1', 'session.v4.jsonl.zstd')), undefined)
})

test('resolveRelativeSessionPath rejects traversal and separators', () => {
  assert.throws(() => resolveRelativeSessionPath('/sessions', '../x'), HistoryError)
  assert.throws(() => resolveRelativeSessionPath('/sessions', 'a/b/c'), HistoryError)
  assert.throws(() => resolveRelativeSessionPath('/sessions', 'a'), HistoryError)
  const resolved = resolveRelativeSessionPath('/sessions', '--proj--/session-1')
  assert.equal(resolved.sessionDir, join('/sessions', '--proj--', 'session-1'))
})

test('assertSafeSegment rejects traversal, separators, reserved names, and trailing dots', () => {
  for (const name of ['..', '.', 'a/b', 'a\\b', '', 'CON', 'nul.txt', 'name.', 'name ']) {
    assert.throws(() => assertSafeSegment(name, 'segment'), HistoryError, name)
  }
  for (const name of ['--proj--', 'session-1', 'a_b.c', '--E-~4F60~597D-sample--']) {
    assert.doesNotThrow(() => assertSafeSegment(name, 'segment'), name)
  }
})

test('encodeDirName is stable, safe, and collision-resistant for tabs', () => {
  const first = encodeDirName('session-1')
  assert.equal(first, encodeDirName('session-1'))
  assert.match(first, /^s-[0-9a-f]{32}$/u)
  assert.notEqual(first, encodeDirName('session-2'))
  assert.doesNotThrow(() => assertSafeSegment(first, 'encoded'))
})

test('isPathInside treats siblings and the parent itself as outside', async (t) => {
  const root = await fixture(t)
  const inside = join(root, 'a', 'b')
  await mkdir(inside, { recursive: true })
  assert.equal(isPathInside(root, inside), true)
  assert.equal(isPathInside(root, root), false)
  assert.equal(isPathInside(inside, root), false)
  assert.equal(isPathInside(root, join(root, '..', 'elsewhere')), false)
  if (process.platform === 'win32') {
    assert.equal(isPathInside(root, inside.toUpperCase()), true)
  }
})

test('writeJsonAtomic and readJsonFile round-trip a value', async (t) => {
  const root = await fixture(t)
  const path = join(root, 'meta.json')
  await writeJsonAtomic(path, { version: 1, value: 'x' })
  assert.deepEqual(await readJsonFile(path), { version: 1, value: 'x' })
  await assert.rejects(() => readJsonFile(join(root, 'missing.json')), HistoryError)
})
