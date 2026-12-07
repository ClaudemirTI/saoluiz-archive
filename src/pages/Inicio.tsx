import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { AREAS, GRUPOS } from '../areas'

function saudacao() {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const hoje = () =>
  new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

export default function Inicio() {
  const { usuario } = useAuth()
  const primeiro = usuario?.nome_completo.split(' ')[0] ?? ''
  const data = hoje()

  return (
    <>
      <header className="cabecalho">
        <span>{data.charAt(0).toUpperCase() + data.slice(1)}</span>
        <h1>
          {saudacao()}, <em>{primeiro}</em>
        </h1>
      </header>

      {GRUPOS.map((g) => (
        <section key={g} className="grupo-areas" aria-label={g}>
          <h2 className="grupo-titulo">{g}</h2>
          <div className="grade">
            {AREAS.filter((a) => a.grupo === g).map((a) => (
              <Link key={a.id} to={`/area/${a.id}`} className="cartao cartao-link">
                <span className="icone">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.icone} /></svg>
                </span>
                <div>
                  <h3>{a.nome}</h3>
                  <p>{a.resumo}</p>
                </div>
                <span className={`estado${a.pronta ? '' : ' apagado'}`}>{a.pronta ? 'Abrir →' : 'Em construção'}</span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
