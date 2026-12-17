/**
 * Central source registry (1F). One entry per source Prosper actually uses;
 * datasets (e.g. dri.json) and screens refer to sources by id so metadata is
 * never duplicated. Extend `registry.json` when 1G/1H start using a source —
 * never list a source before a feature uses it.
 */
import data from './registry.json'

export type SourceCategory = 'reference' | 'composition' | 'recognition' | 'guidance'

export interface Source {
  id: string
  category: SourceCategory
  organization: string
  title: string
  /** What kind of source this is; only descriptions the source supports. */
  kind: string
  role: string
  /** Official site or publication; empty for user-provided data. */
  url: string
  version: string
  /** When and how the source was last checked, stated honestly. */
  verified: string
  limitations: string[]
}

const RAW = data.sources as Record<string, Omit<Source, 'id'>>

export const REGISTRY_VERSION = data.version
export const CATEGORIES = data.categories as { id: SourceCategory; title: string; empty?: string }[]

export function getSource(id: string): Source {
  const s = RAW[id]
  if (!s) throw new Error(`Unknown source ${id}`)
  return { id, ...s }
}

export const sourcesIn = (category: SourceCategory): Source[] =>
  Object.keys(RAW)
    .map(getSource)
    .filter((s) => s.category === category)
