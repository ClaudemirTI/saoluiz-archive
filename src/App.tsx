import { Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from './auth'
import Login from './pages/Login'
import Cadastro from './pages/Cadastro'
import Layout from './components/Layout'
import Inicio from './pages/Inicio'
import Usuarios from './pages/Usuarios'
import Atividades from './pages/Atividades'

function Protegida({ children, soMaster = false }: { children: ReactNode; soMaster?: boolean }) {
  const { usuario, carregando } = useAuth()
  if (carregando) return <div className="carregando">Carregando…</div>
  if (!usuario) return <Navigate to="/login" replace />
  if (soMaster && usuario.papel !== 'master') return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/cadastro" element={<Cadastro />} />
      <Route element={<Protegida><Layout /></Protegida>}>
        <Route index element={<Inicio />} />
        <Route path="usuarios" element={<Protegida soMaster><Usuarios /></Protegida>} />
        <Route path="atividades" element={<Protegida soMaster><Atividades /></Protegida>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
