/**
 * Wire types shared by the Host and browser halves. The Host bundles these
 * files, and the browser bundle imports the same declarations, so both sides
 * cannot drift.
 * @module dsh-chat-history-cleaner/shared
 */

/** Page global carrying the Host-generated route token and UI configuration. */
export const CONFIG_GLOBAL = '__DSH_CHAT_HISTORY_CLEANER_CONFIG__'

/** Header every mutating and overview request carries. */
export const TOKEN_HEADER = 'x-dsh-chat-history-token'

/** Exact HTTP route prefix owned by this plugin. */
export const BASE_PATH = '/dsh-chat-history'

/** Page event requesting a confirmation dialog. */
export const CONFIRM_EVENT = 'dsh-chat-history-cleaner:confirm'

/** Page event asking the overlay host to show a transient notice. */
export const TOAST_EVENT = 'dsh-chat-history-cleaner:toast'

/** Page event fired after a Host mutation; listeners reload session lists. */
export const CHANGED_EVENT = 'dsh-chat-history-cleaner:changed'

/** Version of the injected page configuration. */
export const WIRE_VERSION = 1

/** Configuration injected into the page by the Host. */
export interface InjectedConfig {
  readonly version: number
  readonly token: string
  readonly basePath: string
  readonly toastMs: number
  readonly debug: boolean
}

/** Why a session cannot be removed, when it cannot. */
export type BlockedReason = 'live' | 'child-live' | 'subagent' | 'unsupported-storage'

/** One top-level session row in the overview. */
export interface SessionRowView {
  readonly id: string
  readonly title: string
  readonly displayTitle: string
  readonly cwd?: string
  readonly createdAt: number
  readonly updatedAt: number
  readonly sizeBytes: number
  readonly childCount: number
  readonly childBytes: number
  readonly archived: boolean
  readonly pinned: boolean
  readonly live: boolean
  readonly running: boolean
  readonly formatStatus?: string
  readonly deletable: boolean
  readonly blockedReason?: BlockedReason
}

/** One session inside a trash entry. */
export interface TrashSessionView {
  readonly id: string
  readonly title?: string
  readonly sizeBytes?: number
}

/** One trash entry. */
export interface TrashEntryView {
  readonly entry: string
  readonly deletedAt: number
  readonly totalBytes: number
  readonly sessionCount: number
  readonly sessions: readonly TrashSessionView[]
  readonly invalid?: boolean
}

/** Totals displayed above the settings table. */
export interface OverviewTotals {
  readonly sessions: number
  readonly bytes: number
  readonly trashEntries: number
  readonly trashBytes: number
}

/** `GET /overview` response. */
export interface OverviewValue {
  readonly version: number
  readonly sessions: readonly SessionRowView[]
  readonly trash: readonly TrashEntryView[]
  readonly totals: OverviewTotals
}

/** Outcome code of one requested mutation. */
export type ResultCode =
  | 'moved'
  | 'restored'
  | 'purged'
  | 'not-found'
  | 'live'
  | 'child-live'
  | 'subagent'
  | 'unsupported-storage'
  | 'target-exists'
  | 'invalid-entry'
  | 'failed'

/** One requested session or trash entry and its outcome. */
export interface OperationResult {
  readonly id: string
  readonly title?: string
  readonly code: ResultCode
  readonly message?: string
  readonly sizeBytes?: number
  /** Session ids moved together with this requested session (parent plus subagents). */
  readonly movedSessionIds?: readonly string[]
}

/** Shared response of every mutation route. */
export interface MutationValue {
  readonly ok: boolean
  readonly results: readonly OperationResult[]
  readonly trashEntry?: string
  readonly bytes?: number
}

/** One item sent to `POST /trash`. */
export interface TrashItemRequest {
  readonly id: string
  readonly title?: string
}

/** Origin of a trash request, kept only for diagnostics in `meta.json`. */
export type TrashSource = 'menu' | 'settings'

/** `POST /trash` request. */
export interface TrashRequest {
  readonly items: readonly TrashItemRequest[]
  readonly source?: TrashSource
}

/** `POST /restore` request. */
export interface RestoreRequest {
  readonly entries: readonly string[]
}

/** `POST /purge` request. Either named entries or every entry. */
export interface PurgeRequest {
  readonly entries?: readonly string[]
  readonly all?: boolean
}

/** Error body returned by a failed route call. */
export interface ErrorValue {
  readonly code: string
  readonly message: string
}

/** Trash metadata version written beside one entry's sessions. */
export const TRASH_FORMAT_VERSION = 1

/** One session recorded in a trash entry. */
export interface TrashMetaSession {
  readonly id: string
  readonly title?: string
  readonly cwd?: string
  readonly createdAt?: number
  readonly sizeBytes?: number
  readonly origin?: 'subagent'
  readonly parentSession?: string
  /** Path relative to the sessions root: `<projectDir>/<sessionDir>`. */
  readonly relativePath: string
  /** Absolute sessions root the entry came from. */
  readonly storedRoot: string
  /** Directory name used inside the entry. */
  readonly storedDirName: string
  readonly archived?: boolean
  readonly pinned?: boolean
}

/** One trash entry's metadata. */
export interface TrashMeta {
  readonly version: number
  readonly deletedAt: number
  readonly source?: TrashSource
  readonly sessions: readonly TrashMetaSession[]
}

/** Title fallback shared by both halves. */
export function titleOf(title: string | undefined, cwd: string | undefined, id: string): string {
  const trimmed = title?.trim()
  if (trimmed !== undefined && trimmed !== '') return trimmed
  if (cwd !== undefined && cwd !== '') {
    const parts = cwd.split(/[\\/]+/).filter(part => part !== '')
    const base = parts[parts.length - 1]
    if (base !== undefined && base !== '') return base
  }
  return id
}
