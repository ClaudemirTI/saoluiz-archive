import { Link, Navigate, useParams } from 'react-router-dom'
import { AREAS, filhosDe } from '../areas'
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

  const pai = area.pai ? AREAS.find((a) => a.id === area.pai) : undefined
  const filhos = filhosDe(area.id).filter((f) => nivel(f.id) !== 'sem_acesso')

  return (
    <>
      <header className="cabecalho">
        <span>{pai ? `${pai.nome} › ` : `${area.grupo} · `}seu acesso: {NOME_NIVEL[nivel(area.id)]}</span>
        <h1>{area.nome}</h1>
      </header>
      {filhos.length > 0 && (
        <section className="grupo-areas" aria-label={`Aplicações do ${area.nome}`}>
          <h2 className="grupo-titulo">Aplicações do {area.nome}</h2>
          <div className="grade">
            {filhos.map((f) => (
              <Link key={f.id} to={`/area/${f.id}`} className="cartao cartao-link">
                <span className="icone">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={f.icone} /></svg>
                </span>
                <div>
                  <h3>{f.nome}</h3>
                  <p>{f.resumo}</p>
                </div>
                <span className={`estado${f.pronta ? '' : ' apagado'}`}>{f.pronta ? 'Abrir →' : 'Em construção'}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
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
