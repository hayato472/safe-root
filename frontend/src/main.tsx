import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { NavigationProvider } from './context/NavigationContext'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NavigationProvider>
      <App />
    </NavigationProvider>
  </StrictMode>,
)
