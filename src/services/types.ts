/**
 * Shared types for capability services. Implementations arrive in
 * Assignment 1B and later; Assignment 1A only defines the contracts and
 * "unavailable" placeholders so the UI can be built against them.
 */

export type Availability =
  | { available: true }
  | { available: false; reason: 'not-implemented' | 'unsupported' | 'permission-denied' | 'not-loaded' | 'error'; detail?: string }

/** A still image handed between services. Pixels stay on the device. */
export interface CapturedImage {
  blob: Blob
  width: number
  height: number
  /** ISO-8601 timestamp. */
  capturedAt: string
  source: 'camera' | 'file'
}

/** Anything a decoder can read from. */
export type ImageInput = CapturedImage | ImageBitmap | ImageData | HTMLVideoElement | HTMLCanvasElement | Blob

/** Identifies the code or model that produced a result, for provenance and licensing. */
export interface ServiceDescriptor {
  id: string
  version: string
  license?: string
  /** True when processing happens entirely on the device. */
  onDevice: boolean
}

export interface CapabilityService {
  readonly descriptor: ServiceDescriptor
  availability(): Promise<Availability>
}

export const notImplemented = (detail?: string): Availability => ({
  available: false,
  reason: 'not-implemented',
  detail,
})
