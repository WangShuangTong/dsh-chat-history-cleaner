/**
 * Adapter from the browser slot registry to the Workspace browser face. The
 * DSH workspace plugin publishes `open` and `unarchiveSession` on the
 * `sidebar.workspaces` slot injection; the history page uses that designed
 * entry point instead of manipulating the app's internal selection state.
 * @module dsh-chat-history-cleaner/client-workspace
 */

import type { ClientContextLike, WorkspaceBrowserLike } from './context.ts'

function isWorkspaceBrowser(value: unknown): value is WorkspaceBrowserLike {
  return typeof value === 'object'
    && value !== null
    && typeof (value as { open?: unknown }).open === 'function'
}

/**
 * Resolve the live Workspace browser face, if the workspace plugin has
 * registered it. Registration order is not guaranteed, so callers resolve this
 * lazily at click time rather than during plugin setup.
 * @param ctx - client plugin context.
 * @returns the workspace face, or undefined when it is not mounted.
 */
export function resolveWorkspaceBrowser(ctx: ClientContextLike): WorkspaceBrowserLike | undefined {
  for (const entry of ctx.slots.entries('sidebar.workspaces')) {
    if (typeof entry.inject !== 'function') continue
    try {
      const face = entry.inject()
      if (isWorkspaceBrowser(face)) return face
    } catch {
      // A slot entry whose face needs render-time arguments is not the browser
      // face we are looking for; keep probing the remaining entries.
    }
  }
  return undefined
}
