import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { AREAS, filhosDe } from '../areas'
import { useAuth } from '../auth'
import { NOME_NIVEL } from '../supabase'
import Loja from './Loja'
import Escalas from './Escalas'
import Chamados from './Chamados'
import Frota from './Frota'
import EstoqueHort from './EstoqueHort'
import EntradaNF from './EntradaNF'
import Patrimonio from './Patrimonio'
import Diretoria from './Diretoria'
import TI from './TI'
import Correspondencia from './Correspondencia'
import RH from './RH'
import Email from './Email'
import Ponto from './Ponto'

export default function Area() {
  const { id } = useParams()
  const { nivel } = useAuth()
  const [busca] = useSearchParams()
  const area = AREAS.find((a) => a.id === id)
  if (!area || nivel(area.id) === 'sem_acesso') return <Navigate to="/" replace />
  if (area.id === 'loja') return <Loja />
  if (area.id === 'correspondencia') return <Correspondencia />
  if (area.id === 'rh') return <RH />
  if (area.id === 'email') return <Email />
  if (area.id === 'ponto') return <Ponto />
  if (area.id === 'escalas') return <Escalas />
  if (area.id === 'chamados') return <Chamados />
  if (area.id === 'ti') {
    // links antigos de chamado (?chamado=, ?novo=, ?eq=) vão para a tela de Chamados; quem não é da TI vai direto para Chamados
    if (busca.get('chamado') || busca.get('novo') || busca.get('eq') || nivel('ti') !== 'gerenciar') return <Navigate to={`/area/chamados?${busca.toString()}`} replace />
    return <TI />
  }
  if (area.id === 'abastecimento') return <Frota />
  if (area.id === 'estoque_hort') return <EstoqueHort />
  if (area.id === 'entrada_nf') return <EntradaNF />
  if (area.id === 'patrimonio') return <Patrimonio />
  if (area.id === 'diretoria') return <Diretoria />

  // Por qual área a pessoa chegou (Financeiro ou Diretoria); senão, a primeira que ela vê
  const de = busca.get('de')
  const paiId = area.pais?.find((p) => p === de && nivel(p) !== 'sem_acesso') ?? area.pais?.find((p) => nivel(p) !== 'sem_acesso')
  const pai = paiId ? AREAS.find((a) => a.id === paiId) : undefined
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
              <Link key={f.id} to={`/area/${f.id}?de=${area.id}`} className="cartao cartao-link">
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
