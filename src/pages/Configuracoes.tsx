import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'

export default function Configuracoes() {
  const { usuario } = useAuth()
  const master = usuario?.papel === 'master'
  const local = useLocation()
  const [pendentes, setPendentes] = useState(0)

  useEffect(() => {
    if (!master) return
    supabase.from('usuarios').select('id', { count: 'exact', head: true }).eq('status', 'pendente')
      .then(({ count }) => setPendentes(count ?? 0))
  }, [master, local.pathname])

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
            <NavLink to="usuarios" className={classe}>
              Usuários{pendentes > 0 && <span className="aba-contador" aria-label={`${pendentes} aguardando aprovação`}>{pendentes}</span>}
            </NavLink>
            <NavLink to="atividades" className={classe}>Atividades</NavLink>
            <NavLink to="filiais" className={classe}>Filiais</NavLink>
            <NavLink to="backup" className={classe}>Backup</NavLink>
          </>
        )}
        <NavLink to="temas" className={classe}>Temas</NavLink>
      </nav>
      <Outlet />
    </>
  )
}
