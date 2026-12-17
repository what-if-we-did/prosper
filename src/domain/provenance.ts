/**
 * Where a piece of nutritional information came from. Every journal entry
 * carries one or more provenance records; individual values point at them
 * through `provenanceId`.
 */
export type ProvenanceMethod =
  | 'manual' // typed by the user
  | 'barcode' // product resolved from a scanned GTIN
  | 'label-ocr' // read from a nutrition label photo
  | 'recognition' // inferred from a food photo
  | 'database' // looked up in a reference database by search
  | 'recipe' // computed from ingredients
  | 'typical-serving' // a default serving assumption

export type DataSourceId =
  | 'user'
  | 'usda-fdc' // USDA FoodData Central (public domain)
  | 'open-food-facts' // ODbL — requires attribution
  | 'on-device-model'
  | (string & {})

export interface Provenance {
  /** Unique within the owning record. */
  id: string
  method: ProvenanceMethod
  source: DataSourceId
  /** Source-specific identifier: FDC id, GTIN, model id + version, … */
  reference?: string
  /** Version or release of the dataset/model used. */
  sourceVersion?: string
  /** Attribution text that must be shown with this data, if any. */
  attribution?: string
  license?: string
  /** ISO-8601 timestamp of when the data was obtained. */
  retrievedAt: string
  /** 0–1 overall confidence of the method, when meaningful. */
  confidence?: number
  note?: string
}

export const manualProvenance = (id = 'manual'): Provenance => ({
  id,
  method: 'manual',
  source: 'user',
  retrievedAt: new Date().toISOString(),
})
