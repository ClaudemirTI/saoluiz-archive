import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { MANUAL, type Topico } from '../manual'
import Janela from './Janela'

// ❓ Ajuda: manual interativo. Mostra só os tópicos dos módulos que a pessoa usa,
// abre no tópico da tela atual, tem busca, passo a passo com ✔ (gravado no navegador),
// "Abrir esta tela" e "Mostrar no menu" (destaca o item no menu).

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const ORDEM_GRUPO: Topico['grupo'][] = ['Começando', 'TI', 'Operação', 'Administrativo', 'Configurações']

function topicoDaTela(caminho: string): string {
  const m = caminho.match(/^\/area\/([a-z_]+)/)
  if (m) return ({ chamados: 'chamados', patrimonio: 'patrimonio', ti: 'painel_ti', loja: 'loja', estoque_hort: 'hort', entrada_nf: 'entrada_nf', correspondencia: 'correspondencia', abastecimento: 'frota', rh: 'rh', ponto: 'ponto', email: 'email', escalas: 'escalas', diretoria: 'diretoria' } as Record<string, string>)[m[1]] ?? 'inicio'
  if (caminho.startsWith('/config/usuarios')) return 'usuarios'
  if (caminho.startsWith('/config/temas')) return 'temas'
  if (caminho.startsWith('/config')) return 'admin'
  return 'inicio'
}

export function BotaoAjuda() {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button className="sair botao-ajuda" type="button" onClick={() => setAberto(true)} title="Manual do portal" aria-label="Ajuda: manual do portal">❓ Ajuda</button>
      {aberto && <Manual fechar={() => setAberto(false)} />}
    </>
  )
}

function Manual({ fechar }: { fechar: () => void }) {
  const { usuario, nivel } = useAuth()
  const local = useLocation()
  const nav = useNavigate()
  const master = usuario?.papel === 'master'
  const meus = useMemo(() => MANUAL.filter((t) => (t.soMaster ? master : !t.area || master || nivel(t.area) !== 'sem_acesso')), [master, nivel])
  const [sel, setSel] = useState(() => { const id = topicoDaTela(local.pathname); return meus.some((t) => t.id === id) ? id : 'inicio' })
  const [busca, setBusca] = useState('')
  const chaveFeitos = `manual:feitos:${usuario?.id ?? ''}`
  const [feitos, setFeitos] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(chaveFeitos) ?? '{}') } catch { return {} } })
  const [faqAberta, setFaqAberta] = useState<number | null>(null)

  const q = norm(busca.trim())
  const achados = q ? meus.filter((t) => norm([t.titulo, t.resumo, ...t.passos.flatMap((p) => [p.titulo, p.texto]), ...(t.dicas ?? []), ...(t.faq ?? []).flatMap((f) => [f.p, f.r])].join(' ')).includes(q)) : meus
  const atual = meus.find((t) => t.id === sel) ?? meus[0]
  const marcar = (k: string) => {
    const n = { ...feitos, [k]: !feitos[k] }
    setFeitos(n); try { localStorage.setItem(chaveFeitos, JSON.stringify(n)) } catch { /* sem armazenamento */ }
  }
  const progresso = (t: Topico) => t.passos.filter((_, i) => feitos[`${t.id}:${i}`]).length
  const mostrarNoMenu = (rota: string) => {
    fechar()
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`.menu a[href="${rota}"], aside a[href="${rota}"]`)
      if (!el) return
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.add('destaque-ajuda')
      setTimeout(() => el.classList.remove('destaque-ajuda'), 3500)
    }, 150)
  }
  const destacar = (texto: string) => {
    if (!q) return texto
    const i = norm(texto).indexOf(q)
    if (i < 0) return texto
    return <>{texto.slice(0, i)}<mark>{texto.slice(i, i + q.length)}</mark>{texto.slice(i + q.length)}</>
  }

  return (
    <Janela fechar={fechar} rotulo="Manual do portal" largura={1100}>
      <section className="cartao manual">
        <header className="manual-topo">
          <h2 style={{ margin: 0 }}>❓ Manual do portal</h2>
          <input type="search" placeholder="Buscar no manual: ex. periférico, toner, senha, desfazer…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar no manual" />
        </header>
        <div className="manual-corpo">
          <nav className="manual-indice" aria-label="Tópicos">
            {achados.length === 0 && <p className="kpi-nota">Nada encontrado para "{busca}".</p>}
            {ORDEM_GRUPO.map((g) => {
              const itens = achados.filter((t) => t.grupo === g)
              if (!itens.length) return null
              return (
                <div key={g}>
                  <span className="manual-grupo">{g}</span>
                  {itens.map((t) => {
                    const p = progresso(t)
                    return (
                      <button key={t.id} type="button" className={`manual-item${atual?.id === t.id ? ' ativo' : ''}`} onClick={() => { setSel(t.id); setFaqAberta(null) }} aria-current={atual?.id === t.id}>
                        <span aria-hidden="true">{t.icone}</span><span style={{ flex: 1 }}>{t.titulo}</span>
                        {p > 0 && <span className="manual-prog" title={`${p} de ${t.passos.length} passos marcados`}>{p === t.passos.length ? '✔' : `${p}/${t.passos.length}`}</span>}
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </nav>
          {atual && (
            <article className="manual-conteudo" aria-live="polite">
              <h3 style={{ margin: 0 }}><span aria-hidden="true">{atual.icone}</span> {atual.titulo}</h3>
              <p style={{ margin: 0 }}>{destacar(atual.resumo)}</p>
              {(atual.rota) && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="botao" onClick={() => { fechar(); nav(atual.rota!) }}>Abrir esta tela →</button>
                  {atual.rota.startsWith('/area/') && <button type="button" className="botao-sec" onClick={() => mostrarNoMenu(atual.rota!)}>👉 Mostrar no menu</button>}
                </div>
              )}
              <h4 className="manual-sub">Passo a passo <span className="kpi-nota">· marque o que você já fez</span></h4>
              <ol className="manual-passos">
                {atual.passos.map((p, i) => {
                  const k = `${atual.id}:${i}`
                  return (
                    <li key={k} className={feitos[k] ? 'feito' : ''}>
                      <label>
                        <input type="checkbox" checked={!!feitos[k]} onChange={() => marcar(k)} />
                        <span className="manual-num" aria-hidden="true">{i + 1}</span>
                        <span><strong>{destacar(p.titulo)}</strong><br />{destacar(p.texto)}</span>
                      </label>
                    </li>
                  )
                })}
              </ol>
              {atual.dicas && atual.dicas.length > 0 && (
                <div className="manual-dicas">
                  <strong>💡 Dicas</strong>
                  <ul>{atual.dicas.map((d) => <li key={d}>{destacar(d)}</li>)}</ul>
                </div>
              )}
              {atual.faq && atual.faq.length > 0 && (
                <div style={{ display: 'grid', gap: 6 }}>
                  <h4 className="manual-sub">Perguntas frequentes</h4>
                  {atual.faq.map((f, i) => (
                    <div key={f.p} className="manual-faq">
                      <button type="button" aria-expanded={faqAberta === i} onClick={() => setFaqAberta(faqAberta === i ? null : i)}>{faqAberta === i ? '▾' : '▸'} {destacar(f.p)}</button>
                      {faqAberta === i && <p>{destacar(f.r)}</p>}
                    </div>
                  ))}
                </div>
              )}
              <p className="kpi-nota" style={{ margin: 0 }}>Não achou o que precisava? Abra um chamado para a TI explicando a dúvida.</p>
            </article>
          )}
        </div>
      </section>
    </Janela>
  )
}
