/**
 * Host HTTP surface for the history cleaner. Every route is exact, same-origin,
 * token-authenticated, and maps typed failures to stable status codes while
 * keeping per-session outcomes in a 200 response body.
 * @module dsh-chat-history-cleaner/host-routes
 */

import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Logger, WebRoute, WebRouteHandler, WebServerLike } from '../dsh.ts'
import { TOKEN_HEADER, type PurgeRequest, type RestoreRequest, type TrashRequest } from '../shared/types.ts'
import { HistoryError } from './paths.ts'
import { errorMessage, HistoryOperations } from './operations.ts'

/** Dependencies of the route layer. */
export interface RouteDeps {
  readonly ops: HistoryOperations
  readonly token: string
  readonly basePath: string
  readonly logger: Logger
  readonly maxBodyBytes?: number
}

/** One invalid HTTP request mapped to a 4xx status. */
class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'RequestError'
  }
}

function respondJson(res: ServerResponse, status: number, value: unknown): void {
  const text = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(Buffer.byteLength(text)),
    'cache-control': 'no-store',
  })
  res.end(text)
}

function respondError(res: ServerResponse, status: number, code: string, message: string): void {
  respondJson(res, status, { code, message })
}

function authorized(req: IncomingMessage, token: string): boolean {
  const provided = req.headers[TOKEN_HEADER]
  if (typeof provided !== 'string') return false
  const left = Buffer.from(provided, 'utf8')
  const right = Buffer.from(token, 'utf8')
  return left.length === right.length && timingSafeEqual(left, right)
}

async function readBody(req: IncomingMessage, limit: number): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
    size += buffer.length
    if (size > limit) throw new RequestError(413, 'history/body-too-large', 'request body is too large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function parseJson(text: string): unknown {
  if (text.trim() === '') throw new RequestError(400, 'history/invalid-json', 'request body is empty')
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new RequestError(400, 'history/invalid-json', 'request body is not valid JSON')
  }
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new RequestError(400, 'history/invalid-request', 'request body must be an object')
  }
  return value as Record<string, unknown>
}

function requireStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw new RequestError(400, 'history/invalid-request', `${field} must be an array`)
  return value.map((entry) => {
    if (typeof entry !== 'string' || entry === '' || entry.length > 300) {
      throw new RequestError(400, 'history/invalid-request', `${field} entries must be non-empty strings`)
    }
    return entry
  })
}

function parseTrashRequest(value: unknown): TrashRequest {
  const record = requireRecord(value)
  if (!Array.isArray(record.items)) throw new RequestError(400, 'history/invalid-request', 'items must be an array')
  const items = record.items.map((candidate) => {
    const item = requireRecord(candidate)
    if (typeof item.id !== 'string' || item.id === '' || item.id.length > 300) {
      throw new RequestError(400, 'history/invalid-request', 'each item needs a non-empty id')
    }
    const title = typeof item.title === 'string' ? item.title.slice(0, 300) : undefined
    return { id: item.id, ...title === undefined ? {} : { title } }
  })
  if (items.length === 0) throw new RequestError(400, 'history/invalid-request', 'items must not be empty')
  const source = record.source === 'menu' || record.source === 'settings' ? record.source : undefined
  return { items, ...source === undefined ? {} : { source } }
}

function parseRestoreRequest(value: unknown): RestoreRequest {
  const record = requireRecord(value)
  const entries = requireStringArray(record.entries, 'entries')
  if (entries.length === 0) throw new RequestError(400, 'history/invalid-request', 'entries must not be empty')
  return { entries }
}

function parsePurgeRequest(value: unknown): PurgeRequest {
  const record = requireRecord(value)
  const all = record.all === true
  const entries = record.entries === undefined ? undefined : requireStringArray(record.entries, 'entries')
  if (!all && (entries === undefined || entries.length === 0)) {
    throw new RequestError(400, 'history/invalid-request', 'purge needs named entries or all=true')
  }
  return { ...entries === undefined ? {} : { entries }, ...all ? { all: true } : {} }
}

async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  return parseJson(await readBody(req, limit))
}

function methodNotAllowed(res: ServerResponse, allow: string): void {
  res.writeHead(405, { allow })
  res.end()
}

