import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { filhosDe } from '../areas'
import PainelTI from './PainelTI'

// Tela da TI (equipe): calendário, Estoque TI e indicadores. Os chamados têm tela própria.
export default function TI() {
  const { nivel } = useAuth()
  const apps = filhosDe('ti').filter((a) => nivel(a.id) !== 'sem_acesso')
  return (
    <>
      <header className="cabecalho">
        <span>Equipe de TI</span>
        <h1>Tecnologia da <em>Informação</em></h1>
      </header>
      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        {apps.map((a) => (
          <Link key={a.id} to={`/area/${a.id}?de=ti`} className="cartao cartao-link">
            <span className="icone"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.icone} /></svg></span>
            <div><h3>{a.nome}</h3><p>{a.resumo}</p></div>
            <span className="estado">Abrir →</span>
          </Link>
        ))}
      </div>
      <PainelTI />
    </>
  )
}
