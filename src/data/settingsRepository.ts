import { getDatabase } from './db'

export type Appearance = 'system' | 'light' | 'dark'

export interface AppSettings {
  appearance: Appearance
  /** Quick-add hydration amount in millilitres. */
  quickWaterMl: number
  /** Whether to show the optional training-context field when logging. */
  showActivityContext: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: 'system',
  quickWaterMl: 250,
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
