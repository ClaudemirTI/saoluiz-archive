import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './auth'
import App from './App'
import { configurado } from './supabase'
import './styles.css'
import { aplicarTema, temaSalvo } from './tema'

aplicarTema(temaSalvo())

const raiz = createRoot(document.getElementById('root')!)

if (!configurado) {
  raiz.render(
    <div className="carregando" style={{ padding: 24, textAlign: 'center' }}>
      Sistema sem configuração: cadastre VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY na Vercel e faça um novo deploy.
    </div>,
  )
} else raiz.render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
