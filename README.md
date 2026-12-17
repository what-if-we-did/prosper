# Prosper

**Nourish your potential.** A camera-first, local-first food journal by **What If We Did**.

Prosper makes food journaling nearly effortless, starting with a busy teenage competitive athlete and designed to serve people of any age, lifestyle and nutritional need. It is about nourishment, growth, strength, performance and recovery — never restriction.

> Status: **Assignment 1C — Intelligent Capture.** Barcodes resolve to Open Food Facts product data (with consent, cached on the device), nutrition labels are read on the device, recognised dishes get generic USDA estimates, entries can be edited and re-logged, and data can be backed up and restored — on top of the 1B camera scanner and the 1A journal foundation.

## Principles

- **Private by default.** Everything is stored on the device in IndexedDB. Camera frames and label images are analysed on the device and never uploaded or saved. The only network lookup (Open Food Facts) is off until you allow it and sends just the barcode number. No account, no server, no analytics.
- **Local-first, free to run.** No paid AI, no subscriptions, no API keys.
- **Honest data.** Every value is *verified*, *estimated* or *unknown*. Missing information is never shown or summed as zero.
- **No guilt.** No calorie targets, weight-loss features, scores or streak pressure. No chatbot.

## Getting started

Requires Node.js 22+.

```bash
npm install
```

Food recognition needs the model files (git-ignored, ~93 MB, pinned revision and SHA-256). Without them the app still runs; recognition reports itself unavailable.

```bash
npm run fetch-model
```

```bash
npm run dev
```

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server (http://localhost:5173/prosper/); copies OCR assets into `public/ocr/` first |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Oxlint |
| `npm test` | Vitest (domain, label parser, persistence, backup, product lookup, barcode decoder) |
| `npm run fetch-model` | Download and verify the food recognition model into `public/models/` |

`BASE_PATH` overrides the public base path (default `/prosper/`), e.g. `BASE_PATH=./ npm run build` for a Capacitor bundle.

## Deployment

`.github/workflows/deploy.yml` lints, tests, fetches the pinned model (cached), builds on every push and pull request, and deploys `main` to GitHub Pages. The model is served from the app's own origin. One-time setup: **Settings → Pages → Source: GitHub Actions**.

## Documentation

- [Vision](docs/VISION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Backlog](docs/BACKLOG.md)
- [Handoff](docs/HANDOFF.md) — read this first when picking up the next assignment
- [NutriLens reference review](docs/reference/NUTRILENS_REVIEW.md)
- [Third-party licences](THIRD_PARTY_LICENSES.md)

## Licence

No licence has been chosen yet; all rights reserved by What If We Did until one is added. Third-party components are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
