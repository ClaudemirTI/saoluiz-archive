import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth'

export default function Configuracoes() {
  const { usuario } = useAuth()
  const master = usuario?.papel === 'master'
  const classe = ({ isActive }: { isActive: boolean }) => `aba${isActive ? ' ativo' : ''}`

  return (
    <>
      <header className="cabecalho">
        <span>{master ? 'Administração do portal' : 'Suas preferências'}</span>
        <h1>Configurações</h1>
      </header>
      <nav className="abas" aria-label="Configurações">
        {master && (
          <>
            <NavLink to="usuarios" className={classe}>Usuários</NavLink>
            <NavLink to="atividades" className={classe}>Atividades</NavLink>
            <NavLink to="filiais" className={classe}>Filiais</NavLink>
          </>
        )}
        <NavLink to="temas" className={classe}>Temas</NavLink>
      </nav>
      <Outlet />
    </>
  )
}
