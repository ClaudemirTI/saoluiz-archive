import { Navigate, useParams } from 'react-router-dom'
import { AREAS } from '../areas'

export default function Area() {
  const { id } = useParams()
  const area = AREAS.find((a) => a.id === id)
  if (!area) return <Navigate to="/" replace />

  return (
    <>
      <header className="cabecalho">
        <span>{area.grupo}</span>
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
