import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { AREAS } from '../areas'
import { NOME_NIVEL } from '../supabase'

// Atalhos que o gerente de loja usa no dia a dia
const ATALHOS = [
  { id: 'hortifruti', texto: 'Estoque, perda e fechamento do HORT da loja' },
  { id: 'recebimento', texto: 'Notas recebidas e divergências' },
  { id: 'escalas', texto: 'Escala da equipe' },
  { id: 'ti', texto: 'Abrir chamado para a TI' },
]

export default function Loja() {
  const { nivel } = useAuth()
  const atalhos = ATALHOS.filter((a) => nivel(a.id) !== 'sem_acesso')

  return (
    <>
      <header className="cabecalho">
        <span>Operação · seu acesso: {NOME_NIVEL[nivel('loja')]}</span>
        <h1>Loja</h1>
      </header>

      <section className="grupo-areas" aria-label="Atalhos">
        <h2 className="grupo-titulo">Atalhos</h2>
        <div className="grade">
          {atalhos.map((a) => {
            const area = AREAS.find((x) => x.id === a.id)!
            return (
              <Link key={a.id} to={`/area/${a.id}`} className="cartao cartao-link">
                <span className="icone">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={area.icone} /></svg>
                </span>
                <div>
                  <h3>{area.nome}</h3>
                  <p>{a.texto}</p>
                </div>
                <span className="estado">{NOME_NIVEL[nivel(a.id)]} →</span>
              </Link>
            )
          })}
        </div>
      </section>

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
