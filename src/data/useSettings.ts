import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_SETTINGS, loadSettings, type AppSettings } from './settingsRepository'

export function useSettings(): AppSettings {
  return useLiveQuery(loadSettings, [], DEFAULT_SETTINGS)
}

/**
 * Settings, or undefined while they are still loading (BUG-07): forms that
 * start from stored values must not initialise from the defaults before the
 * stored values arrive.
 */
export function useLoadedSettings(): AppSettings | undefined {
  return useLiveQuery(loadSettings, [])
}
