/** Browser capability probe — no permissions requested, nothing downloaded. */
export interface DeviceCapabilities {
  camera: boolean
  nativeBarcodeDetector: boolean
  indexedDb: boolean
  serviceWorker: boolean
  standalone: boolean
}

export function detectCapabilities(): DeviceCapabilities {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  return {
    camera: Boolean(nav?.mediaDevices?.getUserMedia),
    nativeBarcodeDetector: typeof globalThis !== 'undefined' && 'BarcodeDetector' in globalThis,
    indexedDb: typeof indexedDB !== 'undefined',
    serviceWorker: Boolean(nav && 'serviceWorker' in nav),
    standalone:
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(display-mode: standalone)').matches ||
        (nav as Navigator & { standalone?: boolean } | undefined)?.standalone === true),
  }
}
