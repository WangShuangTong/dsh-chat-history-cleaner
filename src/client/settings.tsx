/**
 * Settings → Session history: the bulk management surface. It reads the Host
 * overview, filters/sorts locally, moves selections to the trash, and lets the
 * user restore or permanently delete trash entries.
 * @module dsh-chat-history-cleaner/client-settings
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { TrashEntryView } from '../shared/types.ts'
import { CHANGED_EVENT, type MutationValue, type OperationResult, type OverviewValue, type SessionRowView } from '../shared/types.ts'
import { fetchOverview, messageOf, purgeEntries, restoreEntries, trashSessions, ApiError } from './api.ts'
import { notifyChanged, requestConfirmation, showToast } from './bridge.ts'
import type { SettingsSectionProps } from './context.ts'
import { formatBytes, formatCount, formatDateTime, truncate } from './format.ts'
import { createTranslator, errorForCode, resolveLang, type Translator } from './locales.ts'
import {
  filterRows,
  isAllSelected,
  NO_PROJECT_KEY,
  projectKeyOf,
  projectOptions,
  pruneSelection,
  selectedBytes,
  toggleSelection,
  type FilterMode,
  type SortMode,
} from './settings-logic.ts'

function firstFailure(value: MutationValue, success: readonly string[]): OperationResult | undefined {
  return value.results.find(result => !success.includes(result.code))
}

function scanStatus(row: SessionRowView, t: Translator): string {
  if (row.blockedReason === 'live') return t('badgeLive')
  if (row.blockedReason === 'child-live') return t('badgeRunning')
  if (row.blockedReason === 'unsupported-storage') return t('badgeBlocked')
  return ''
}

/**
 * Render the whole settings page.
 */
