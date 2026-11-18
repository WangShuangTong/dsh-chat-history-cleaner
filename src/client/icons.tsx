/** Inline icons; the plugin does not import the DSH icon library. */

import type { SettingsSectionIconProps } from './context.ts'

/** Small destructive-action glyph for the Session menu row. */
export function TrashIcon({ size = 14 }: { readonly size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 4.5h10M6.4 4.5V3.2h3.2v1.3M4.4 4.5l.55 8.1c.04.62.56 1.1 1.18 1.1h3.74c.62 0 1.14-.48 1.18-1.1l.55-8.1M6.6 7v4M9.4 7v4"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Settings navigation glyph for the history-cleaner section. */
export function HistorySectionIcon({ size, active }: SettingsSectionIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" data-active={active}>
      <path
        d="M2.5 4.2h11v2.1h-11zM3.6 6.3h8.8v6.2H3.6zM6.2 8.6h3.6"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
