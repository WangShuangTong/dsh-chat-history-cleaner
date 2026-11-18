/**
 * Minimal structural view of the DSH client context this plugin consumes.
 * The browser bundle never imports DSH packages, so only these members are
 * declared here.
 * @module dsh-chat-history-cleaner/client-context
 */

/** Options accepted by `ctx.slots.register`. */
export interface ClientSlotOptions {
  readonly name: string
  readonly id: string
  readonly order?: number
  /** Static label or a locale-following thunk resolved at render time. */
  readonly label?: string | (() => string)
  readonly locale?: string
}

/** Slot registry used by the client half. */
export interface ClientSlotsLike {
  inject(name: string, register: () => unknown): unknown
  register(options: ClientSlotOptions, component: unknown): unknown
}

/** Client Session catalog service (`ctx.sessions`), used only to refresh lists. */
export interface ClientSessionsLike {
  refresh?(): Promise<void>
}

/** Client plugin context. */
export interface ClientContextLike {
  readonly slots: ClientSlotsLike
  inject(services: readonly string[], callback: (scope: ClientContextLike) => void): void
  effect(setup: () => void | (() => void), label?: string): void
  sessions?: ClientSessionsLike
}

/** Props the legacy Session menu slot passes to one entry. */
export interface SessionMenuItemProps {
  readonly sessionId: string
  readonly displayTitle: string
  readonly useMenuOpenState?: () => readonly [boolean, (open: boolean) => void]
}

/** Props a Settings section registration receives from the shell. */
export interface SettingsSectionProps {
  readonly close?: () => void
}

/** Props a Settings section icon registration receives. */
export interface SettingsSectionIconProps {
  readonly size: number
  readonly active: boolean
}
