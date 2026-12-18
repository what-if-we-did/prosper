import { drawToImageData } from '../image/frames'
import type { Availability, CapturedImage } from '../types'
import type { CameraControls, CameraService, CameraSession, CameraStartOptions } from './CameraService'

export type CameraFailure = 'permission-denied' | 'unsupported' | 'in-use' | 'error'

export class CameraError extends Error {
  readonly reason: CameraFailure
  constructor(reason: CameraFailure, message: string) {
    super(message)
    this.reason = reason
  }
}

function mapError(err: unknown): CameraError {
  const name = (err as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return new CameraError('permission-denied', 'Camera permission was denied')
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return new CameraError('unsupported', 'No camera found')
  if (name === 'NotReadableError' || name === 'AbortError') return new CameraError('in-use', 'The camera is in use by another app')
  return new CameraError('error', (err as Error)?.message ?? 'Camera failed to start')
}

/** Track capabilities beyond lib.dom's types (Chrome on Android exposes these; Safari and Firefox mostly don't). */
interface ExtendedCapabilities extends MediaTrackCapabilities {
  torch?: boolean
  zoom?: { min: number; max: number; step?: number }
  focusMode?: string[]
}

function capabilitiesOf(track: MediaStreamTrack | undefined): ExtendedCapabilities {
  try {
    return (track?.getCapabilities?.() ?? {}) as ExtendedCapabilities
  } catch {
    return {}
  }
}

/** Continuous autofocus where offered: close-up labels and barcodes otherwise stay blurred on some phones. */
async function preferContinuousFocus(track: MediaStreamTrack | undefined): Promise<void> {
  const caps = capabilitiesOf(track)
  if (!track || !caps.focusMode?.includes('continuous')) return
  try {
    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
  } catch {
    // Not every device honours it; the default focus still works.
  }
}

class BrowserCameraSession implements CameraSession {
  readonly stream: MediaStream
  private readonly video: HTMLVideoElement

  constructor(stream: MediaStream, video: HTMLVideoElement) {
    this.stream = stream
    this.video = video
  }

  private get track(): MediaStreamTrack | undefined {
    return this.stream.getVideoTracks()[0]
  }

  sampleFrame(maxSide: number, options: { square?: boolean; crop?: { w: number; h: number } } = {}): ImageData | null {
    if (this.video.readyState < 2) return null
    return drawToImageData(this.video, maxSide, options.square, options.crop)
  }

  controls(): CameraControls {
    const caps = capabilitiesOf(this.track)
    const zoom = caps.zoom && caps.zoom.max > caps.zoom.min ? { min: caps.zoom.min, max: caps.zoom.max } : undefined
    return { torch: caps.torch === true, ...(zoom ? { zoom } : {}) }
  }

  async setTorch(on: boolean): Promise<void> {
    if (!this.controls().torch) return
    await this.track?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
  }

  async setZoom(level: number): Promise<void> {
    const zoom = this.controls().zoom
    if (!zoom) return
    const z = Math.min(zoom.max, Math.max(zoom.min, level))
    await this.track?.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] })
  }

  async captureFrame(): Promise<CapturedImage> {
    const { videoWidth: w, videoHeight: h } = this.video
    if (!w || !h) throw new CameraError('error', 'No frame available yet')
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(this.video, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture failed'))), 'image/jpeg', 0.9),
    )
    return { blob, width: w, height: h, capturedAt: new Date().toISOString(), source: 'camera' }
  }

  stop(): void {
    for (const track of this.stream.getTracks()) track.stop()
    this.video.pause()
    this.video.srcObject = null
  }
}

/**
 * getUserMedia camera. Frames are sampled from an off-screen video element;
 * the UI attaches `session.stream` to its own preview element.
 */
export const browserCamera: CameraService = {
  descriptor: { id: 'browser-camera', version: '1', onDevice: true },

  async availability(): Promise<Availability> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return { available: false, reason: 'unsupported', detail: 'This browser cannot access a camera' }
    }
    try {
      const status = await navigator.permissions?.query({ name: 'camera' as PermissionName })
      if (status?.state === 'denied') return { available: false, reason: 'permission-denied' }
    } catch {
      // Permissions API without 'camera' (Firefox, older Safari): find out on start().
    }
    return { available: true }
  },

  async start(options: CameraStartOptions): Promise<CameraSession> {
    if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported', 'No camera API')
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: options.facing },
          width: { ideal: options.idealWidth ?? 1280 },
          height: { ideal: options.idealWidth ? Math.round(options.idealWidth * 0.75) : 960 },
        },
      })
    } catch (err) {
      throw mapError(err)
    }
    await preferContinuousFocus(stream.getVideoTracks()[0])
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.setAttribute('playsinline', '')
    video.srcObject = stream
    try {
      await video.play()
    } catch {
      // Autoplay of a muted stream is allowed nearly everywhere; frames still arrive.
    }
    return new BrowserCameraSession(stream, video)
  },

  /** OS photo picker (gallery or camera, at the user's choice). Must be called from a user gesture. */
  pickPhoto(): Promise<CapturedImage | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/*'
      input.addEventListener('change', async () => {
        const file = input.files?.[0]
        if (!file) return resolve(null)
        try {
          const bmp = await createImageBitmap(file)
          const result = { blob: file, width: bmp.width, height: bmp.height, capturedAt: new Date().toISOString(), source: 'file' as const }
          bmp.close()
          resolve(result)
        } catch {
          resolve(null)
        }
      })
      input.addEventListener('cancel', () => resolve(null))
      input.click()
    })
  },
}
