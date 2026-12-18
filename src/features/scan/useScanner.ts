import { useCallback, useEffect, useRef, useState } from 'react'
import { labelValueCount, parseNutritionLabel, type ParsedLabel } from '../../domain/labelParser'
import {
  CameraError,
  difference,
  getServices,
  thumbnail,
  toImageData,
  type BarcodeDetection,
  type CameraSession,
  type CapturedImage,
  type ImageInput,
  type OcrLine,
  type RecognitionResult,
  type RecognitionStatus,
} from '../../services'

export type CameraState = 'starting' | 'live' | 'denied' | 'unavailable' | 'in-use' | 'error' | 'stopped'
export type Hint = 'aim' | 'steady' | 'analysing' | 'dark' | 'label' | 'reading' | 'closer' | 'nobarcode'
export type OcrState = 'idle' | 'loading' | 'reading' | 'error'

/** Sampling cadence. Cheap checks run every tick; inference is gated. */
const TICK_MS = 250
/** Mean absolute pixel change (0–255) on a 32×32 thumbnail. */
const STILL_BELOW = 7
const SCENE_CHANGED_ABOVE = 16
const MIN_INFERENCE_GAP_MS = 1500
/** Live barcode frames: the centre of the frame (what the viewfinder shows) at more detail than before. */
const BARCODE_SAMPLE = 1280
const BARCODE_CROP = { w: 1, h: 0.75 }
/** With a native detector, software decoding of live frames runs at most this often (CPU). */
const SOFTWARE_FALLBACK_MS = 700
/** Barcode-only mode: suggest moving closer after this long without a code. */
const NO_BARCODE_HINT_MS = 7000
/** Camera request: higher resolution for small barcodes and label print, where the device offers it. */
const CAMERA_WIDTH = 1920
const FOOD_SAMPLE = 448
/** Ignore the same code again for this long after it was dismissed. */
const BARCODE_REPEAT_MS = 4000
/** Label mode: frames for OCR, and how many values make a frame "a label". */
const LABEL_SAMPLE = 1600
const LABEL_STILL_TICKS = 3
const LABEL_MIN_VALUES = 4
const MIN_OCR_GAP_MS = 2000

export interface Scanner {
  cameraState: CameraState
  stream: MediaStream | null
  hint: Hint
  barcode: BarcodeDetection | null
  food: RecognitionResult | null
  analysing: boolean
  recognition: RecognitionStatus
  modelCached: boolean | null
  /** True while the user is reviewing a result; sampling is paused. */
  paused: boolean
  /** Label mode: read Nutrition Facts with on-device OCR instead of recognising food. */
  labelMode: boolean
  label: { parsed: ParsedLabel; text: string; lines?: OcrLine[]; glare?: boolean } | null
  ocrState: OcrState
  /** A photo or shutter capture in barcode-only mode found no barcode. */
  barcodeMiss: boolean
  /** Torch and zoom where the device supports them (null = not offered). */
  torch: { on: boolean; toggle(): void } | null
  zoom: { level: number; cycle(): void } | null
  setLabelMode(on: boolean): void
  retryCamera(): void
  downloadModel(): void
  /** Try recognition again after a failure (clears this device's failure memory). */
  retryRecognition(): void
  captureNow(): void
  pickPhoto(): void
  /** A still from the camera (or a chosen photo) without analysing it — for Complete Plate. */
  captureStill(): Promise<CapturedImage | null>
  pickStill(): Promise<CapturedImage | null>
  setPaused(p: boolean): void
  clearResults(): void
}

/**
 * `active` false releases the camera (stream stopped, sampling ends) while the
 * page shows a task that doesn't need it — plate analysis or a confirmation
 * form — and restarts it when the task closes. Results and loaded models stay.
 */
export interface ScannerOptions {
  /** Label mode: decide whether OCR text is worth showing (default: ≥ 4 Nutrition Facts values). */
  acceptLabel?: (text: string) => boolean
  /**
   * Label mode: read with the OCR label profile (crop, more detail, extra
   * passes when the first is insufficient). `score` rates a reading, `enough`
   * stops further passes. Without it, label reading is unchanged.
   */
  labelProfile?: { score: (text: string) => number; enough: number }
  /** Outside label mode, look only for barcodes (no food recognition). */
  barcodeOnly?: boolean
}

