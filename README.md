# Prosper

**Nourish your potential.** A camera-first, local-first food journal by **What If We Did**.

Prosper makes food journaling nearly effortless, starting with a busy teenage competitive athlete and designed to serve people of any age, lifestyle and nutritional need. It is about nourishment, growth, strength, performance and recovery — never restriction.

> Status: **Assignment 1A — Foundation.** Navigation, the journal data model, local persistence, PWA installation and deployment are in place. Camera, barcode, OCR and recognition are defined as interfaces only.

## Principles

- **Private by default.** Everything is stored on the device in IndexedDB. No account, no server, no analytics.
- **Local-first, free to run.** No paid AI, no subscriptions, no API keys.
- **Honest data.** Every value is *verified*, *estimated* or *unknown*. Missing information is never shown or summed as zero.
- **No guilt.** No calorie targets, weight-loss features, scores or streak pressure. No chatbot.

## Getting started

Requires Node.js 22+.

```bash
npm install
```

```bash
npm run dev
```

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server (http://localhost:5173/prosper/) |
| `npm run build` | Type-check and production build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Oxlint |
| `npm test` | Vitest (domain + IndexedDB persistence via fake-indexeddb) |

`BASE_PATH` overrides the public base path (default `/prosper/`), e.g. `BASE_PATH=./ npm run build` for a Capacitor bundle.

## Deployment

`.github/workflows/deploy.yml` lints, tests and builds on every push and pull request, and deploys `main` to GitHub Pages. One-time setup: **Settings → Pages → Source: GitHub Actions**.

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
