/**
 * Browser calls to the Host history routes. The injected page configuration
 * carries the per-process token; no route is reachable without it.
 * @module dsh-chat-history-cleaner/client-api
 */

import {
  CONFIG_GLOBAL,
  TOKEN_HEADER,
  WIRE_VERSION,
  type ErrorValue,
  type InjectedConfig,
  type MutationValue,
  type OverviewValue,
  type TrashItemRequest,
  type TrashSource,
} from '../shared/types.ts'

/** A failed Host call with a stable code and a human-readable message. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Read and validate the Host-injected page configuration.
 * @returns the validated configuration, or undefined when absent/malformed.
 */
export function readInjectedConfig(): InjectedConfig | undefined {
  const value = (globalThis as Record<string, unknown>)[CONFIG_GLOBAL]
  if (!isRecord(value)) return undefined
  if (value.version !== WIRE_VERSION) return undefined
  if (typeof value.token !== 'string' || value.token === '') return undefined
  if (typeof value.basePath !== 'string' || !value.basePath.startsWith('/')) return undefined
  return {
    version: WIRE_VERSION,
    token: value.token,
    basePath: value.basePath.replace(/\/+$/u, ''),
    toastMs: typeof value.toastMs === 'number' && Number.isFinite(value.toastMs) ? value.toastMs : 4000,
    debug: value.debug === true,
  }
}

function configOrThrow(): InjectedConfig {
  const config = readInjectedConfig()
  if (config === undefined) throw new ApiError('history/unavailable', 'history cleaner route configuration is unavailable')
  return config
}

async function apiFetch<T>(path: string, init: RequestInit): Promise<T> {
  const config = configOrThrow()
  let response: Response
  try {
    response = await fetch(`${config.basePath}${path}`, {
      ...init,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        ...init.headers,
        [TOKEN_HEADER]: config.token,
      },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('history/network', error instanceof Error ? error.message : String(error))
  }
  let body: unknown
  try {
    body = await response.json() as unknown
  } catch {
    body = undefined
  }
  if (!response.ok) {
    const value = isRecord(body) ? body as Partial<ErrorValue> : {}
    throw new ApiError(
      typeof value.code === 'string' ? value.code : `http/${response.status}`,
      typeof value.message === 'string' ? value.message : `request failed with status ${String(response.status)}`,
    )
  }
  return body as T
}

/**
 * Read the full sessions and trash overview.
 * @param signal - caller cancellation.
 */
export function fetchOverview(signal?: AbortSignal): Promise<OverviewValue> {
  return apiFetch<OverviewValue>('/overview', {
    method: 'GET',
    ...signal === undefined ? {} : { signal },
  })
}

/**
 * Move sessions to the trash.
 * @param items - requested sessions.
 * @param source - UI surface that initiated the request.
 */
export function trashSessions(items: readonly TrashItemRequest[], source: TrashSource): Promise<MutationValue> {
  return apiFetch<MutationValue>('/trash', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ items, source }),
  })
}

/**
 * Restore trash entries.
 * @param entries - entry names.
 */
export function restoreEntries(entries: readonly string[]): Promise<MutationValue> {
  return apiFetch<MutationValue>('/restore', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ entries }),
  })
}

/**
 * Permanently delete trash entries.
 * @param entries - named entries, or omitted with `all`.
 * @param all - remove every entry.
 */
export function purgeEntries(entries: readonly string[] | undefined, all: boolean): Promise<MutationValue> {
  return apiFetch<MutationValue>('/purge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(all ? { all: true } : { entries }),
  })
}

/** Human-readable message of an unknown error. */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
