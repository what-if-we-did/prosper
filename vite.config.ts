import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the app from /prosper/. Override with BASE_PATH
// (e.g. BASE_PATH=./ for a Capacitor bundle, or / for a custom domain).
const base = process.env.BASE_PATH ?? '/prosper/'
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'Prosper',
        short_name: 'Prosper',
        description: 'Nourish your potential. A camera-first, private food journal.',
        lang: 'en',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f6f3e9',
        theme_color: '#56613a',
        categories: ['health', 'food', 'lifestyle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        // The ONNX runtime and model are large and opt-in: never precached
        // with the app shell. The model is cached by the app (modelStore);
        // the runtime wasm is cached on first use here.
        // OCR assets (public/ocr) are likewise loaded only when a label is scanned.
        globIgnores: ['**/models/**', '**/ocr/**'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/\/models\//, /\/ocr\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.endsWith('.wasm'),
            handler: 'CacheFirst',
            options: { cacheName: 'prosper-runtime-wasm', expiration: { maxEntries: 4 } },
          },
          {
            // Tesseract worker, core and English data: cached on first label scan, then offline.
            urlPattern: ({ url }) => url.pathname.includes('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'prosper-ocr-v1', expiration: { maxEntries: 8 } },
          },
        ],
      },
    }),
  ],
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
