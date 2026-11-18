/** Validated plugin configuration; shared by the Host and the browser half. */

/** Fully resolved configuration with defaults applied. */
export interface CleanerConfig {
  readonly debug: boolean
  /** Largest number of requested ids or entries accepted by one call. */
  readonly maxBatch: number
  /** How long the browser overlay keeps a toast on screen. */
  readonly toastMs: number
  /** Absolute trash directory override; absent means `<dsh home>/trash/chat-history`. */
  readonly trashDir?: string
}

/** Defaults applied when a key is absent or malformed. */
export const DEFAULT_CONFIG: CleanerConfig = {
  debug: false,
  maxBatch: 200,
  toastMs: 4000,
}

/** Type guard for a plain record. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Whether a path looks absolute on Windows or POSIX, without importing
 * `node:path` into the browser bundle.
 * @param value - candidate path.
 */
export function looksAbsolute(value: string): boolean {
  return /^[A-Za-z]:[\\/]/u.test(value) || /^\\\\/u.test(value) || value.startsWith('/')
}

function readBoolean(source: Record<string, unknown>, key: string, fallback: boolean, warn: (message: string) => void): boolean {
  const value = source[key]
  if (value === undefined) return fallback
  if (typeof value === 'boolean') return value
  warn(`config.${key} must be a boolean; using ${String(fallback)}`)
  return fallback
}

function readInt(
  source: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
  warn: (message: string) => void,
): number {
  const value = source[key]
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    warn(`config.${key} must be an integer; using ${String(fallback)}`)
    return fallback
  }
  const clamped = Math.min(Math.max(value, min), max)
  if (clamped !== value) warn(`config.${key} is outside ${String(min)}..${String(max)}; using ${String(clamped)}`)
  return clamped
}

/**
 * Validate a Loader row configuration. A malformed value degrades to its
 * default with a warning; it never prevents DSH from starting.
 * @param raw - Loader row `config` value.
 * @param warn - diagnostic sink.
 * @returns the resolved configuration.
 */
export function normalizeConfig(raw: unknown, warn: (message: string) => void): CleanerConfig {
  const source = isRecord(raw) ? raw : {}
  const trashValue = source.trashDir
  let trashDir: string | undefined
  if (trashValue !== undefined) {
    if (typeof trashValue !== 'string' || trashValue.trim() === '' || trashValue.length > 500 || !looksAbsolute(trashValue.trim())) {
      warn('config.trashDir must be an absolute path; using the default trash directory')
    } else {
      trashDir = trashValue.trim()
    }
  }
  return {
    debug: readBoolean(source, 'debug', DEFAULT_CONFIG.debug, warn),
    maxBatch: readInt(source, 'maxBatch', DEFAULT_CONFIG.maxBatch, 1, 500, warn),
    toastMs: readInt(source, 'toastMs', DEFAULT_CONFIG.toastMs, 1000, 60_000, warn),
    ...trashDir === undefined ? {} : { trashDir },
  }
}