export function useScanner(active = true, options: ScannerOptions = {}): Scanner {
  const acceptRef = useRef(options.acceptLabel)
  const profileRef = useRef(options.labelProfile)
  const barcodeOnlyRef = useRef(Boolean(options.barcodeOnly))
  useEffect(() => {
    acceptRef.current = options.acceptLabel
    profileRef.current = options.labelProfile
    barcodeOnlyRef.current = Boolean(options.barcodeOnly)
  }, [options.acceptLabel, options.labelProfile, options.barcodeOnly])
  const services = getServices()
  const [cameraState, setCameraState] = useState<CameraState>('starting')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [hint, setHint] = useState<Hint>('aim')
  const [barcode, setBarcode] = useState<BarcodeDetection | null>(null)
  const [food, setFood] = useState<RecognitionResult | null>(null)
  const [analysing, setAnalysing] = useState(false)
  const [recognition, setRecognition] = useState<RecognitionStatus>({ state: 'idle' })
  const [modelCached, setModelCached] = useState<boolean | null>(null)
  const [paused, setPausedState] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [labelMode, setLabelModeState] = useState(false)
  const [label, setLabel] = useState<Scanner['label']>(null)
  const [ocrState, setOcrState] = useState<OcrState>('idle')
  const [barcodeMiss, setBarcodeMiss] = useState(false)
  const [controls, setControls] = useState<{ torch: boolean; zoom?: { min: number; max: number } }>({ torch: false })
  const [torchOn, setTorchOn] = useState(false)
  const [zoomLevel, setZoomLevel] = useState(1)
  const labelModeRef = useRef(false)

  const session = useRef<CameraSession | null>(null)
  const recognitionRef = useRef(recognition)
  useEffect(() => {
    recognitionRef.current = recognition
  }, [recognition])
  const pausedRef = useRef(false)
  const loop = useRef({
    prevThumb: null as Uint8Array | null,
    inferredThumb: null as Uint8Array | null,
    stillTicks: 0,
    inflight: false,
    lastInferenceAt: 0,
    lastBarcodeAt: 0,
    pendingCode: null as string | null,
    ignored: new Map<string, number>(),
    currentCode: null as string | null,
    ocrThumb: null as Uint8Array | null,
    lastOcrAt: 0,
    lastSoftwareAt: 0,
    vertical: false,
    searchingSince: 0,
  })

  const setPaused = useCallback((p: boolean) => {
    pausedRef.current = p
    setPausedState(p)
  }, [])

  // Model status and auto-load when it is already on the device.
  useEffect(() => {
    const rec = services.recognition
    const off = rec.subscribe?.(setRecognition)
    let cancelled = false
    rec.isCached?.().then((cached) => {
      if (cancelled) return
      setModelCached(cached)
      if (cached) rec.prepare?.().catch(() => {})
    })
    return () => {
      cancelled = true
      off?.()
    }
  }, [services.recognition])

  const acceptBarcode = useCallback((d: BarcodeDetection, confirmed: boolean) => {
    const L = loop.current
    const code = d.gtin!
    const now = Date.now()
    L.lastBarcodeAt = now
    if (code === L.currentCode) return
    const ignoredAt = L.ignored.get(code)
    if (ignoredAt && now - ignoredAt < BARCODE_REPEAT_MS) return
    // Software decodes must agree twice in a row before they count.
    if (!confirmed && L.pendingCode !== code) {
      L.pendingCode = code
      return
    }
    L.pendingCode = null
    L.currentCode = code
    navigator.vibrate?.(30)
    setBarcode(d)
    setFood(null)
    setPaused(true)
  }, [setPaused])

  const runRecognition = useCallback(
    async (image: ImageData, fromStill: boolean) => {
      const L = loop.current
      L.inflight = true
      L.lastInferenceAt = Date.now()
      setAnalysing(true)
      try {
        const result = await services.recognition.recognize(image)
        if (fromStill || !pausedRef.current) {
          setFood(result)
          // Hold a food suggestion still so it doesn't change while the user reaches to tap it.
          if (result.isFood) setPaused(true)
        }
      } catch {
        // A failed frame is not worth surfacing; the next still frame retries.
      } finally {
        L.inflight = false
        setAnalysing(false)
      }
    },
    [services.recognition, setPaused],
  )

  /** OCR one image. Auto-captured frames must look like a label; manual ones are always shown. */
  const runOcr = useCallback(
    async (image: ImageInput, manual: boolean) => {
      const L = loop.current
      L.inflight = true
      L.lastOcrAt = Date.now()
      setOcrState('reading')
      setHint('reading')
      try {
        const profile = profileRef.current
        const { text, lines, glare } = await services.ocr.recognize(
          image,
          // Extra passes only for a deliberate capture or a frame that nearly read: live frames stay cheap.
          profile ? { profile: 'label', score: profile.score, enough: profile.enough, retry: manual } : undefined,
        )
        const parsed = parseNutritionLabel(text)
        setOcrState('idle')
        if (!labelModeRef.current) return
        const accepted = acceptRef.current ? acceptRef.current(text) : labelValueCount(parsed) >= LABEL_MIN_VALUES
        if (manual || accepted) {
          navigator.vibrate?.(30)
          setLabel({ parsed, text, ...(lines ? { lines } : {}), ...(glare ? { glare } : {}) })
          setPaused(true)
        } else setHint('closer')
      } catch {
        setOcrState('error')
      } finally {
        L.inflight = false
      }
    },
    [services.ocr, setPaused],
  )

  // Camera lifecycle: start on mount / retry / visibility, always release on leave.
  useEffect(() => {
    let cancelled = false
    let current: CameraSession | null = null

    async function start() {
      if (!active || document.visibilityState !== 'visible') return
      setCameraState('starting')
      try {
        const s = await services.camera.start({ facing: 'environment', idealWidth: CAMERA_WIDTH })
        if (cancelled) return s.stop()
        current = s
        session.current = s
        setStream(s.stream)
        setControls(s.controls?.() ?? { torch: false })
        setTorchOn(false)
        setZoomLevel(1)
        loop.current.searchingSince = Date.now()
        setCameraState('live')
      } catch (err) {
        if (cancelled) return
        const reason = err instanceof CameraError ? err.reason : 'error'
        setCameraState(reason === 'permission-denied' ? 'denied' : reason === 'unsupported' ? 'unavailable' : reason === 'in-use' ? 'in-use' : 'error')
      }
    }

    function stop() {
      current?.stop()
      current = null
      session.current = null
      setStream(null)
    }

    function onVisibility() {
      if (document.visibilityState === 'hidden') {
        stop()
        setCameraState('stopped')
      } else if (!current) start()
    }

    if (active) start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
      setCameraState('stopped')
    }
  }, [services.camera, attempt, active])

  // Sampling loop.
  useEffect(() => {
    if (cameraState !== 'live') return
    let timer: number
    let busy = false
    const L = loop.current

    const tick = async () => {
      timer = window.setTimeout(tick, TICK_MS)
      const s = session.current
      if (!s || busy || pausedRef.current) return
      busy = true
      try {
        const small = s.sampleFrame(64)
        if (!small) return
        const thumb = thumbnail(small)
        const motion = L.prevThumb ? difference(thumb, L.prevThumb) : 255
        L.prevThumb = thumb
        L.stillTicks = motion < STILL_BELOW ? L.stillTicks + 1 : 0
        const brightness = thumb.reduce((a, b) => a + b, 0) / thumb.length

        if (labelModeRef.current) {
          const sceneChanged = !L.ocrThumb || difference(thumb, L.ocrThumb) > SCENE_CHANGED_ABOVE
          if (brightness < 25) setHint('dark')
          else if (!L.inflight && L.stillTicks < LABEL_STILL_TICKS && sceneChanged) setHint('label')
          if (
            !L.inflight &&
            L.stillTicks >= LABEL_STILL_TICKS &&
            sceneChanged &&
            brightness >= 25 &&
            Date.now() - L.lastOcrAt > MIN_OCR_GAP_MS
          ) {
            const big = s.sampleFrame(LABEL_SAMPLE)
            if (big) {
              L.ocrThumb = thumb
              await runOcr(big, false)
            }
          }
          return
        }

        const frame = s.sampleFrame(BARCODE_SAMPLE, { crop: BARCODE_CROP })
        if (frame) {
          const now = Date.now()
          const native = await (services.barcode as { usesNativeDetector?: () => Promise<boolean> }).usesNativeDetector?.()
          // Native devices: the software fallback runs on steady frames only, a few times a second at most.
          const fallback = !native || (L.stillTicks >= 1 && now - L.lastSoftwareAt > SOFTWARE_FALLBACK_MS)
          if (fallback) {
            L.lastSoftwareAt = now
            L.vertical = !L.vertical
          }
          const found = (await services.barcode.detect(frame, { effort: 'live', fallback, vertical: L.vertical }).catch(() => [])).find((d) => d.gtin)
          if (found) {
            L.searchingSince = Date.now()
            acceptBarcode(found, found.decoder === 'native')
            return
          }
          if (fallback) L.pendingCode = null
        }
        if (barcodeOnlyRef.current && L.searchingSince && Date.now() - L.searchingSince > NO_BARCODE_HINT_MS && brightness >= 25) {
          setHint('nobarcode')
          return
        }

        const ready = recognitionRef.current.state === 'ready' && !L.inflight
        const sceneChanged = !L.inferredThumb || difference(thumb, L.inferredThumb) > SCENE_CHANGED_ABOVE
        const now = Date.now()
        if (brightness < 25) setHint('dark')
        else if (L.stillTicks < 2) setHint('aim')
        else setHint(sceneChanged ? 'steady' : 'aim')

        if (
          ready &&
          !barcodeOnlyRef.current &&
          L.stillTicks >= 2 &&
          sceneChanged &&
          brightness >= 25 &&
          now - L.lastInferenceAt > MIN_INFERENCE_GAP_MS &&
          now - L.lastBarcodeAt > MIN_INFERENCE_GAP_MS
        ) {
          const square = s.sampleFrame(FOOD_SAMPLE, { square: true })
          if (square) {
            L.inferredThumb = thumb
            setHint('analysing')
            await runRecognition(square, false)
          }
        }
      } finally {
        busy = false
      }
    }
    timer = window.setTimeout(tick, TICK_MS)
    return () => window.clearTimeout(timer)
  }, [cameraState, services.barcode, services.recognition, acceptBarcode, runRecognition, runOcr])

  const analyseStill = useCallback(
    async (image: CapturedImage) => {
      if (labelModeRef.current) {
        await runOcr(image, true)
        return
      }
      const found = (await services.barcode.detect(image, { effort: 'still' }).catch(() => [])).find((d) => d.gtin)
      if (found) {
        loop.current.currentCode = null
        setBarcodeMiss(false)
        acceptBarcode(found, true)
        return
      }
      if (barcodeOnlyRef.current) {
        setBarcodeMiss(true)
        setPaused(true)
        return
      }
      if (recognitionRef.current.state === 'ready' && !barcodeOnlyRef.current) {
        setPaused(true)
        const square = await toImageData(image, FOOD_SAMPLE, true)
        if (square) await runRecognition(square, true)
      }
    },
    [services.barcode, acceptBarcode, runRecognition, runOcr, setPaused],
  )

  return {
    cameraState,
    stream,
    hint,
    barcode,
    food,
    analysing,
    recognition,
    modelCached,
    paused,
    labelMode,
    label,
    ocrState,
    barcodeMiss,
    torch: controls.torch && cameraState === 'live'
      ? {
          on: torchOn,
          toggle: () => {
            const next = !torchOn
            session.current?.setTorch?.(next).then(() => setTorchOn(next), () => {})
          },
        }
      : null,
    zoom: controls.zoom && controls.zoom.max >= 2 && cameraState === 'live'
      ? {
          level: zoomLevel,
          cycle: () => {
            // 1× → 2× → (3× where offered) → 1×: brings a small barcode or label print closer without moving.
            const steps = [1, 2, ...(controls.zoom!.max >= 3 ? [3] : [])].filter((z) => z >= controls.zoom!.min)
            const next = steps[(steps.indexOf(zoomLevel) + 1) % steps.length] ?? 1
            session.current?.setZoom?.(next).then(() => setZoomLevel(next), () => {})
          },
        }
      : null,
    setLabelMode: (on: boolean) => {
      labelModeRef.current = on
      setLabelModeState(on)
      setLabel(null)
      setHint(on ? 'label' : 'aim')
      loop.current.ocrThumb = null
      loop.current.stillTicks = 0
      loop.current.searchingSince = Date.now()
      if (on) {
        setOcrState('loading')
        services.ocr.prepare().then(() => setOcrState('idle'), () => setOcrState('error'))
      }
    },
    retryCamera: () => setAttempt((a) => a + 1),
    downloadModel: () => {
      services.recognition.prepare?.(undefined, { retry: true }).then(() => setModelCached(true)).catch(() => {})
    },
    retryRecognition: () => {
      services.recognition.prepare?.(undefined, { retry: true }).catch(() => {})
    },
    captureNow: () => {
      session.current?.captureFrame().then(analyseStill).catch(() => {})
    },
    pickPhoto: () => {
      services.camera.pickPhoto?.().then((img) => img && analyseStill(img))
    },
    captureStill: () => (session.current ? session.current.captureFrame().catch(() => null) : Promise.resolve(null)),
    pickStill: () => services.camera.pickPhoto?.().catch(() => null) ?? Promise.resolve(null),
    setPaused,
    clearResults: () => {
      const L = loop.current
      if (L.currentCode) L.ignored.set(L.currentCode, Date.now())
      L.currentCode = null
      L.inferredThumb = null
      L.stillTicks = 0
      L.ocrThumb = null
      L.searchingSince = Date.now()
      setBarcode(null)
      setFood(null)
      setLabel(null)
      setBarcodeMiss(false)
      setPaused(false)
    },
  }
}
