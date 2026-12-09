import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from './auth'
import FichaPublica from './pages/FichaPublica'
import Login from './pages/Login'
import Cadastro from './pages/Cadastro'
import Layout from './components/Layout'
import Inicio from './pages/Inicio'
import Configuracoes from './pages/Configuracoes'
import Usuarios from './pages/Usuarios'
import Atividades from './pages/Atividades'
import Filiais from './pages/Filiais'
import Backup from './pages/Backup'
import Temas from './pages/Temas'
import DefinirSenha from './pages/DefinirSenha'
import Area from './pages/Area'

function Protegida({ children, soMaster = false }: { children: ReactNode; soMaster?: boolean }) {
  const { usuario, carregando } = useAuth()
  const local = useLocation()
  if (carregando) return <div className="carregando">Carregando…</div>
  // guarda para onde a pessoa ia (ex.: QR da etiqueta) e volta para lá depois do login
  if (!usuario) return <Navigate to="/login" replace state={{ destino: local.pathname + local.search }} />
  if (soMaster && usuario.papel !== 'master') return <Navigate to="/config/temas" replace />
  return <>{children}</>
}

function ConfigInicio() {
  const { usuario } = useAuth()
  return <Navigate to={usuario?.papel === 'master' ? 'usuarios' : 'temas'} replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/cadastro" element={<Cadastro />} />
      <Route path="/definir-senha" element={<DefinirSenha />} />
      <Route path="/e/:codigo" element={<FichaPublica />} />
      <Route element={<Protegida><Layout /></Protegida>}>
        <Route index element={<Inicio />} />
        <Route path="area/:id" element={<Area />} />
        <Route path="config" element={<Configuracoes />}>
          <Route index element={<ConfigInicio />} />
          <Route path="usuarios" element={<Protegida soMaster><Usuarios /></Protegida>} />
          <Route path="atividades" element={<Protegida soMaster><Atividades /></Protegida>} />
          <Route path="filiais" element={<Protegida soMaster><Filiais /></Protegida>} />
          <Route path="backup" element={<Protegida soMaster><Backup /></Protegida>} />
          <Route path="temas" element={<Temas />} />
        </Route>
        <Route path="usuarios" element={<Navigate to="/config/usuarios" replace />} />
        <Route path="atividades" element={<Navigate to="/config/atividades" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
