/**
 * Browser entry: inject the stylesheet once and register the overlay, Session
 * menu entry, and Settings section/icon with the DSH slot registry.
 * @module dsh-chat-history-cleaner/client
 */

import { CHANGED_EVENT } from '../shared/types.ts'
import { readInjectedConfig } from './api.ts'
import { notifyChanged } from './bridge.ts'
import type { ClientContextLike } from './context.ts'
import { HistorySectionIcon } from './icons.tsx'
import { createTranslator, resolveLang } from './locales.ts'
import { HistoryCleanerMenuItem } from './menu.tsx'
import { HistoryCleanerOverlay } from './overlay.tsx'
import { HistoryCleanerSettings } from './settings.tsx'
import { CSS, STYLE_ELEMENT_ID } from './styles.ts'
import { resolveWorkspaceBrowser } from './workspace.ts'

/** Browser plugin name shown by diagnostics. */
export const name = 'dsh-chat-history-cleaner-client'

/** Slot registry required by every registration below. */
export const inject = ['slots']

const LOG_PREFIX = '[dsh-chat-history-cleaner]'

function warn(message: string): void {
  console.warn(`${LOG_PREFIX} ${message}`)
}

function injectStyles(ctx: ClientContextLike): void {
  if (document.getElementById(STYLE_ELEMENT_ID) !== null) return
  const style = document.createElement('style')
  style.id = STYLE_ELEMENT_ID
  style.textContent = CSS
  document.head.appendChild(style)
  ctx.effect(() => () => { style.remove() }, 'dsh-chat-history-cleaner: styles')
}

/**
 * Install the browser half. Never throws into the client module loader: a
 * failure here must not fail the whole page boot.
 * @param ctx - client plugin context.
 */
export function apply(ctx: ClientContextLike): void {
  try {
    if (readInjectedConfig() === undefined) {
      warn('injected route configuration is missing; history cleaner UI is disabled')
      return
    }
    injectStyles(ctx)
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay',
      id: 'dsh-chat-history-cleaner.overlay',
    }, HistoryCleanerOverlay))
    ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
      name: 'sidebar.workspaces.session.menu.item',
      id: 'dsh-chat-history-cleaner.delete',
      order: 500,
    }, HistoryCleanerMenuItem))
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section',
      id: 'dsh-chat-history-cleaner',
      order: 950,
      label: () => createTranslator(resolveLang())('sectionLabel'),
      inject: () => ({
        openSession: async (sessionId: string, archived: boolean): Promise<void> => {
          const workspace = resolveWorkspaceBrowser(ctx)
          const t = createTranslator(resolveLang())
          if (workspace === undefined) throw new Error(t('openUnavailable'))
          if (archived) {
            if (workspace.unarchiveSession === undefined) throw new Error(t('openUnavailable'))
            await workspace.unarchiveSession(sessionId)
            notifyChanged()
          }
          workspace.open(sessionId)
        },
      }),
    }, HistoryCleanerSettings))
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
      name: 'settings.section.icon',
      id: 'dsh-chat-history-cleaner',
    }, HistorySectionIcon))
    ctx.inject(['sessions'], (scope) => {
      const onChanged = (): void => {
        const sessions = scope.sessions
        if (sessions?.refresh === undefined) return
        void sessions.refresh().catch((error: unknown) => { warn(`session refresh failed: ${String(error)}`) })
      }
      window.addEventListener(CHANGED_EVENT, onChanged)
      scope.effect(() => () => window.removeEventListener(CHANGED_EVENT, onChanged), 'dsh-chat-history-cleaner: refresh listener')
    })
    const marker = { version: '0.1.1', ready: true }
    ;(globalThis as { __DSH_CHAT_HISTORY_CLEANER_LOADED__?: typeof marker }).__DSH_CHAT_HISTORY_CLEANER_LOADED__ = marker
    ctx.effect(() => () => {
      const target = globalThis as { __DSH_CHAT_HISTORY_CLEANER_LOADED__?: typeof marker }
      if (target.__DSH_CHAT_HISTORY_CLEANER_LOADED__ === marker) delete target.__DSH_CHAT_HISTORY_CLEANER_LOADED__
    }, 'dsh-chat-history-cleaner: loaded marker')
    if (readInjectedConfig()?.debug === true) console.info(`${LOG_PREFIX} client ready`)
  } catch (error) {
    warn(`client plugin failed: ${String(error)}`)
  }
}
