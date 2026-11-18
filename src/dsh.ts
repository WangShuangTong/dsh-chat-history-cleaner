/**
 * Minimal structural view of the DSH Host services this plugin consumes. It is
 * declared locally instead of importing DSH packages so the plugin stays
 * portable across DSH patch releases and installs without the checkout.
 * Every member mirrors a public service or contract at the tested version
 * (0.2.2-rc.1).
 * @module dsh-chat-history-cleaner/host-dsh
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

/** One row pushed into the served index boot table. */
export interface InjectionRow {
  readonly kind: 'global'
  readonly name: string
  readonly value: unknown
}

/** Route handler owning the full HTTP response lifecycle. */
export type WebRouteHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

/** One exact Host route registration. */
export interface WebRoute {
  readonly kind: 'exact'
  readonly path: string
  readonly handler: WebRouteHandler
}

/** Host web-server service (`ctx.webServer`). */
export interface WebServerLike {
  register(route: WebRoute): () => void
}

/** Minimal Cordis context used by the Host half. */
export interface HostContextLike {
  on(event: 'webserver/index-inject', listener: (table: InjectionRow[], peer: unknown) => void): () => void
  inject(services: readonly string[], callback: (scope: HostContextLike) => void): void
  effect(setup: () => void | (() => void), label?: string): void
  get(name: string): unknown
}

/** Immutable header fields the plugin reads from a stored Session. */
export interface SessionHeaderLike {
  readonly id: string
  readonly createdAt: number
  readonly cwd?: string
  readonly origin?: 'subagent'
  readonly parentSession?: string
  readonly isSeeded?: boolean
  readonly delegationDepth?: number
  readonly agentPreset?: string
}

/** One stored Session snapshot returned by `ctx.sessionPersistence`. */
export interface PersistenceSnapshotLike {
  readonly header: SessionHeaderLike
  readonly formatStatus?: 'current' | 'migration-required'
  readonly revision?: unknown
  readonly eventCount?: number
  readonly sizeBytes?: number
  readonly location?: { readonly kind: string; readonly path: string }
}

/** Abstract Session persistence seam (`ctx.sessionPersistence`). */
export interface SessionPersistenceLike {
  list(options?: { readonly signal?: AbortSignal }): Promise<readonly PersistenceSnapshotLike[]>
  stat(id: string, options?: { readonly signal?: AbortSignal }): Promise<PersistenceSnapshotLike | undefined>
}

/** Projection hints attached to one Host Session summary. */
export interface SessionProjectionHintsLike {
  readonly values?: { readonly title?: unknown }
}

/** One Session summary returned by `ctx.sessionController.list`. */
export interface SessionSummaryLike {
  readonly sessionId: string
  readonly updatedAt: number
  readonly running: boolean
  readonly blank: boolean
  readonly agentAvailable: boolean
  readonly parentSessionId?: string
  readonly origin?: 'subagent'
  readonly cwd?: string
  readonly projections?: SessionProjectionHintsLike
}

/** Host Session controller (`ctx.sessionController`), used only for enrichment. */
export interface SessionControllerLike {
  list(request: unknown, signal: AbortSignal): Promise<{ readonly items: readonly SessionSummaryLike[] }>
}

/** Host Session store (`ctx.sessions`), used to detect loaded Sessions. */
export interface SessionStoreLike {
  get(id: string): unknown
}

/** Workspace registry (`ctx.workspaceRegistry`). */
export interface WorkspaceRegistryLike {
  readonly archivedSessionIds: readonly string[]
  readonly pinnedSessionIds: readonly string[]
  unarchiveSession(id: string): Promise<void>
  unpinSession(id: string): Promise<void>
}

/** Launcher-owned profile facts (`ctx.profileContext`). */
export interface ProfileContextLike {
  readonly home: string
}

/** Diagnostic sink shared by Host modules. */
export interface Logger {
  info(message: string): void
  warn(message: string): void
}
