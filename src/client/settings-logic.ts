/** Pure filtering, sorting, and selection helpers for the settings page. */

import type { SessionRowView } from '../shared/types.ts'
import type { Lang } from './locales.ts'

/** How the settings page narrows the session list. */
export type FilterMode = 'all' | 'deletable' | 'archived' | 'blocked'

/** How the settings page orders the session list. */
export type SortMode = 'updated' | 'size' | 'title'

/** Selection key for sessions whose stored header has no cwd. */
export const NO_PROJECT_KEY = '__no_project__'

/**
 * Project identity of one session row: its recorded cwd, or a sentinel for
 * rows stored without one.
 * @param row - overview row.
 */
export function projectKeyOf(row: SessionRowView): string {
  const cwd = row.cwd?.trim()
  return cwd === undefined || cwd === '' ? NO_PROJECT_KEY : cwd
}

/**
 * Human-readable basename of a project directory key.
 * @param key - project key (an absolute path or the sentinel).
 */
export function projectLabelOf(key: string): string {
  if (key === NO_PROJECT_KEY) return ''
  const parts = key.split(/[\\/]+/u).filter(part => part !== '')
  return parts[parts.length - 1] ?? key
}

/** One project option shown in the settings dropdown. */
export interface ProjectOption {
  readonly key: string
  readonly label: string
  readonly count: number
}

/**
 * Build the project dropdown options from every overview row. Duplicate
 * basenames gain their parent segment so two projects cannot look identical.
 * @param rows - authoritative overview rows.
 * @returns sorted options, without the synthetic "all projects" entry.
 */
export function projectOptions(rows: readonly SessionRowView[]): ProjectOption[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = projectKeyOf(row)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const baseCounts = new Map<string, number>()
  for (const key of counts.keys()) {
    const base = projectLabelOf(key)
    baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1)
  }
  const options: ProjectOption[] = []
  for (const [key, count] of counts) {
    const base = projectLabelOf(key)
    let label = base
    if (key !== NO_PROJECT_KEY && (baseCounts.get(base) ?? 0) > 1) {
      const parts = key.split(/[\\/]+/u).filter(part => part !== '')
      label = parts.length >= 2 ? `${parts[parts.length - 2]}/${base}` : base
    }
    options.push({ key, label, count })
  }
  return options.sort((left, right) => {
    if (left.key === NO_PROJECT_KEY) return 1
    if (right.key === NO_PROJECT_KEY) return -1
    return left.label.localeCompare(right.label)
  })
}

/**
 * Apply the project scope, search query, filter mode, and sort order.
 * @param rows - authoritative overview rows.
 * @param query - case-insensitive text matched against title, directory, and id.
 * @param filter - one of the filter modes.
 * @param sort - one of the sort modes.
 * @param lang - locale used for title collation.
 * @param project - project key, or 'all' for every project.
 * @returns a new sorted array.
 */
export function filterRows(
  rows: readonly SessionRowView[],
  query: string,
  filter: FilterMode,
  sort: SortMode,
  lang: Lang,
  project = 'all',
): SessionRowView[] {
  const needle = query.trim().toLocaleLowerCase()
  const filtered = rows.filter((row) => {
    if (project !== 'all' && projectKeyOf(row) !== project) return false
    if (filter === 'deletable' && !row.deletable) return false
    if (filter === 'archived' && !row.archived) return false
    if (filter === 'blocked' && row.deletable) return false
    if (needle === '') return true
    return [row.title, row.displayTitle, row.cwd ?? '', row.id]
      .some(value => value.toLocaleLowerCase().includes(needle))
  })
  return filtered.sort((left, right) => {
    if (sort === 'size') return right.sizeBytes - left.sizeBytes || right.updatedAt - left.updatedAt
    if (sort === 'title') return left.title.localeCompare(right.title, lang === 'zh' ? 'zh-CN' : 'en-US')
    return right.updatedAt - left.updatedAt || left.title.localeCompare(right.title)
  })
}

/**
 * Sum the sizes of the selected rows.
 * @param rows - current visible rows.
 * @param selected - selected session ids.
 */
export function selectedBytes(rows: readonly SessionRowView[], selected: ReadonlySet<string>): number {
  return rows.reduce((sum, row) => selected.has(row.id) ? sum + row.sizeBytes : sum, 0)
}

/**
 * Drop selected ids that are no longer present or no longer deletable.
 * @param selected - current selection.
 * @param rows - authoritative rows.
 */
export function pruneSelection(selected: ReadonlySet<string>, rows: readonly SessionRowView[]): Set<string> {
  const deletable = new Set(rows.filter(row => row.deletable).map(row => row.id))
  return new Set([...selected].filter(id => deletable.has(id)))
}

/**
 * Whether every visible row is selected.
 * @param rows - visible rows.
 * @param selected - current selection.
 */
export function isAllSelected(rows: readonly SessionRowView[], selected: ReadonlySet<string>): boolean {
  return rows.length > 0 && rows.every(row => selected.has(row.id))
}

/**
 * Toggle one id in a new selection set.
 * @param selected - current selection.
 * @param id - session id.
 * @param value - whether the id should be selected.
 */
export function toggleSelection(selected: ReadonlySet<string>, id: string, value: boolean): Set<string> {
  const next = new Set(selected)
  if (value) next.add(id)
  else next.delete(id)
  return next
}
