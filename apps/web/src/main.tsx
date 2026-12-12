import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { applyTheme } from './ui/theme.js'
import { App } from './App.js'
import '@fontsource-variable/sora'
import './styles.css'

applyTheme() // antes da primeira tela, para não piscar no tema errado
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
