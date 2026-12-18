import type { CapabilityService, CapturedImage } from '../types'

export interface CameraStartOptions {
  facing: 'environment' | 'user'
  /** Preferred capture width in pixels; the device may choose differently. */
  idealWidth?: number
}

export interface CameraControls {
  torch: boolean
  zoom?: { min: number; max: number }
}

export interface CameraSession {
  /** Live preview stream to attach to a <video> element. */
  readonly stream: MediaStream
  captureFrame(): Promise<CapturedImage>
  /**
   * Cheap synchronous sample of the current frame, scaled so its longest side
   * is at most `maxSide` (optionally a centred square). Null until the
   * camera delivers frames. Pixels never leave the device.
   */
  sampleFrame(maxSide: number, options?: { square?: boolean; crop?: { w: number; h: number } }): ImageData | null
  /** What the camera track can adjust on this device (torch, zoom). Empty where unsupported. */
  controls?(): CameraControls
  /** Toggle the torch where the device supports it. */
  setTorch?(on: boolean): Promise<void>
  /** Set the zoom where the device supports it (clamped to its range). */
  setZoom?(level: number): Promise<void>
  stop(): void
}

/**
 * Camera access. Implementations: browser getUserMedia (PWA), with a
 * Capacitor Camera plugin adapter planned for native builds. A file-input
 * fallback must always exist (iOS standalone PWAs can deny live camera).
 */
export interface CameraService extends CapabilityService {
  start(options: CameraStartOptions): Promise<CameraSession>
  /** Pick or capture a single photo via the OS picker (<input capture>). */
  pickPhoto?(): Promise<CapturedImage | null>
}
