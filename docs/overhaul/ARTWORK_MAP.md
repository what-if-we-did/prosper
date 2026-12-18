# Existing reference inventory
Keep your current folder structure. These are archive/member names from owner-provided references, not assumed local paths. Locate only the relevant reference in the owner's existing folders; if unavailable ask once. Do not move or commit full mocks. No new mock generation. Both themes and views are independent; references may illustrate only one view. Scientific content in images is illustrative only.

Repository location: `reference/<archive name>/` at the repo root, with each archive's original PNGs committed unmodified (owner-approved, public repo). `.gitignore` re-includes only `*.png` in the listed archive folders; ZIPs and all other reference material stay ignored. Add a folder's exception when its archive arrives. The folder sits outside `public/` and the Vite/Workbox build, so nothing here is deployed. The images are AI-generated mocks (each carries a C2PA provenance manifest, left intact), and their names, weights and results are placeholders.

| Area | Archive | Path (repository-relative) | Status |
|---|---|---|---|
| Today | Theme_1_Today.zip | `reference/Theme_1_Today/Floral Wellness Dashboard at Sunrise-1 (generic greeting).png`; `reference/Theme_1_Today/Today#U2019s Nutrition Dashboard-2 (generic greeting).png` | Committed as edited copies: the named greeting was replaced with a generic "Good Morning" (name and comma inpainted, all other design and art unchanged; the edit drops the C2PA manifest). The originals stay local and git-ignored under their original filenames. |
| Meal Review | Theme_1_MealReview.zip | `reference/Theme_1_MealReview/Floral Meal Review Dashboard-1.png`; `reference/Theme_1_MealReview/Alpine Meal Review Dashboard-2.png` | Committed |
| Journal | Theme_1_Journal(1).zip | `reference/Theme_1_Journal/Botanical Wellness Journal Dashboard-1.png`; `reference/Theme_1_Journal/Alpine Journal App Dashboard-2.png` | Committed |
| Nutrition | Theme_1_Nutrition.zip | `reference/Theme_1_Nutrition/Watercolor Nutrition Wellness App Screen-1.png`; `reference/Theme_1_Nutrition/Alpine Nutrition Dashboard-2.png` | Committed |
| Insights | Theme_1_Insights.zip | `reference/Theme_1_Insights/Floral Watercolor Nutrition Insights-1.png`; `reference/Theme_1_Insights/Alpine Insights Dashboard-2.png` | Committed |
| Fueling | Theme_1_Fueling.zip | `reference/Theme_1_Fueling/Fueling Plan_ Train, Recover, Thrive-1.png`; `reference/Theme_1_Fueling/Fueling Plan Nature App Dashboard-2.png` | Committed |
| Competition | Alpine Competition Fueling Plan.zip | `reference/Alpine_Competition_Fueling_Plan/Alpine Competition Fueling Plan.png`; `reference/Alpine_Competition_Fueling_Plan/Botanical Wrestling Fuel Planner.png` | Committed |
| Settings / additional competition | Theme_1_Supporting.zip | `reference/Theme_1_Supporting/Floral and Alpine Settings Themes.png`; `reference/Theme_1_Supporting/Floral Wrestling Competition Dashboard-1.png`; `reference/Theme_1_Supporting/Botanical Wrestling Competition Dashboard-3.png`; `reference/Theme_1_Supporting/Floral Competition Dashboard Overview-2.png`; `reference/Theme_1_Supporting/Elegant Competition Analytics Dashboard-4.png` | Committed |

No dedicated dark or active camera mock in these archives. Adapt approved design system. Use competition supplementary images as visual references only; approved scope overrides any extra mock content.

## Runtime artwork derived from these references (01)

Only these optimised crops enter the app (`src/assets/art/`, WebP, about 64 KB in total, precached for offline use). Each is a decorative landscape or flower region with no text, data or controls. The reference PNGs themselves are never bundled.

| Asset | Source (repository-relative) | Region (x0,y0,x1,y1 px) | Used for |
|---|---|---|---|
| `floral-band.webp` | `reference/Theme_1_Supporting/Floral and Alpine Settings Themes.png` | 0,1076,594,1168 | Floral light: header band, art banners, theme preview |
| `floral-meadow.webp` | `reference/Theme_1_Insights/Floral Watercolor Nutrition Insights-1.png` | 0,1306,1024,1380 | Floral light: page foot |
| `alpine-band.webp` | `reference/Theme_1_Supporting/Floral and Alpine Settings Themes.png` | 608,1072,1199,1168 | Alpine light: header band, page foot, banners, preview |
| `alpine-dusk.webp` | `reference/Alpine_Competition_Fueling_Plan/Alpine Competition Fueling Plan.png` | 0,1241,1024,1362 | Alpine dark (blue hour): header band, page foot, banners, preview |

Floral dark has no mock. It uses the existing hand-drawn SVG scenes (`src/ui/art/floral.tsx`), tinted by the botanical-twilight decor tokens. Later phases add contextual crops the same way: a clean region, cropped and optimised, recorded in this table.