export function HistoryCleanerSettings({ openSession, close }: SettingsSectionProps = {}) {
  const lang = resolveLang()
  const t = createTranslator(lang)
  const [overview, setOverview] = useState<OverviewValue | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [project, setProject] = useState('all')
  const [filter, setFilter] = useState<FilterMode>('deletable')
  const [sort, setSort] = useState<SortMode>('updated')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const value = await fetchOverview()
      setOverview(value)
      setSelected(previous => pruneSelection(previous, value.sessions))
    } catch (reason) {
      setError(reason instanceof ApiError ? errorForCode(reason.code, createTranslator(lang)) : messageOf(reason))
    } finally {
      setLoading(false)
    }
  }, [lang])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    const onChange = (): void => { void load() }
    window.addEventListener(CHANGED_EVENT, onChange)
    return () => { window.removeEventListener(CHANGED_EVENT, onChange) }
  }, [load])

  const sessions = overview?.sessions ?? []
  const searchActive = query.trim() !== ''
  const projects = useMemo(() => projectOptions(sessions), [sessions])
  const projectSessions = useMemo(
    () => project === 'all' ? sessions : sessions.filter(row => projectKeyOf(row) === project),
    [sessions, project],
  )
  const rows = useMemo(
    () => filterRows(projectSessions, query, searchActive ? 'all' : filter, sort, lang),
    [projectSessions, query, searchActive, filter, sort, lang],
  )
  const selectedRows = useMemo(
    () => rows.filter(row => selected.has(row.id)),
    [rows, selected],
  )
  const visibleDeletable = useMemo(() => rows.filter(row => row.deletable), [rows])
  const allSelected = isAllSelected(visibleDeletable, selected)
  const totalSelectedBytes = selectedBytes(rows, selected)
  const trash = overview?.trash ?? []
  const trashBytes = trash.reduce((sum, entry) => sum + entry.totalBytes, 0)
  const counts = {
    all: projectSessions.length,
    deletable: projectSessions.filter(row => row.deletable).length,
    archived: projectSessions.filter(row => row.archived).length,
    blocked: projectSessions.filter(row => !row.deletable).length,
  }
  const filterOptions = [
    ['all', 'filterAll', counts.all],
    ['deletable', 'filterDeletable', counts.deletable],
    ['archived', 'filterArchived', counts.archived],
    ['blocked', 'filterBlocked', counts.blocked],
  ] as const

  useEffect(() => {
    if (project !== 'all' && !projects.some(option => option.key === project)) setProject('all')
  }, [project, projects])

  useEffect(() => {
    const visible = new Set(rows.map(row => row.id))
    setSelected((previous) => {
      const next = new Set([...previous].filter(id => visible.has(id)))
      return next.size === previous.size ? previous : next
    })
  }, [rows])

  const toggleAll = (): void => {
    if (allSelected) {
      setSelected((previous) => {
        const next = new Set(previous)
        for (const row of visibleDeletable) next.delete(row.id)
        return next
      })
      return
    }
    setSelected((previous) => {
      const next = new Set(previous)
      for (const row of visibleDeletable) next.add(row.id)
      return next
    })
  }

  const deleteSelected = (): void => {
    if (selectedRows.length === 0) return
    const count = selectedRows.length
    requestConfirmation({
      title: t('batchDeleteTitle'),
      message: t('batchDeleteMessage', { n: formatCount(count, lang), size: formatBytes(totalSelectedBytes, lang) }),
      confirmLabel: t('confirmTrash'),
      cancelLabel: t('cancel'),
      danger: true,
      onConfirm: async () => {
        const value = await trashSessions(
          selectedRows.map(row => ({ id: row.id, title: row.title })),
          'settings',
        )
        const failure = firstFailure(value, ['moved', 'not-found'])
        setSelected(new Set())
        notifyChanged()
        await load()
        if (failure !== undefined) throw new Error(errorForCode(failure.code, t))
        showToast(t('toastMoved'))
      },
    })
  }

  const restoreEntry = (entry: TrashEntryView): void => {
    requestConfirmation({
      title: t('trashRestoreTitle'),
      message: t('trashRestoreMessage', { n: formatCount(entry.sessionCount, lang) }),
      confirmLabel: t('trashRestore'),
      cancelLabel: t('cancel'),
      onConfirm: async () => {
        const value = await restoreEntries([entry.entry])
        const failure = firstFailure(value, ['restored'])
        notifyChanged()
        await load()
        if (failure !== undefined) throw new Error(errorForCode(failure.code, t))
        showToast(t('toastRestored'))
      },
    })
  }

  const purgeOne = (entry: TrashEntryView): void => {
    requestConfirmation({
      title: t('trashPurgeTitle'),
      message: t('trashPurgeEntryMessage', {
        size: formatBytes(entry.totalBytes, lang),
      }),
      confirmLabel: t('trashPurge'),
      cancelLabel: t('cancel'),
      danger: true,
      onConfirm: async () => {
        const value = await purgeEntries([entry.entry], false)
        const failure = firstFailure(value, ['purged', 'not-found'])
        notifyChanged()
        await load()
        if (failure !== undefined) throw new Error(errorForCode(failure.code, t))
        showToast(t('toastPurged'))
      },
    })
  }

  const purgeAll = (): void => {
    if (trash.length === 0) return
    requestConfirmation({
      title: t('trashPurgeTitle'),
      message: t('trashPurgeAllMessage', {
        n: formatCount(trash.length, lang),
        size: formatBytes(trashBytes, lang),
      }),
      confirmLabel: t('trashPurgeAll'),
      cancelLabel: t('cancel'),
      danger: true,
      onConfirm: async () => {
        const value = await purgeEntries(undefined, true)
        const failure = firstFailure(value, ['purged', 'not-found'])
        notifyChanged()
        await load()
        if (failure !== undefined) throw new Error(errorForCode(failure.code, t))
        showToast(t('toastPurged'))
      },
    })
  }

  const openRow = async (row: SessionRowView): Promise<void> => {
    if (row.blockedReason === 'subagent') {
      showToast(t('openSubagentBlocked'))
      return
    }
    if (openSession === undefined) {
      showToast(t('openUnavailable'))
      return
    }
    try {
      await openSession(row.id, row.archived)
      close?.()
    } catch (error) {
      showToast(t('openFailed', { message: messageOf(error) }))
    }
  }

  const renderRow = (row: SessionRowView) => {
    const blocked = scanStatus(row, t)
    return (
      <div key={row.id} className={`dsh-hcc-row ${row.deletable ? '' : 'dsh-hcc-row-disabled'}`} role="row">
        <div role="cell">
          <input
            type="checkbox"
            className="dsh-hcc-checkbox"
            checked={selected.has(row.id)}
            disabled={!row.deletable}
            aria-label={`${t('tableTitle')}: ${row.title}`}
            onChange={event => {
              setSelected(toggleSelection(selected, row.id, event.target.checked))
            }}
          />
        </div>
        <div className="dsh-hcc-cell dsh-hcc-cell-title" role="cell">
          <div className="dsh-hcc-title-line">
            <span className="dsh-hcc-title-text" title={row.title}>{row.title}</span>
            <button
              type="button"
              className="dsh-hcc-open"
              disabled={row.blockedReason === 'subagent'}
              title={row.blockedReason === 'subagent' ? t('openSubagentBlocked') : undefined}
              aria-label={`${row.archived ? t('restoreAndOpen') : t('openSession')}: ${row.title}`}
              onClick={() => { void openRow(row) }}
            >
              {row.archived ? t('restoreAndOpen') : t('openSession')}
            </button>
          </div>
          <span className="dsh-hcc-badges">
            {row.archived && <span className="dsh-hcc-badge dsh-hcc-badge-archived">{t('badgeArchived')}</span>}
            {row.pinned && <span className="dsh-hcc-badge">{t('badgePinned')}</span>}
            {row.running && <span className="dsh-hcc-badge dsh-hcc-badge-live">{t('badgeRunning')}</span>}
            {row.live && !row.running && <span className="dsh-hcc-badge dsh-hcc-badge-live">{t('badgeLive')}</span>}
            {row.childCount > 0 && (
              <span className="dsh-hcc-badge">{t('badgeChildren', { n: formatCount(row.childCount, lang) })}</span>
            )}
            {!row.deletable && <span className="dsh-hcc-badge dsh-hcc-badge-blocked">{blocked || t('badgeBlocked')}</span>}
          </span>
        </div>
        <div className="dsh-hcc-cell dsh-hcc-col-cwd" role="cell" title={row.cwd ?? ''}>
          {row.cwd === undefined || row.cwd === '' ? '—' : truncate(row.cwd, 60)}
        </div>
        <div className="dsh-hcc-cell dsh-hcc-col-updated" role="cell">{formatDateTime(row.updatedAt, lang)}</div>
        <div className="dsh-hcc-cell" role="cell">{formatBytes(row.sizeBytes, lang)}</div>
        <div className="dsh-hcc-cell dsh-hcc-col-state" role="cell">
          <span className="dsh-hcc-badges">
            {row.deletable
              ? <span className="dsh-hcc-badge">{t('filterDeletable')}</span>
              : <span className="dsh-hcc-badge dsh-hcc-badge-blocked">{blocked || t('badgeBlocked')}</span>}
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="dsh-hcc-settings">
      <div className="dsh-hcc-header">
        <div className="dsh-hcc-toolbar">
          <h2 className="dsh-hcc-heading">{t('sectionLabel')}</h2>
          <span style={{ flex: '1 1 auto' }} />
          <button
            type="button"
            className="dsh-hcc-button dsh-hcc-button-sm"
            disabled={loading}
            onClick={() => { void load() }}
          >
            {t('refresh')}
          </button>
        </div>
        <p className="dsh-hcc-description">{t('settingsDescription')}</p>
      </div>

      <div className="dsh-hcc-stats">
        <div className="dsh-hcc-stat">
          <div className="dsh-hcc-stat-label">{t('tableTitle')}</div>
          <div className="dsh-hcc-stat-value">{formatCount(overview?.totals.sessions ?? 0, lang)}</div>
        </div>
        <div className="dsh-hcc-stat">
          <div className="dsh-hcc-stat-label">{t('tableSize')}</div>
          <div className="dsh-hcc-stat-value">{formatBytes(overview?.totals.bytes ?? 0, lang)}</div>
        </div>
        <div className="dsh-hcc-stat">
          <div className="dsh-hcc-stat-label">{t('trashTitle')}</div>
          <div className="dsh-hcc-stat-value">
            {t('trashEntryCount', { n: formatCount(overview?.totals.trashEntries ?? 0, lang) })}
          </div>
        </div>
        <div className="dsh-hcc-stat">
          <div className="dsh-hcc-stat-label">{t('trashTitle')} · {t('tableSize')}</div>
          <div className="dsh-hcc-stat-value">{formatBytes(overview?.totals.trashBytes ?? 0, lang)}</div>
        </div>
      </div>

      <div className="dsh-hcc-toolbar">
        <input
          className="dsh-hcc-input dsh-hcc-search-input"
          value={query}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          onChange={event => setQuery(event.target.value)}
        />
        <select
          className="dsh-hcc-select dsh-hcc-project-select"
          value={project}
          aria-label={t('projectFilter')}
          onChange={event => setProject(event.target.value)}
        >
          <option value="all">{t('projectAll')} ({formatCount(sessions.length, lang)})</option>
          {projects.map(option => (
            <option
              key={option.key}
              value={option.key}
              title={option.key === NO_PROJECT_KEY ? t('projectNoCwd') : option.key}
            >
              {option.key === NO_PROJECT_KEY ? t('projectNoCwd') : option.label} ({formatCount(option.count, lang)})
            </option>
          ))}
        </select>
        {filterOptions.map(([mode, label, count]) => (
          <button
            key={mode}
            type="button"
            className={`dsh-hcc-chip ${filter === mode ? 'dsh-hcc-chip-active' : ''}`}
            aria-pressed={filter === mode}
            onClick={() => setFilter(mode)}
          >
            {t(label)} ({formatCount(count, lang)})
          </button>
        ))}
        <select
          className="dsh-hcc-select"
          value={sort}
          aria-label={t('tableUpdated')}
          onChange={event => setSort(event.target.value as SortMode)}
        >
          <option value="updated">{t('sortUpdated')}</option>
          <option value="size">{t('sortSize')}</option>
          <option value="title">{t('sortTitle')}</option>
        </select>
      </div>

      {searchActive && (
        <div className="dsh-hcc-search-note" role="status">{t('searchAllStatuses')}</div>
      )}

      {counts.blocked > 0 && !searchActive && (
        <div className="dsh-hcc-notice" role="status">
          {t('noticeBlocked', { n: formatCount(counts.blocked, lang) })}
        </div>
      )}

      {error !== null && overview === null && (
        <div className="dsh-hcc-error" role="alert">
          {t('loadError', { message: error })}
          <button type="button" className="dsh-hcc-button dsh-hcc-button-sm dsh-hcc-retry" onClick={() => { void load() }}>
            {t('retry')}
          </button>
        </div>
      )}
      {error !== null && overview !== null && (
        <div className="dsh-hcc-error" role="alert">{t('loadError', { message: error })}</div>
      )}
      {overview === null && loading && <div className="dsh-hcc-loading">{t('loading')}</div>}

      {overview !== null && (
        <>
          <div className="dsh-hcc-table" role="table" aria-label={t('sectionLabel')}>
            <div className="dsh-hcc-row-head" role="row">
              <div role="columnheader">
                <input
                  type="checkbox"
                  className="dsh-hcc-checkbox"
                  checked={allSelected}
                  disabled={visibleDeletable.length === 0}
                  aria-label={t('selectAll')}
                  onChange={toggleAll}
                />
              </div>
              <div role="columnheader">{t('tableTitle')}</div>
              <div role="columnheader" className="dsh-hcc-col-cwd">{t('tableCwd')}</div>
              <div role="columnheader" className="dsh-hcc-col-updated">{t('tableUpdated')}</div>
              <div role="columnheader">{t('tableSize')}</div>
              <div role="columnheader" className="dsh-hcc-col-state">{t('tableState')}</div>
            </div>
            {rows.length === 0
              ? <div className="dsh-hcc-empty">{query.trim() !== '' || filter !== 'all' || project !== 'all' ? t('emptyMatches') : t('emptySessions')}</div>
              : rows.map(renderRow)}
          </div>

          <div className="dsh-hcc-footer">
            <div className="dsh-hcc-footer-info">
              {t('selected', { n: formatCount(selectedRows.length, lang) })}
              {' · '}
              {t('selectedBytes', { size: formatBytes(totalSelectedBytes, lang) })}
            </div>
            <div className="dsh-hcc-footer-actions">
              <button
                type="button"
                className="dsh-hcc-button dsh-hcc-button-sm"
                disabled={selectedRows.length === 0}
                onClick={() => setSelected(new Set())}
              >
                {t('clearSelection')}
              </button>
              <button
                type="button"
                className="dsh-hcc-button dsh-hcc-button-danger dsh-hcc-button-sm"
                disabled={selectedRows.length === 0}
                onClick={deleteSelected}
              >
                {t('deleteSelected')}
              </button>
            </div>
          </div>

          <div className="dsh-hcc-trash">
            <div className="dsh-hcc-trash-head">
              <div>
                <div className="dsh-hcc-trash-title">{t('trashTitle')}</div>
                <div className="dsh-hcc-trash-desc">{t('trashDescription')}</div>
              </div>
              <button
                type="button"
                className="dsh-hcc-button dsh-hcc-button-sm"
                disabled={trash.length === 0}
                onClick={purgeAll}
              >
                {t('trashPurgeAll')}
              </button>
            </div>
            {trash.length === 0
              ? <div className="dsh-hcc-empty">{t('emptyTrash')}</div>
              : (
                <div className="dsh-hcc-trash-list">
                  {trash.map((entry) => {
                    const names = entry.sessions.map(session => session.title ?? session.id).join('、')
                    return (
                      <div key={entry.entry} className="dsh-hcc-trash-entry">
                        <div className="dsh-hcc-trash-main">
                          <div className="dsh-hcc-trash-names" title={names}>
                            {entry.invalid === true ? t('trashInvalid') : truncate(names, 90)}
                          </div>
                          <div className="dsh-hcc-trash-meta">
                            {t('trashDeletedAt', { time: formatDateTime(entry.deletedAt, lang) })}
                            {' · '}
                            {t('trashSessionCount', { n: formatCount(entry.sessionCount, lang) })}
                            {' · '}
                            {formatBytes(entry.totalBytes, lang)}
                            {entry.invalid === true && <span className="dsh-hcc-badge dsh-hcc-badge-blocked" style={{ marginLeft: 6 }}>{t('trashInvalid')}</span>}
                          </div>
                        </div>
                        <div className="dsh-hcc-trash-actions">
                          <button
                            type="button"
                            className="dsh-hcc-button dsh-hcc-button-sm"
                            disabled={entry.invalid === true}
                            onClick={() => restoreEntry(entry)}
                          >
                            {t('trashRestore')}
                          </button>
                          <button
                            type="button"
                            className="dsh-hcc-button dsh-hcc-button-danger dsh-hcc-button-sm"
                            onClick={() => purgeOne(entry)}
                          >
                            {t('trashPurge')}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
          </div>
        </>
      )}
    </div>
  )
}
