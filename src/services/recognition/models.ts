/**
 * Recognition models Prosper can use. Both are optional downloads, stored on
 * the device and run there; either works alone and they combine when both are
 * installed. Sizes are disclosed before download (exact sizes come from each
 * model's manifest; these are the approximate figures shown beforehand).
 */
export interface RecognitionModelInfo {
  /** Stable key used in settings and status. */
  key: 'everyday' | 'dishes'
  /** Folder under public/models/. */
  dir: string
  title: string
  capabilities: string
  approxBytes: number
  model: string
  license: string
}

export const RECOGNITION_MODELS: RecognitionModelInfo[] = [
  {
    key: 'everyday',
    dir: 'everyday',
    title: 'Everyday foods',
    capabilities: 'Fruit, vegetables, plain cooked foods, staples, dairy, nuts, drinks and snacks — about 250 foods, including the 101 dishes',
    approxBytes: 70_300_000,
    model: 'SigLIP 2 (Google), base, 4-bit',
    license: 'Apache-2.0',
  },
  {
    key: 'dishes',
    dir: 'food101',
    title: 'Prepared dishes',
    capabilities: '101 restaurant-style dishes (Food-101). Most accurate for plated meals; adds to Everyday foods when both are installed',
    approxBytes: 93_300_000,
    model: 'Swin-Base fine-tuned on Food-101, int8',
    license: 'Apache-2.0',
  },
]

export type ModelKey = RecognitionModelInfo['key']

export function modelInfo(key: ModelKey): RecognitionModelInfo {
  return RECOGNITION_MODELS.find((m) => m.key === key)!
}
