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
  /** 1F.1 source-verification status (scientific and data sources only). */
  status?: SourceStatus
  /** Date the source itself was actually inspected; null when it could not be. */
  verifiedOn?: string | null
  /** Table, section or page inspected. */
  section?: string
  /** Calculations or data this source supports in Prosper. */
  supports?: string[]
}

export type SourceStatus = 'verified' | 'partial' | 'pending' | 'superseded'
export const SOURCE_STATUS_LABELS: Record<SourceStatus, string> = {
  verified: 'Independently source-verified',
  partial: 'Partially verified',
  pending: 'Verification pending',
  superseded: 'Superseded',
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
