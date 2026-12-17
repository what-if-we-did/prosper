import type { BarcodeService } from './barcode/BarcodeService'
import type { CameraService } from './camera/CameraService'
import type { NutritionDatabaseService } from './nutrition/NutritionDatabaseService'
import type { NutritionLabelParser, OcrService } from './ocr/OcrService'
import type { FoodRecognitionService } from './recognition/FoodRecognitionService'
import { notImplemented, type ServiceDescriptor } from './types'

export interface Services {
  camera: CameraService
  barcode: BarcodeService
  ocr: OcrService
  labelParser: NutritionLabelParser
  recognition: FoodRecognitionService
  nutritionDb: NutritionDatabaseService
}

const placeholder = (id: string): ServiceDescriptor => ({ id: `placeholder:${id}`, version: '0', onDevice: true })
const unavailable = (what: string) => () => Promise.reject(new Error(`${what} is not implemented yet`))

/** Placeholders so the UI can be wired before real implementations exist. */
const defaults: Services = {
  camera: {
    descriptor: placeholder('camera'),
    availability: async () => notImplemented('Camera capture arrives in Assignment 1B'),
    start: unavailable('Camera'),
  },
  barcode: {
    descriptor: placeholder('barcode'),
    availability: async () => notImplemented('Barcode scanning arrives in Assignment 1B'),
    detect: unavailable('Barcode decoding'),
  },
  ocr: {
    descriptor: placeholder('ocr'),
    availability: async () => notImplemented('Label reading is planned after barcode scanning'),
    recognize: unavailable('OCR'),
  },
  labelParser: { parse: () => null },
  recognition: {
    descriptor: placeholder('recognition'),
    availability: async () => notImplemented('Photo recognition is planned after barcode scanning'),
    recognize: unavailable('Food recognition'),
  },
  nutritionDb: {
    descriptor: placeholder('nutrition-db'),
    availability: async () => notImplemented('Food database arrives in Assignment 1B'),
    search: async () => [],
    getFood: async () => null,
    lookupBarcode: async () => null,
  },
}

let current: Services = { ...defaults }

export function getServices(): Services {
  return current
}

/** Replace one or more services (at startup, or in tests). */
export function registerServices(overrides: Partial<Services>): void {
  current = { ...current, ...overrides }
}

export function resetServices(): void {
  current = { ...defaults }
}
