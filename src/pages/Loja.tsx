import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { AREAS, filhosDe } from '../areas'
import { NOME_NIVEL } from '../supabase'

// Atalhos que o gerente de loja usa no dia a dia (fora do Hortifruti)
const ATALHOS = [
  { id: 'recebimento', texto: 'Notas recebidas e divergências' },
  { id: 'escalas', texto: 'Escala da equipe' },
  { id: 'ti', texto: 'Abrir chamado para a TI' },
]

function Icone({ d }: { d: string }) {
  return (
    <span className="icone">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </span>
  )
}

export default function Loja() {
  const { nivel } = useAuth()
  const filhos = filhosDe('loja').filter((a) => nivel(a.id) !== 'sem_acesso')
  const hort = filhos.filter((a) => ['estoque_hort', 'entrada_nf'].includes(a.id))
  const outros = filhos.filter((a) => !['estoque_hort', 'entrada_nf'].includes(a.id))
  const atalhos = ATALHOS.filter((a) => nivel(a.id) !== 'sem_acesso')

  return (
    <>
      <header className="cabecalho">
        <span>Operação · seu acesso: {NOME_NIVEL[nivel('loja')]}</span>
        <h1>Loja</h1>
      </header>

      {outros.length > 0 && (
        <section className="grupo-areas" aria-label="Aplicações da loja">
          <h2 className="grupo-titulo">Correspondência e rotinas</h2>
          <div className="grade">
            {outros.map((a) => (
              <Link key={a.id} to={`/area/${a.id}?de=loja`} className="cartao cartao-link">
                <Icone d={a.icone} />
                <div>
                  <h3>{a.nome}</h3>
                  <p>{a.resumo}</p>
                </div>
                <span className="estado">{a.pronta ? 'Abrir →' : 'Em construção'}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {hort.length > 0 && (
        <section className="grupo-areas" aria-label="Hortifruti da loja">
          <h2 className="grupo-titulo">Hortifruti (HORT)</h2>
          <div className="grade">
            {hort.map((a) => (
              <Link key={a.id} to={`/area/${a.id}?de=loja`} className="cartao cartao-link">
                <Icone d={a.icone} />
                <div>
                  <h3>{a.nome}</h3>
                  <p>{a.resumo}</p>
                </div>
                <span className="estado">{a.pronta ? 'Abrir →' : 'Em construção'}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {atalhos.length > 0 && (
        <section className="grupo-areas" aria-label="Atalhos">
          <h2 className="grupo-titulo">Atalhos</h2>
          <div className="grade">
            {atalhos.map((a) => {
              const area = AREAS.find((x) => x.id === a.id)!
              return (
                <Link key={a.id} to={`/area/${a.id}`} className="cartao cartao-link">
                  <Icone d={area.icone} />
                  <div>
                    <h3>{area.nome}</h3>
                    <p>{a.texto}</p>
                  </div>
                  <span className="estado">{area.pronta ? 'Abrir →' : 'Em construção'}</span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      <div className="cartao" style={{ maxWidth: 720 }}>
        <h3>Em construção para a loja</h3>
        <ul className="lista-prevista">
          <li>Checklist de abertura e fechamento</li>
          <li>Ocorrências da loja (quebras, manutenção, segurança)</li>
          <li>Resumo do dia da loja</li>
        </ul>
      </div>
    </>
  )
}
