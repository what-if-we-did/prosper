import type { MeasurementSystem } from '../domain/measurement'
import type { Profile } from '../domain/profile'
import type { CoachHistory, CoachPrefs } from '../domain/coach/preferences'
import { DEFAULT_THEME, type ThemeId } from '../styles/themes'
import { getDatabase } from './db'

export type Appearance = 'system' | 'light' | 'dark'
/** Presentation (1I-A): expressive Visual view or compact Data view. Independent of theme and appearance. */
export type ViewMode = 'visual' | 'data'
export const isViewMode = (v: unknown): v is ViewMode => v === 'visual' || v === 'data'

export interface AppSettings {
  appearance: Appearance
  /** Consent for sending scanned barcode numbers to Open Food Facts. */
  productLookup: 'ask' | 'allowed' | 'off'
  /** ISO time of the last successful backup export. */
  lastBackupAt: string | null
  /** ISO time of the last folder backup that was written and read back. Device-only. */
  lastExternalAt: string | null
  /** Keeps this device's folder backup file names apart in a shared folder. Device-only. */
  backupDeviceId: string | null
  /** Food names never to suggest again. */
  notForMe: string[]
  /** Saved-meal ids that Today logs in one tap. */
  habits: string[]
  /** The first-run welcome has been finished or skipped. */
  welcomeDone: boolean
  /** Whether Today suggests a backup when one is due. Device-only. */
  backupReminders: boolean
  /** When the backup reminder was last put off. Device-only, never in backups. */
  backupReminderDismissedAt: string | null
  /** Display and input units. Stored values are always metric. */
  measurement: MeasurementSystem
  /** Quick-add hydration amount in millilitres; null = the default for the measurement system (8 fl oz / 250 mL). */
  quickWaterMl: number | null
  /** Whether to show the optional training-context field when logging. */
  showActivityContext: boolean
  /** Scan logs one item at a time, or collects several into a meal before saving. */
  loggingMode: LoggingMode
  /** Colour theme (1E), independent of light/dark appearance. */
  theme: ThemeId
  /** Visual or Data presentation (1I-A), application-wide. In backups. */
  view: ViewMode
  /** Water shortcuts on Today in mL; null = the single `quickWaterMl` amount. */
  hydrationShortcuts: number[] | null
  /** Personal profile (1E); null when none was entered. */
  profile: Profile | null
  /** Nutrition guidance preferences (1H); null = defaults that follow the profile. In backups. */
  coach: CoachPrefs | null
  /** Guidance history (1H): dismissals, pauses, what was shown. Device-only, never in backups. */
  coachHistory: CoachHistory | null
}

export type LoggingMode = 'single' | 'multiple'

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: 'system',
  productLookup: 'ask',
  lastBackupAt: null,
  backupReminderDismissedAt: null,
  backupReminders: true,
  welcomeDone: false,
  notForMe: [],
  habits: [],
  lastExternalAt: null,
  backupDeviceId: null,
  measurement: 'us',
  quickWaterMl: null,
  showActivityContext: false,
  loggingMode: 'single',
  theme: DEFAULT_THEME,
  view: 'visual',
  hydrationShortcuts: null,
  profile: null,
  coach: null,
  coachHistory: null,
}

export async function loadSettings(): Promise<AppSettings> {
  const rows = await getDatabase().settings.toArray()
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  return { ...DEFAULT_SETTINGS, ...stored } as AppSettings
}

export async function saveSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
  await getDatabase().settings.put({ key, value })
}
