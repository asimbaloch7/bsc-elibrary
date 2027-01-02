import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './modern.css'
import './book-cards.css'
import './responsive.css'
import App from './App.jsx'
import { PwaProvider } from './pwa/InstallApp.jsx'
import { startPwa } from './pwa/client.js'

startPwa()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PwaProvider>
      <App />
    </PwaProvider>
  </StrictMode>,
)
