# Prosper

**Nourish your potential.** A camera-first, local-first food journal by **What If We Did**.

Prosper makes food journaling nearly effortless, starting with a busy teenage competitive athlete and designed to serve people of any age, lifestyle and nutritional need. It is about nourishment, growth, strength, performance and recovery — never restriction.

> Status: a working app with two local journals. Switch on Today and back up each journal separately. The choice lasts for the tab session. Anyone with browser access can switch journals. It logs by search, one tap, barcode, nutrition label or photo; compares recorded intake with published references; finds other sources of a nutrient; and keeps everything on the device, with backups. US customary or metric units, a ~2,500-food offline USDA library, two themes (Floral and Alpine) with light, dark, Visual and Data views, and optional on-device food recognition.

## Principles

- **Private by default.** Everything is stored on the device in IndexedDB. Camera frames and label images are analysed on the device and never uploaded or saved. The only network lookup (Open Food Facts) is off until you allow it and sends just the barcode number. No account, no server, no analytics.
- **Local-first, free to run.** No paid AI, no subscriptions, no API keys.
- **Honest data.** Every value is *verified*, *estimated* or *unknown*. Missing information is never shown or summed as zero.
- **No guilt.** Adults can compare current and starting weight. No calorie targets, scores or streak pressure. No chatbot.

## Getting started

Requires Node.js 22+.

```bash
npm install
```

Food recognition needs the model files (git-ignored; Everyday foods ~70 MB and Prepared dishes ~93 MB, pinned revisions and SHA-256). Without them the app still runs; recognition reports itself unavailable.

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
| `npm test` | Vitest (domain, units, search, label parser, persistence, backup, product lookup, food library, model store, fusion, barcode decoder) |
| `npm run fetch-model` | Download and verify both recognition models into `public/models/` (`node tools/fetch-model.mjs everyday` for one) |
| `node tools/build-generic-foods.mjs --sr … --fndds …` | Rebuild `src/data/genericFoods.json` from the USDA FoodData Central CSV downloads (see the script header) |
| `node tools/recognition/build-embeddings.mjs …` | Rebuild the everyday-foods label embeddings after editing `tools/recognition/vocabulary.mjs` |

`BASE_PATH` overrides the public base path (default `/prosper/`), e.g. `BASE_PATH=./ npm run build` for a Capacitor bundle.

## Backups and recovery

Everything is in the browser on one device. Settings → **Data & Privacy**:

- **Download backup** saves a standard `.json` file of everything, including an unfinished meal. No password. **It holds your personal data in readable form, so store it somewhere private**, ideally off the device.
- **Restore backup** opens `.json` or `.prosper` files, shows what is inside, then merges or replaces. A damaged file is refused unless you choose to recover what can be read.
- **Automatic backups to a folder** (desktop Chrome and Edge; other browsers may not offer it): hourly while the app is open, when something changed. The last 30 days that have a backup are kept, one file a day, within about 300 MB (never fewer than three files). A folder synced by your own cloud app gives an off-device copy.
- **Recovery copies** help undo mistakes. They live on the same device and are lost with it.
- **Advanced privacy** (optional): a password-protected `.prosper` backup, or password protection for folder backups (12 or more characters; asked again each time Prosper is reopened). **A forgotten password cannot be recovered.**

**Browser limits.** The browser decides whether storage is protected from cleanup, and protection never covers clearing site data. Safari may delete data of sites not opened for a while unless installed to the Home Screen. Prosper cannot confirm a downloaded file was kept. After a restart the browser may ask you to allow the folder again. Background tabs may run the hourly save late.

## Deployment

`.github/workflows/deploy.yml` lints, tests, fetches the pinned models (cached), builds on every push and pull request, and deploys `main` to GitHub Pages. The models are served from the app's own origin. One-time setup: **Settings → Pages → Source: GitHub Actions**.

## Documentation

- [Vision](docs/VISION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Backlog](docs/BACKLOG.md)
- [Handoff](docs/HANDOFF.md) — read this first when picking up the next assignment
- [Third-party licences](THIRD_PARTY_LICENSES.md)

## Licence

No licence has been chosen yet; all rights reserved by What If We Did until one is added. Third-party components are listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
