import { useAuth } from '../auth'
import { TEMAS } from '../tema'

export default function Temas() {
  const { usuario, trocarTema } = useAuth()
  const atual = usuario?.tema ?? 'escuro'

  return (
    <>
      <header className="cabecalho">
        <span>Vale para você, em qualquer aparelho</span>
        <h2>Temas</h2>
      </header>
      <div className="temas" role="radiogroup" aria-label="Tema do portal">
        {TEMAS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={atual === t.id}
            className={`tema-opcao${atual === t.id ? ' ativo' : ''}`}
            onClick={() => trocarTema(t.id)}
          >
            <span className="tema-amostra" style={{ background: t.cores[0] }} aria-hidden="true">
              <span style={{ flex: '0 0 28%', background: t.cores[1] }} />
              <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ height: 14, width: '60%', background: t.cores[2], borderRadius: 3 }} />
                <span style={{ flex: 1, background: t.cores[1], borderRadius: 4 }} />
              </span>
            </span>
            <strong>{t.nome}</strong>
            <small>{t.descricao}</small>
          </button>
        ))}
      </div>
    </>
  )
}
