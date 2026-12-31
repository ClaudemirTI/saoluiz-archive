import { useRef, useState, type DragEvent } from 'react'

// Quadro (kanban) dos chamados em aberto: uma coluna por situação.
// A equipe de TI arrasta o cartão entre Aberto / Em andamento / Aguardando você; o encerramento continua no chamado.
export interface CartaoChamado {
  id: number; titulo: string; categoria: string; prioridade: string; status: string; aprovacao: string | null
  filial_id: number | null; responsavel_id: string | null; criado_em: string; atualizado_em: string; equipamento?: string
}
interface Props {
  lista: CartaoChamado[]
  filiais: { id: number; codigo: string; nome: string }[]
  categorias: Record<string, string>
  prioridades: Record<string, string>
  nome: (id: string | null) => string
  podeMover: boolean
  abrir: (id: number) => void
  mover: (id: number, status: string) => Promise<boolean>
}

const COLUNAS: { id: string; titulo: string; icone: string; dica: string; arrastavel: boolean }[] = [
  { id: 'aberto', titulo: 'Aberto', icone: '📥', dica: 'Ninguém começou ainda', arrastavel: true },
  { id: 'em_andamento', titulo: 'Em andamento', icone: '🔧', dica: 'A TI está resolvendo', arrastavel: true },
  { id: 'aguardando', titulo: 'Aguardando você', icone: '💬', dica: 'Esperando resposta de quem abriu', arrastavel: true },
  { id: 'aprovar', titulo: 'Aguardando aprovação', icone: '⏳', dica: 'Resolvido, falta o master aprovar', arrastavel: false },
]
const ORDEM_PRIO: Record<string, number> = { urgente: 0, alta: 1, media: 2, baixa: 3 }
const colunaDe = (c: CartaoChamado) => (c.aprovacao === 'pendente' ? 'aprovar' : c.status)

function ha(d: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000))
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h`
  return `${Math.round(h / 24)} d`
}

export default function QuadroChamados({ lista, filiais, categorias, prioridades, nome, podeMover, abrir, mover }: Props) {
  const [arrastando, setArrastando] = useState<number | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [movendo, setMovendo] = useState<number | null>(null)
  const [erro, setErro] = useState('')
  const caixa = useRef<HTMLDivElement>(null)

  const porColuna = Object.fromEntries(COLUNAS.map((col) => [col.id, lista.filter((c) => colunaDe(c) === col.id)
    .sort((a, b) => (ORDEM_PRIO[a.prioridade] ?? 9) - (ORDEM_PRIO[b.prioridade] ?? 9) || a.criado_em.localeCompare(b.criado_em))]))

  async function soltar(e: DragEvent, col: string) {
    e.preventDefault(); setSobre(null)
    const id = Number(e.dataTransfer.getData('text/plain')) || arrastando
    setArrastando(null)
    const c = lista.find((x) => x.id === id)
    if (!c || colunaDe(c) === col) return
    if (c.aprovacao === 'pendente') { setErro('Esse chamado já foi resolvido e espera aprovação: abra o chamado para aprovar ou reprovar.'); return }
    setErro(''); setMovendo(c.id)
    const ok = await mover(c.id, col)
    setMovendo(null)
    if (!ok) setErro('Não foi possível mudar a situação do chamado.')
  }

  function telaCheia() {
    const el = caixa.current
    if (!el) return
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else el.requestFullscreen?.().catch(() => {})
  }

  return (
    <div ref={caixa} className="quadro-caixa">
      <div className="quadro-topo">
        <span className="kpi-nota">
          {lista.length} chamado(s) em aberto{podeMover ? ' · arraste o cartão para mudar a situação · clique para abrir' : ' · clique para abrir'}
        </span>
        <button type="button" className="botao-sec" onClick={telaCheia} title="Mostrar o quadro na tela toda (bom para a TV da TI)">⛶ Tela cheia</button>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div className="quadro" role="list" aria-label="Chamados em aberto por situação">
        {COLUNAS.map((col) => (
          <section key={col.id} role="listitem" aria-label={col.titulo}
            className={`quadro-col col-${col.id}${sobre === col.id ? ' sobre' : ''}`}
            onDragOver={(e) => { if (podeMover && col.arrastavel && arrastando != null) { e.preventDefault(); setSobre(col.id) } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null) }}
            onDrop={(e) => soltar(e, col.id)}>
            <header className="quadro-col-cab">
              <strong>{col.icone} {col.titulo}</strong>
              <span className="quadro-qtd">{porColuna[col.id].length}</span>
            </header>
            <span className="kpi-nota quadro-dica">{col.dica}</span>
            <div className="quadro-cartoes">
              {porColuna[col.id].length === 0 && <span className="quadro-vazio">Nada aqui 🎉</span>}
              {porColuna[col.id].map((c) => {
                const f = filiais.find((x) => x.id === c.filial_id)
                const parado = (Date.now() - new Date(c.atualizado_em).getTime()) / 3600000 > 48
                return (
                  <button key={c.id} type="button" className={`quadro-cartao prio-borda-${c.prioridade}${arrastando === c.id ? ' arrastando' : ''}${movendo === c.id ? ' movendo' : ''}`}
                    draggable={podeMover && col.arrastavel}
                    onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(c.id)); e.dataTransfer.effectAllowed = 'move'; setArrastando(c.id) }}
                    onDragEnd={() => { setArrastando(null); setSobre(null) }}
                    onClick={() => abrir(c.id)}>
                    <span className="quadro-linha1">
                      <strong>#{c.id}</strong>
                      <span className={`etiqueta prio-${c.prioridade}`}>{prioridades[c.prioridade] ?? c.prioridade}</span>
                    </span>
                    <span className="quadro-titulo">{c.titulo}</span>
                    {c.equipamento && <span className="kpi-nota">🏷️ {c.equipamento}</span>}
                    <span className="kpi-nota">{categorias[c.categoria] ?? c.categoria}{f ? ` · ${f.codigo} ${f.nome}` : ''}</span>
                    <span className="quadro-rodape">
                      <span>👤 {c.responsavel_id ? nome(c.responsavel_id) : <em>sem responsável</em>}</span>
                      <span className={parado ? 'quadro-parado' : ''} title={`Atualizado em ${new Date(c.atualizado_em).toLocaleString('pt-BR')}`}>{parado ? '⚠️ ' : '🕒 '}{ha(c.atualizado_em)}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
