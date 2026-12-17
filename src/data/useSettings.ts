import { useLiveQuery } from 'dexie-react-hooks'
import { DEFAULT_SETTINGS, loadSettings, type AppSettings } from './settingsRepository'

export function useSettings(): AppSettings {
  return useLiveQuery(loadSettings, [], DEFAULT_SETTINGS)
}
