import { useAuth } from '../auth'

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

      <section className="grade" aria-label="Aplicações">
        <div className="cartao">
          <span className="icone">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16z" /><path d="M4 20c3-6 7-9 11-11" /></svg>
          </span>
          <div>
            <h3>Hortifruti</h3>
            <p>Estoque, perda e compra do dia</p>
          </div>
          <span className="estado">Em construção</span>
        </div>
        <div className="cartao">
          <span className="icone">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14" /></svg>
          </span>
          <div>
            <h3>Recebimento</h3>
            <p>Conferência de NF no coletor</p>
          </div>
          <span className="estado">Em construção</span>
        </div>
        <div className="cartao">
          <span className="icone" style={{ color: 'var(--apagado)' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          </span>
          <div>
            <h3>Escala</h3>
            <p>Folgas e postos por filial</p>
          </div>
          <span className="estado apagado">Em breve</span>
        </div>
      </section>
    </>
  )
}