function wrap(handler: WebRouteHandler, logger: Logger): WebRouteHandler {
  return (req, res) => {
    void (async () => {
      try {
        await handler(req, res)
      } catch (error) {
        if (error instanceof RequestError) {
          if (!res.headersSent) respondError(res, error.status, error.code, error.message)
          else res.destroy()
          return
        }
        if (error instanceof HistoryError) {
          const status = error.code === 'invalid'
            ? 400
            : error.code === 'not-found'
              ? 404
              : error.code === 'unavailable'
                ? 503
                : 500
          logger.warn(`request failed: ${error.code}: ${error.message}`)
          if (!res.headersSent) respondError(res, status, `history/${error.code}`, error.message)
          else res.destroy()
          return
        }
        logger.warn(`unexpected request failure: ${errorMessage(error)}`)
        if (!res.headersSent) respondError(res, 500, 'history/internal', 'unexpected failure')
        else res.destroy()
      }
    })()
  }
}

/**
 * Build the exact routes without registering them, so tests can invoke the
 * handlers directly with fake requests.
 * @param deps - operations, token, prefix, and diagnostics.
 * @returns the four route registrations.
 */
export function createHistoryHandlers(deps: RouteDeps): WebRoute[] {
  const limit = deps.maxBodyBytes ?? 64 * 1024
  const base = deps.basePath.startsWith('/') ? deps.basePath.replace(/\/+$/u, '') : `/${deps.basePath}`
  const overview: WebRouteHandler = async (req, res) => {
    if (req.method !== 'GET') {
      methodNotAllowed(res, 'GET')
      return
    }
    if (!authorized(req, deps.token)) {
      respondError(res, 403, 'history/forbidden', 'a valid route token is required')
      return
    }
    const value = await deps.ops.overview(AbortSignal.timeout(30_000))
    respondJson(res, 200, value)
  }
  const trash: WebRouteHandler = async (req, res) => {
    if (req.method !== 'POST') {
      methodNotAllowed(res, 'POST')
      return
    }
    if (!authorized(req, deps.token)) {
      respondError(res, 403, 'history/forbidden', 'a valid route token is required')
      return
    }
    const request = parseTrashRequest(await readJson(req, limit))
    respondJson(res, 200, await deps.ops.trash(request.items, request.source ?? 'menu'))
  }
  const restore: WebRouteHandler = async (req, res) => {
    if (req.method !== 'POST') {
      methodNotAllowed(res, 'POST')
      return
    }
    if (!authorized(req, deps.token)) {
      respondError(res, 403, 'history/forbidden', 'a valid route token is required')
      return
    }
    const request = parseRestoreRequest(await readJson(req, limit))
    respondJson(res, 200, await deps.ops.restore(request.entries))
  }
  const purge: WebRouteHandler = async (req, res) => {
    if (req.method !== 'POST') {
      methodNotAllowed(res, 'POST')
      return
    }
    if (!authorized(req, deps.token)) {
      respondError(res, 403, 'history/forbidden', 'a valid route token is required')
      return
    }
    const request = parsePurgeRequest(await readJson(req, limit))
    respondJson(res, 200, await deps.ops.purge(request.entries, request.all === true))
  }
  return [
    { kind: 'exact', path: `${base}/overview`, handler: wrap(overview, deps.logger) },
    { kind: 'exact', path: `${base}/trash`, handler: wrap(trash, deps.logger) },
    { kind: 'exact', path: `${base}/restore`, handler: wrap(restore, deps.logger) },
    { kind: 'exact', path: `${base}/purge`, handler: wrap(purge, deps.logger) },
  ]
}

/**
 * Register the four exact routes and return one disposer for all of them.
 * @param server - Host web server.
 * @param deps - operations, token, prefix, and diagnostics.
 * @returns the disposer.
 */
export function registerHistoryRoutes(server: WebServerLike, deps: RouteDeps): () => void {
  const disposers = createHistoryHandlers(deps).map(route => server.register(route))
  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch (error) {
        deps.logger.warn(`route dispose failed: ${errorMessage(error)}`)
      }
    }
  }
}
