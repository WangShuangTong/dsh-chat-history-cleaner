import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import type { Logger, WebRoute } from '../src/dsh.ts'
import { HistoryOperations } from '../src/host/operations.ts'
import { createHistoryHandlers } from '../src/host/routes.ts'
import type { MutationValue, OverviewValue } from '../src/shared/types.ts'

const logger: Logger = { info: () => undefined, warn: () => undefined }
const TOKEN = 'test-token'
const BASE = '/dsh-chat-history'

const overviewValue: OverviewValue = {
  version: 1,
  sessions: [],
  trash: [],
  totals: { sessions: 0, bytes: 0, trashEntries: 0, trashBytes: 0 },
}

interface FakeOps {
  trashCalls: unknown[]
  restoreCalls: unknown[]
  purgeCalls: unknown[]
}

function makeOps(fake: FakeOps): HistoryOperations {
  const value: MutationValue = { ok: true, results: [{ id: 's1', code: 'moved' }] }
  return {
    overview: async () => overviewValue,
    trash: async (items: unknown, source: unknown) => {
      fake.trashCalls.push({ items, source })
      return value
    },
    restore: async (entries: unknown) => {
      fake.restoreCalls.push(entries)
      return value
    },
    purge: async (entries: unknown, all: unknown) => {
      fake.purgeCalls.push({ entries, all })
      return value
    },
  } as unknown as HistoryOperations
}

function routes(fake: FakeOps = { trashCalls: [], restoreCalls: [], purgeCalls: [] }): { routes: WebRoute[]; fake: FakeOps } {
  return {
    routes: createHistoryHandlers({ ops: makeOps(fake), token: TOKEN, basePath: BASE, logger }),
    fake,
  }
}

function findRoute(list: readonly WebRoute[], path: string): WebRoute {
  const route = list.find(candidate => candidate.path === path)
  assert.ok(route, `missing route ${path}`)
  return route
}

function fakeRequest(method: string, body?: string, headers: Record<string, string> = {}): IncomingMessage {
  const stream = Readable.from(body === undefined ? [] : [Buffer.from(body, 'utf8')])
  return Object.assign(stream, { method, headers }) as unknown as IncomingMessage
}

interface FakeResponseState {
  status: number
  headers: Record<string, string | number | string[]>
  body: string
}

function fakeResponse(): { res: ServerResponse; state: FakeResponseState; ended: Promise<void> } {
  let resolveEnd: () => void = () => undefined
  const ended = new Promise<void>((resolve) => { resolveEnd = resolve })
  const state: FakeResponseState = { status: 0, headers: {}, body: '' }
  const res = {
    headersSent: false,
    writeHead(status: number, headers?: Record<string, string | number | string[]>) {
      state.status = status
      Object.assign(state.headers, headers ?? {})
      this.headersSent = true
      return this
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) state.body += chunk.toString()
      resolveEnd()
      return this
    },
    destroy() { resolveEnd() },
  }
  return { res: res as unknown as ServerResponse, state, ended }
}

async function call(route: WebRoute, req: IncomingMessage): Promise<FakeResponseState> {
  const { res, state, ended } = fakeResponse()
  await route.handler(req, res)
  await ended
  return state
}

test('the overview route requires the injected token', async () => {
  const { routes: list } = routes()
  const route = findRoute(list, `${BASE}/overview`)
  assert.equal((await call(route, fakeRequest('GET'))).status, 403)
  assert.equal((await call(route, fakeRequest('GET', undefined, { 'x-dsh-chat-history-token': 'wrong' }))).status, 403)
  const ok = await call(route, fakeRequest('GET', undefined, { 'x-dsh-chat-history-token': TOKEN }))
  assert.equal(ok.status, 200)
  assert.deepEqual(JSON.parse(ok.body), overviewValue)
  assert.equal(ok.headers['cache-control'], 'no-store')
})

test('the overview route rejects non-GET methods', async () => {
  const { routes: list } = routes()
  const state = await call(findRoute(list, `${BASE}/overview`), fakeRequest('POST'))
  assert.equal(state.status, 405)
  assert.equal(state.headers.allow, 'GET')
})

test('the trash route validates the token and body shape', async () => {
  const { routes: list, fake } = routes()
  const route = findRoute(list, `${BASE}/trash`)
  assert.equal((await call(route, fakeRequest('POST', '{}'))).status, 403)
  const headers = { 'x-dsh-chat-history-token': TOKEN, 'content-type': 'application/json' }
  assert.equal((await call(route, fakeRequest('GET', undefined, headers))).status, 405)
  assert.equal((await call(route, fakeRequest('POST', '{not json', headers))).status, 400)
  assert.equal((await call(route, fakeRequest('POST', '{"items":[]}', headers))).status, 400)
  assert.equal((await call(route, fakeRequest('POST', '{"items":[{"id":""}]}', headers))).status, 400)
  const ok = await call(route, fakeRequest('POST', JSON.stringify({ items: [{ id: 's1', title: 'One' }], source: 'menu' }), headers))
  assert.equal(ok.status, 200)
  assert.deepEqual(fake.trashCalls, [{ items: [{ id: 's1', title: 'One' }], source: 'menu' }])
})

test('the restore and purge routes parse their requests', async () => {
  const { routes: list, fake } = routes()
  const headers = { 'x-dsh-chat-history-token': TOKEN, 'content-type': 'application/json' }
  const restored = await call(
    findRoute(list, `${BASE}/restore`),
    fakeRequest('POST', JSON.stringify({ entries: ['20261117T000000000Z-abcdef01'] }), headers),
  )
  assert.equal(restored.status, 200)
  assert.deepEqual(fake.restoreCalls, [['20261117T000000000Z-abcdef01']])

  const named = await call(
    findRoute(list, `${BASE}/purge`),
    fakeRequest('POST', JSON.stringify({ entries: ['20261117T000000000Z-abcdef01'] }), headers),
  )
  assert.equal(named.status, 200)
  const all = await call(findRoute(list, `${BASE}/purge`), fakeRequest('POST', JSON.stringify({ all: true }), headers))
  assert.equal(all.status, 200)
  assert.deepEqual(fake.purgeCalls, [
    { entries: ['20261117T000000000Z-abcdef01'], all: false },
    { entries: undefined, all: true },
  ])
  assert.equal((await call(findRoute(list, `${BASE}/purge`), fakeRequest('POST', '{}', headers))).status, 400)
})

test('an oversized mutation body returns 413', async () => {
  const { routes: list } = routes()
  const body = JSON.stringify({ items: [{ id: 's1', title: 'x'.repeat(70 * 1024) }] })
  const state = await call(
    findRoute(list, `${BASE}/trash`),
    fakeRequest('POST', body, { 'x-dsh-chat-history-token': TOKEN }),
  )
  assert.equal(state.status, 413)
})

test('operations failures map to stable HTTP status codes', async () => {
  const ops = {
    overview: async () => { throw new Error('boom') },
    trash: async () => ({ ok: true, results: [] }),
    restore: async () => ({ ok: true, results: [] }),
    purge: async () => ({ ok: true, results: [] }),
  } as unknown as HistoryOperations
  const list = createHistoryHandlers({ ops, token: TOKEN, basePath: BASE, logger })
  const state = await call(findRoute(list, `${BASE}/overview`), fakeRequest('GET', undefined, { 'x-dsh-chat-history-token': TOKEN }))
  assert.equal(state.status, 500)
  assert.equal(JSON.parse(state.body).code, 'history/internal')
})
