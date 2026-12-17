import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { startUpdates } from './app/appUpdate'
import { browserBarcode, browserCamera, foodRecognition, registerServices } from './services'
import { localNutritionDb } from './services/nutrition/localNutritionDb'
import { tesseractOcr } from './services/ocr/tesseractOcr'
import './styles/global.css'

// Capability implementations. Nothing here downloads or starts until the
// scanner asks for it; product lookups go online only with consent.
registerServices({
  camera: browserCamera,
  barcode: browserBarcode,
  recognition: foodRecognition,
  ocr: tesseractOcr,
  nutritionDb: localNutritionDb,
})

startUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
