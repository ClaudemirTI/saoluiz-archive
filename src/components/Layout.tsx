import { NavLink, Outlet } from 'react-router-dom'
import Marca from './Marca'
import { useAuth } from '../auth'
import { NOME_PAPEL } from '../supabase'

const Icone = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

export default function Layout() {
  const { usuario, sair } = useAuth()
  const master = usuario?.papel === 'master'
  const classe = ({ isActive }: { isActive: boolean }) => `menu-item${isActive ? ' ativo' : ''}`

  return (
    <div className="portal">
      <aside className="menu">
        <Marca />
        <nav aria-label="Menu principal">
          <NavLink to="/" end className={classe}>
            <Icone d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />Início
          </NavLink>
          <span className="menu-item">
            <Icone d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16zM4 20c3-6 7-9 11-11" />Hortifruti
            <span className="selo">em breve</span>
          </span>
          <span className="menu-item">
            <Icone d="M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14" />Recebimento
            <span className="selo">em breve</span>
          </span>
          {master && (
            <>
              <NavLink to="/usuarios" className={classe}>
                <Icone d="M16 19c0-2.2-1.8-4-4-4H7c-2.2 0-4 1.8-4 4M9.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M21 19c0-1.9-1.3-3.5-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8" />Usuários
              </NavLink>
              <NavLink to="/atividades" className={classe}>
                <Icone d="M22 12h-4l-3 9L9 3l-3 9H2" />Atividades
              </NavLink>
            </>
          )}
        </nav>
        <div className="usuario-box">
          <span className="avatar">{usuario?.nome_completo.charAt(0).toUpperCase()}</span>
          <div>
            <strong>{usuario?.nome_completo.split(' ')[0]}</strong>
            <span>{usuario?.papel ? NOME_PAPEL[usuario.papel] : ''}</span>
          </div>
        </div>
        <button className="sair" type="button" onClick={sair}>Sair</button>
      </aside>
      <main className="conteudo">
        <Outlet />
      </main>
    </div>
  )
}
