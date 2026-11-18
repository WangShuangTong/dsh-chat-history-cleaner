/** Display formatting shared by the settings page and the overlay. */

import type { Lang } from './locales.ts'

/**
 * Format a byte count with binary units and at most one decimal.
 * @param bytes - non-negative byte count.
 * @param lang - locale used for number grouping.
 */
export function formatBytes(bytes: number, lang: Lang): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = safe
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  const formatter = new Intl.NumberFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
  return `${formatter.format(value)} ${units[unit] ?? 'B'}`
}

/**
 * Format an epoch-millisecond timestamp in the user's local time.
 * @param ms - epoch milliseconds.
 * @param lang - interface language.
 */
export function formatDateTime(ms: number, lang: Lang): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—'
  try {
    return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms))
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ')
  }
}

/**
 * Format an integer count with grouping.
 * @param value - count.
 * @param lang - interface language.
 */
export function formatCount(value: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === 'zh' ? 'zh-CN' : 'en-US').format(Math.max(0, Math.trunc(value)))
}

/**
 * Truncate a string to a fixed number of characters, appending an ellipsis.
 * @param text - source text.
 * @param max - maximum characters including the ellipsis.
 */
export function truncate(text: string, max: number): string {
  if (max <= 0) return ''
  const characters = [...text]
  if (characters.length <= max) return text
  return `${characters.slice(0, Math.max(0, max - 1)).join('')}…`
}
