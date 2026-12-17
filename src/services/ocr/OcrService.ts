import type { NutrientProfile } from '../../domain/nutrients'
import type { Serving } from '../../domain/journal'
import type { CapabilityService, ImageInput } from '../types'

export interface OcrLine {
  text: string
  confidence: number
  /** Normalised 0–1 bounding box. */
  box?: { x: number; y: number; width: number; height: number }
}

export interface OcrResult {
  text: string
  lines: OcrLine[]
  language?: string
}

/** On-device text recognition. */
export interface OcrService extends CapabilityService {
  recognize(image: ImageInput, options?: { languages?: string[] }): Promise<OcrResult>
}

export interface ParsedNutritionLabel {
  /** Basis the label states, e.g. per 100 g or per serving. */
  basis: { kind: 'per-100g' | 'per-100ml' | 'per-serving'; serving?: Serving }
  /** Values read from the label are `verified`; values the parser had to infer are `estimated`. Absent = unknown. */
  nutrients: NutrientProfile
  warnings: string[]
}

/** Turns OCR text into structured nutrition facts. Pure logic, no model. */
export interface NutritionLabelParser {
  parse(ocr: OcrResult): ParsedNutritionLabel | null
}
