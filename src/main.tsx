import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import { browserBarcode, browserCamera, foodRecognition, registerServices } from './services'
import './styles/global.css'

// On-device capability implementations (Assignment 1B). Nothing here
// downloads or starts until the scanner asks for it.
registerServices({ camera: browserCamera, barcode: browserBarcode, recognition: foodRecognition })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
