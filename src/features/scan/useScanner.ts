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
  type RecognitionResult,
  type RecognitionStatus,
} from '../../services'

export type CameraState = 'starting' | 'live' | 'denied' | 'unavailable' | 'in-use' | 'error' | 'stopped'
export type Hint = 'aim' | 'steady' | 'analysing' | 'dark' | 'label' | 'reading' | 'closer'
export type OcrState = 'idle' | 'loading' | 'reading' | 'error'

/** Sampling cadence. Cheap checks run every tick; inference is gated. */
const TICK_MS = 250
/** Mean absolute pixel change (0–255) on a 32×32 thumbnail. */
const STILL_BELOW = 7
const SCENE_CHANGED_ABOVE = 16
const MIN_INFERENCE_GAP_MS = 1500
const BARCODE_SAMPLE = 960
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
  label: { parsed: ParsedLabel; text: string } | null
  ocrState: OcrState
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
export function useScanner(active = true, options: { /** Label mode: decide whether OCR text is worth showing (default: ≥ 4 Nutrition Facts values). */ acceptLabel?: (text: string) => boolean; /** Outside label mode, look only for barcodes (no food recognition). */ barcodeOnly?: boolean } = {}): Scanner {
  const acceptRef = useRef(options.acceptLabel)
  const barcodeOnlyRef = useRef(Boolean(options.barcodeOnly))
  useEffect(() => {
    acceptRef.current = options.acceptLabel
    barcodeOnlyRef.current = Boolean(options.barcodeOnly)
  }, [options.acceptLabel, options.barcodeOnly])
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
        const { text } = await services.ocr.recognize(image)
        const parsed = parseNutritionLabel(text)
        setOcrState('idle')
        if (!labelModeRef.current) return
        const accepted = acceptRef.current ? acceptRef.current(text) : labelValueCount(parsed) >= LABEL_MIN_VALUES
        if (manual || accepted) {
          navigator.vibrate?.(30)
          setLabel({ parsed, text })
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
        const s = await services.camera.start({ facing: 'environment', idealWidth: 1280 })
        if (cancelled) return s.stop()
        current = s
        session.current = s
        setStream(s.stream)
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

        const frame = s.sampleFrame(BARCODE_SAMPLE)
        if (frame) {
          const native = await (services.barcode as { usesNativeDetector?: () => Promise<boolean> }).usesNativeDetector?.()
          const found = (await services.barcode.detect(frame).catch(() => [])).find((d) => d.gtin)
          if (found) {
            acceptBarcode(found, Boolean(native))
            return
          }
          L.pendingCode = null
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
      const frame = await toImageData(image, BARCODE_SAMPLE)
      const found = frame ? (await services.barcode.detect(frame).catch(() => [])).find((d) => d.gtin) : undefined
      if (found) {
        loop.current.currentCode = null
        acceptBarcode(found, true)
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
    setLabelMode: (on: boolean) => {
      labelModeRef.current = on
      setLabelModeState(on)
      setLabel(null)
      setHint(on ? 'label' : 'aim')
      loop.current.ocrThumb = null
      loop.current.stillTicks = 0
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
      setBarcode(null)
      setFood(null)
      setLabel(null)
      setPaused(false)
    },
  }
}
