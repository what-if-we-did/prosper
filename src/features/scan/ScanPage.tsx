import { useEffect, useState } from 'react'
import { useSettings } from '../../data/useSettings'
import { detectCapabilities, getServices, type Availability } from '../../services'
import { QuickAddForm } from '../journal/QuickAddForm'

type ServiceKey = 'camera' | 'barcode' | 'ocr' | 'recognition' | 'nutritionDb'
const LABELS: Record<ServiceKey, string> = {
  camera: 'Camera capture',
  barcode: 'Barcode scanning',
  ocr: 'Label reading',
  recognition: 'Photo recognition',
  nutritionDb: 'Food database',
}

/**
 * The camera-first entry point. In Assignment 1A it shows what this device
 * supports and which capabilities are wired, with manual logging as the
 * always-available fallback.
 */
export function ScanPage() {
  const settings = useSettings()
  const device = detectCapabilities()
  const [status, setStatus] = useState<Partial<Record<ServiceKey, Availability>>>({})

  useEffect(() => {
    const services = getServices()
    let cancelled = false
    Promise.all(
      (Object.keys(LABELS) as ServiceKey[]).map(async (k) => [k, await services[k].availability()] as const),
    ).then((pairs) => {
      if (!cancelled) setStatus(Object.fromEntries(pairs))
    })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Scan</h1>
        <p className="page__subtitle">Point, snap, done — coming soon.</p>
      </header>

      <section className="card" aria-labelledby="cap-title">
        <h2 className="card__title" id="cap-title">Capture readiness</h2>
        <ul className="capabilities">
          <li><span>Camera on this device</span><strong>{device.camera ? 'Available' : 'Not available'}</strong></li>
          <li><span>Native barcode detector</span><strong>{device.nativeBarcodeDetector ? 'Yes' : 'No (fallback planned)'}</strong></li>
          {(Object.keys(LABELS) as ServiceKey[]).map((k) => (
            <li key={k}>
              <span>{LABELS[k]}</span>
              <strong>{status[k] === undefined ? '…' : status[k]!.available ? 'Ready' : 'Not yet'}</strong>
            </li>
          ))}
        </ul>
        <p className="note">Photos and scans will be processed on your device. Nothing is uploaded.</p>
      </section>

      <section className="card" aria-labelledby="manual-title">
        <h2 className="card__title" id="manual-title">Log it manually</h2>
        <QuickAddForm showActivity={settings.showActivityContext} />
      </section>
    </div>
  )
}
