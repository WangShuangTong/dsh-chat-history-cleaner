/**
 * Page-local bridge between the menu/settings surfaces and the single overlay
 * host. DSH renders slot entries in separate React trees, so a window event
 * with a plain callback keeps the surfaces independent without shared stores.
 * @module dsh-chat-history-cleaner/client-bridge
 */

import { CHANGED_EVENT, CONFIRM_EVENT, TOAST_EVENT } from '../shared/types.ts'

/** One confirmation dialog request. */
export interface ConfirmRequest {
  readonly title: string
  readonly message: string
  readonly confirmLabel: string
  readonly cancelLabel: string
  readonly danger?: boolean
  /** Render a single close button; the message is informational only. */
  readonly readOnly?: boolean
  readonly onConfirm: () => Promise<void>
}

/** Toast tone. */
export type ToastTone = 'success' | 'error' | 'info'

/** Toast payload carried by {@link TOAST_EVENT}. */
export interface ToastRequest {
  readonly message: string
  readonly tone: ToastTone
}

let overlayMounted = false

/** Track whether the overlay host is alive so callers can fall back. */
export function setOverlayMounted(value: boolean): void {
  overlayMounted = value
}

/**
 * Ask the overlay to show a confirmation dialog. Falls back to the browser
 * confirm dialog when the overlay has not mounted yet.
 * @param request - dialog copy and the confirmed action.
 */
export function requestConfirmation(request: ConfirmRequest): void {
  if (!overlayMounted) {
    if (typeof window.confirm !== 'function') return
    if (!window.confirm(`${request.title}\n\n${request.message}`)) return
    void request.onConfirm().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      if (typeof window.alert === 'function') window.alert(message)
      else console.warn('[dsh-chat-history-cleaner]', message)
    })
    return
  }
  window.dispatchEvent(new CustomEvent<ConfirmRequest>(CONFIRM_EVENT, { detail: request }))
}

/**
 * Show a transient notice through the overlay host.
 * @param message - localized text.
 * @param tone - visual tone.
 */
export function showToast(message: string, tone: ToastTone = 'success'): void {
  window.dispatchEvent(new CustomEvent<ToastRequest>(TOAST_EVENT, { detail: { message, tone } }))
}

/** Tell every listener that session or trash lists changed. */
export function notifyChanged(): void {
  window.dispatchEvent(new Event(CHANGED_EVENT))
}
