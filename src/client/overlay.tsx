/**
 * The single always-mounted overlay: one confirmation dialog and one toast at
 * a time. Menu and Settings entries dispatch page events; this component owns
 * the focus trap, Escape handling, busy state, and auto-dismiss.
 * @module dsh-chat-history-cleaner/client-overlay
 */

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CONFIRM_EVENT, TOAST_EVENT } from '../shared/types.ts'
import { readInjectedConfig, messageOf } from './api.ts'
import { setOverlayMounted, type ConfirmRequest, type ToastRequest } from './bridge.ts'

interface ToastState extends ToastRequest {
  readonly key: number
}

/**
 * Render the confirmation dialog and toast for the whole page.
 * @returns the overlay, or null while idle.
 */
export function HistoryCleanerOverlay() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const titleId = useId()
  const messageId = useId()
  const toastMs = readInjectedConfig()?.toastMs ?? 4000

  useEffect(() => {
    setOverlayMounted(true)
    const onConfirm = (event: Event): void => {
      const detail = (event as CustomEvent<ConfirmRequest>).detail
      if (detail === undefined) return
      setRequest(detail)
      setBusy(false)
      setError(null)
    }
    const onToast = (event: Event): void => {
      const detail = (event as CustomEvent<ToastRequest>).detail
      if (detail === undefined) return
      setToast({ ...detail, key: Date.now() + Math.random() })
    }
    window.addEventListener(CONFIRM_EVENT, onConfirm)
    window.addEventListener(TOAST_EVENT, onToast)
    return () => {
      setOverlayMounted(false)
      window.removeEventListener(CONFIRM_EVENT, onConfirm)
      window.removeEventListener(TOAST_EVENT, onToast)
    }
  }, [])

  useEffect(() => {
    if (request === null) return
    const timer = window.requestAnimationFrame(() => { cancelRef.current?.focus() })
    return () => { window.cancelAnimationFrame(timer) }
  }, [request])

  useEffect(() => {
    if (toast === null) return
    const timer = window.setTimeout(() => {
      setToast(current => current?.key === toast.key ? null : current)
    }, toastMs)
    return () => { window.clearTimeout(timer) }
  }, [toast, toastMs])

  const close = (): void => {
    if (busy) return
    setRequest(null)
    setError(null)
  }

  const confirm = async (): Promise<void> => {
    if (request === null || busy) return
    setBusy(true)
    setError(null)
    try {
      await request.onConfirm()
      setRequest(null)
      setBusy(false)
    } catch (reason) {
      setError(messageOf(reason))
      setBusy(false)
    }
  }

  const onDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (event.key !== 'Tab') return
    const dialog = dialogRef.current
    if (dialog === null) return
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (first === undefined || last === undefined) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const dialog = request === null || typeof document === 'undefined'
    ? null
    : createPortal(
      <div
        className="dsh-hcc-backdrop"
        onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}
      >
        <div
          ref={dialogRef}
          className="dsh-hcc-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={messageId}
          onKeyDown={onDialogKeyDown}
        >
          <h2 id={titleId} className="dsh-hcc-title">{request.title}</h2>
          <p id={messageId} className="dsh-hcc-message">{request.message}</p>
          {error !== null && <div className="dsh-hcc-error" role="alert">{error}</div>}
          <div className="dsh-hcc-actions">
            {request.readOnly === true
              ? (
                <button
                  ref={cancelRef}
                  type="button"
                  className="dsh-hcc-button dsh-hcc-button-primary"
                  disabled={busy}
                  onClick={close}
                >
                  {request.cancelLabel}
                </button>
              )
              : (
                <>
                  <button
                    ref={cancelRef}
                    type="button"
                    className="dsh-hcc-button"
                    disabled={busy}
                    onClick={close}
                  >
                    {request.cancelLabel}
                  </button>
                  <button
                    type="button"
                    className={`dsh-hcc-button ${request.danger === true ? 'dsh-hcc-button-danger' : 'dsh-hcc-button-primary'}`}
                    disabled={busy}
                    aria-busy={busy}
                    onClick={() => { void confirm() }}
                  >
                    {request.confirmLabel}
                  </button>
                </>
              )}
          </div>
        </div>
      </div>,
      document.body,
    )

  const toastView = toast === null
    ? null
    : createPortal(
      <div className={`dsh-hcc-toast dsh-hcc-toast-${toast.tone}`} role="status" aria-live="polite">
        {toast.message}
      </div>,
      document.body,
    )

  return <>{dialog}{toastView}</>
}
