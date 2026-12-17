import type { MeasurementSystem } from '../domain/measurement'
import { getDatabase } from './db'

export type Appearance = 'system' | 'light' | 'dark'

export interface AppSettings {
  appearance: Appearance
  /** Consent for sending scanned barcode numbers to Open Food Facts. */
  productLookup: 'ask' | 'allowed' | 'off'
  /** ISO time of the last successful backup export. */
  lastBackupAt: string | null
  /** Display and input units. Stored values are always metric. */
  measurement: MeasurementSystem
  /** Quick-add hydration amount in millilitres; null = the default for the measurement system (8 fl oz / 250 mL). */
  quickWaterMl: number | null
  /** Whether to show the optional training-context field when logging. */
  showActivityContext: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: 'system',
  productLookup: 'ask',
  lastBackupAt: null,
  measurement: 'us',
  quickWaterMl: null,
  showActivityContext: true,
}

export async function loadSettings(): Promise<AppSettings> {
  const rows = await getDatabase().settings.toArray()
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  return { ...DEFAULT_SETTINGS, ...stored } as AppSettings
}

export async function saveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
  await getDatabase().settings.put({ key, value })
}
