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
  /** Services and callbacks merged into the component's injected props. */
  readonly inject?: () => Record<string, unknown>
}

/** One stored slot registration, read only for its injected face. */
export interface ClientSlotEntryLike {
  readonly inject?: (...args: never[]) => Record<string, unknown>
}

/** Slot registry used by the client half. */
export interface ClientSlotsLike {
  inject(name: string, register: () => unknown): unknown
  register(options: ClientSlotOptions, component: unknown): unknown
  entries(name: string): readonly ClientSlotEntryLike[]
}

/** The workspace browser face used to select an existing conversation. */
export interface WorkspaceBrowserLike {
  open(sessionId: string): void
  unarchiveSession?(sessionId: string): Promise<void>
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
  /** Injected by the plugin: open an existing conversation (unarchiving first when needed). */
  readonly openSession?: (sessionId: string, archived: boolean) => Promise<void> | void
}

/** Props a Settings section icon registration receives. */
export interface SettingsSectionIconProps {
  readonly size: number
  readonly active: boolean
}
