import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { AREAS, GRUPOS } from '../areas'

const MapaLojas = lazy(() => import('../components/MapaLojas'))
const PrevisaoTempo = lazy(() => import('../components/PrevisaoTempo'))

function saudacao() {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const hoje = () =>
  new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

export default function Inicio() {
  const { usuario, nivel } = useAuth()
  const visiveis = AREAS.filter((a) => nivel(a.id) !== 'sem_acesso')
  const primeiro = usuario?.nome_completo.split(' ')[0] ?? ''
  const data = hoje()

  return (
    <>
      <div className="inicio-topo">
        <header className="cabecalho">
          <span>{data.charAt(0).toUpperCase() + data.slice(1)}</span>
          <h1>
            {saudacao()}, <em>{primeiro}</em>
          </h1>
        </header>
        <Suspense fallback={null}><PrevisaoTempo /></Suspense>
      </div>

      {visiveis.length === 0 && (
        <div className="cartao" style={{ maxWidth: 560 }}>
          <h3>Nenhuma aplicação liberada ainda</h3>
          <p>Fale com o administrador para liberar o seu acesso.</p>
        </div>
      )}
      {GRUPOS.filter((g) => visiveis.some((a) => a.grupo === g)).map((g) => (
        <section key={g} className="grupo-areas" aria-label={g}>
          <h2 className="grupo-titulo">{g}</h2>
          <div className="grade">
            {visiveis.filter((a) => a.grupo === g && !a.pais?.some((pid) => visiveis.some((p) => p.id === pid))).map((a) => (
              <Link key={a.id} to={`/area/${a.id}`} className="cartao cartao-link">
                <span className="icone">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.icone} /></svg>
                </span>
                <div>
                  <h3>{a.nome}</h3>
                  <p>{a.resumo}</p>
                  {visiveis.some((f) => f.pais?.includes(a.id)) && (
                    <p style={{ marginTop: 6 }}>Inclui: {visiveis.filter((f) => f.pais?.includes(a.id)).map((f) => f.nome).join(', ')}</p>
                  )}
                </div>
                <span className={`estado${a.pronta ? '' : ' apagado'}`}>{a.pronta ? 'Abrir →' : 'Em construção'}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      <section className="grupo-areas" aria-label="Nossas lojas">
        <h2 className="grupo-titulo">🗺️ Nossas lojas</h2>
        <Suspense fallback={<div className="cartao"><span className="kpi-nota">Carregando mapa…</span></div>}>
          <MapaLojas />
        </Suspense>
      </section>
    </>
  )
}
