import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CameraError,
  difference,
  getServices,
  thumbnail,
  toImageData,
  type BarcodeDetection,
  type CameraSession,
  type CapturedImage,
  type RecognitionResult,
  type RecognitionStatus,
} from '../../services'

export type CameraState = 'starting' | 'live' | 'denied' | 'unavailable' | 'in-use' | 'error' | 'stopped'
export type Hint = 'aim' | 'steady' | 'analysing' | 'dark'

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
  retryCamera(): void
  downloadModel(): void
  captureNow(): void
  pickPhoto(): void
  setPaused(p: boolean): void
  clearResults(): void
}

export function useScanner(): Scanner {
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

  // Camera lifecycle: start on mount / retry / visibility, always release on leave.
  useEffect(() => {
    let cancelled = false
    let current: CameraSession | null = null

    async function start() {
      if (document.visibilityState !== 'visible') return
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

    start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [services.camera, attempt])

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
  }, [cameraState, services.barcode, services.recognition, acceptBarcode, runRecognition])

  const analyseStill = useCallback(
    async (image: CapturedImage) => {
      const frame = await toImageData(image, BARCODE_SAMPLE)
      const found = frame ? (await services.barcode.detect(frame).catch(() => [])).find((d) => d.gtin) : undefined
      if (found) {
        loop.current.currentCode = null
        acceptBarcode(found, true)
        return
      }
      if (recognitionRef.current.state === 'ready') {
        setPaused(true)
        const square = await toImageData(image, FOOD_SAMPLE, true)
        if (square) await runRecognition(square, true)
      }
    },
    [services.barcode, acceptBarcode, runRecognition, setPaused],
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
    retryCamera: () => setAttempt((a) => a + 1),
    downloadModel: () => {
      services.recognition.prepare?.().then(() => setModelCached(true)).catch(() => {})
    },
    captureNow: () => {
      session.current?.captureFrame().then(analyseStill).catch(() => {})
    },
    pickPhoto: () => {
      services.camera.pickPhoto?.().then((img) => img && analyseStill(img))
    },
    setPaused,
    clearResults: () => {
      const L = loop.current
      if (L.currentCode) L.ignored.set(L.currentCode, Date.now())
      L.currentCode = null
      L.inferredThumb = null
      L.stillTicks = 0
      setBarcode(null)
      setFood(null)
      setPaused(false)
    },
  }
}
