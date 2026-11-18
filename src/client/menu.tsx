/**
 * One Session-menu entry: ask for confirmation, move the captured Session and
 * its subagent descendants to the trash, then refresh the Host list. The entry
 * checks the live overview first so an open/running Session explains itself
 * without making the user confirm a delete that cannot succeed.
 * @module dsh-chat-history-cleaner/client-menu
 */

import type { SessionRowView } from '../shared/types.ts'
import { fetchOverview, trashSessions } from './api.ts'
import { notifyChanged, requestConfirmation, showToast } from './bridge.ts'
import type { SessionMenuItemProps } from './context.ts'
import { createTranslator, errorForCode, resolveLang, type Translator } from './locales.ts'
import { TrashIcon } from './icons.tsx'

function throwIfFailed(code: string, t: Translator): void {
  if (code === 'moved' || code === 'not-found') return
  throw new Error(errorForCode(code, t))
}

function blockedMessage(row: SessionRowView, t: Translator): string {
  return `${errorForCode(row.blockedReason ?? '', t)}\n\n${t('cannotDeleteHint')}`
}

/**
 * Render the legacy Session menu contribution.
 * @param props - captured row identity and the menu open-state hook.
 */
export function HistoryCleanerMenuItem(props: SessionMenuItemProps) {
  const lang = resolveLang()
  const t = createTranslator(lang)
  const rawTitle = typeof props.displayTitle === 'string' ? props.displayTitle.trim() : ''
  const title = rawTitle === '' ? t('untitled') : rawTitle
  const setMenuOpen = props.useMenuOpenState?.()[1]

  const openConfirmation = (): void => {
    requestConfirmation({
      title: t('deleteTitle'),
      message: t('deleteMessage', { title }),
      confirmLabel: t('confirmTrash'),
      cancelLabel: t('cancel'),
      danger: true,
      onConfirm: async () => {
        const value = await trashSessions([{ id: props.sessionId, title }], 'menu')
        const result = value.results[0]
        if (result === undefined) throw new Error(t('errorGeneric'))
        throwIfFailed(result.code, t)
        showToast(result.code === 'not-found' ? t('toastNotFound') : t('toastMoved'))
        notifyChanged()
      },
    })
  }

  const onClick = (): void => {
    setMenuOpen?.(false)
    void (async () => {
      let row: SessionRowView | undefined
      try {
        row = (await fetchOverview()).sessions.find(candidate => candidate.id === props.sessionId)
      } catch {
        // A failed pre-check must not block the real action; the Host still refuses safely.
      }
      if (row !== undefined && !row.deletable) {
        requestConfirmation({
          title: t('cannotDeleteTitle'),
          message: blockedMessage(row, t),
          confirmLabel: t('close'),
          cancelLabel: t('close'),
          readOnly: true,
          onConfirm: async () => undefined,
        })
        return
      }
      openConfirmation()
    })()
  }

  return (
    <button type="button" role="menuitem" className="dsh-hcc-menu-item" onClick={onClick}>
      <TrashIcon size={14} />
      <span>{t('menuDelete')}</span>
    </button>
  )
}
