import { Navigate, useParams } from 'react-router-dom'
import { AREAS } from '../areas'
import { useAuth } from '../auth'
import { NOME_NIVEL } from '../supabase'
import Loja from './Loja'
import Escalas from './Escalas'
import Chamados from './Chamados'

export default function Area() {
  const { id } = useParams()
  const { nivel } = useAuth()
  const area = AREAS.find((a) => a.id === id)
  if (!area || nivel(area.id) === 'sem_acesso') return <Navigate to="/" replace />
  if (area.id === 'loja') return <Loja />
  if (area.id === 'escalas') return <Escalas />
  if (area.id === 'ti') return <Chamados />

  return (
    <>
      <header className="cabecalho">
        <span>{area.grupo} · seu acesso: {NOME_NIVEL[nivel(area.id)]}</span>
        <h1>{area.nome}</h1>
      </header>
      <div className="cartao" style={{ maxWidth: 720 }}>
        <span className="icone">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={area.icone} /></svg>
        </span>
        <div>
          <h3>Em construção</h3>
          <p>{area.resumo}. Esta área está sendo preparada. O que está previsto:</p>
        </div>
        <ul className="lista-prevista">
          {area.previsto.map((p) => <li key={p}>{p}</li>)}
        </ul>
      </div>
    </>
  )
}
