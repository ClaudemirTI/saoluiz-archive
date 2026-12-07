import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { FiguraProduto } from './figuras'
import { UNIDADE, qtd, hojeISO, dataBR, nomeProduto, casa, numero } from './comum'
import type { Filial, Produto, Estoque } from './comum'

interface Pedido {
  id: number; filial_id: number; data: string; produto_id: number; quantidade: number
  pedido_nome: string; pedido_em: string; status: string; transferir_de: number | null
  resposta: string | null; respondido_nome: string | null; respondido_em: string | null
}
interface Envio { id: number; filial_id: number; data: string; enviado_nome: string; enviado_em: string; itens_pedido: number; itens_estoque: number; itens_perda: number }
interface Alerta { pedido_id: number; filial_id: number; quantidade: number; tambem_pediu: boolean; ja_enviou: boolean }

const hora = (ts: string) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const NOME_STATUS: Record<string, string> = { pendente: 'Aguardando comprador', comprar: 'Comprar', transferir: 'Transferir', recusado: 'Recusado' }
const CLASSE_STATUS: Record<string, string> = { pendente: 'pendente', comprar: 'ativo', transferir: 'ativo', recusado: 'inativa' }

function Status({ p, filiais }: { p: Pedido; filiais: Record<number, Filial> }) {
  const origem = p.transferir_de ? filiais[p.transferir_de] : null
  return (
    <span style={{ display: 'grid', gap: 2 }}>
      <span className={`etiqueta ${CLASSE_STATUS[p.status]}`}>{NOME_STATUS[p.status]}{origem ? ` de ${origem.codigo} · ${origem.nome}` : ''}</span>
      {p.respondido_nome && <span className="kpi-nota">{p.respondido_nome.split(' ')[0]} · {p.respondido_em ? hora(p.respondido_em) : ''}</span>}
      {p.resposta && <span className="kpi-nota">“{p.resposta}”</span>}
    </span>
  )
}

// ============ Líder: Envio do dia ============
export function EnvioDia({ filial, produtos, estoque, podeLancar, irPara, recarregar }: {
  filial: Filial; produtos: Produto[]; estoque: Record<number, Estoque>; podeLancar: boolean; irPara: (aba: 'estoque' | 'perdas') => void; recarregar: () => void
}) {
  const hoje = hojeISO()
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [envios, setEnvios] = useState<Envio[]>([])
  const [contados, setContados] = useState(0)
  const [perdas, setPerdas] = useState(0)
  const [valores, setValores] = useState<Record<number, string>>({})
  const [filtro, setFiltro] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [filiais, setFiliais] = useState<Record<number, Filial>>({})
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const ativos = produtos.filter((p) => p.ativo)
  const visiveis = ativos.filter((p) => casa(p, filtro))

  async function carregar() {
    const [pe, en, c, pd, f] = await Promise.all([
      supabase.from('hort_pedidos').select('*').eq('filial_id', filial.id).eq('data', hoje),
      supabase.from('hort_envios').select('*').eq('filial_id', filial.id).eq('data', hoje).order('enviado_em', { ascending: false }),
      supabase.from('hort_contagens').select('id', { count: 'exact', head: true }).eq('filial_id', filial.id).eq('data', hoje),
      supabase.from('hort_perdas').select('id', { count: 'exact', head: true }).eq('filial_id', filial.id).eq('data', hoje),
      supabase.from('filiais').select('id, codigo, nome, cidade'),
    ])
    const lista = (pe.data as Pedido[]) ?? []
    setPedidos(lista)
    setValores(Object.fromEntries(lista.map((p) => [p.produto_id, String(Number(p.quantidade)).replace('.', ',')])))
    setEnvios((en.data as Envio[]) ?? [])
    setContados(c.count ?? 0)
    setPerdas(pd.count ?? 0)
    setFiliais(Object.fromEntries(((f.data as Filial[]) ?? []).map((x) => [x.id, x])))
  }
  useEffect(() => { carregar(); setMsg(null) }, [filial.id])

  const respondido = (produtoId: number) => pedidos.find((p) => p.produto_id === produtoId && p.status !== 'pendente')
  const preenchidos = Object.entries(valores).filter(([, v]) => v.trim() !== '')

  async function enviar() {
    setMsg(null)
    const itens: { produto_id: number; quantidade: number }[] = []
    for (const [id, t] of preenchidos) {
      const v = numero(t)
      if (Number.isNaN(v) || v < 0) { setMsg({ tipo: 'erro', texto: `Quantidade inválida em ${nomeProduto(porId[Number(id)])}.` }); return }
      if (v > 0) itens.push({ produto_id: Number(id), quantidade: v })
    }
    const resumo = `${itens.length} pedido(s), ${perdas} perda(s) e ${contados} produto(s) contado(s)`
    if (!window.confirm(`Enviar o dia ao comprador?\n\n${resumo}`)) return
    setEnviando(true)
    const { error } = await supabase.rpc('hort_enviar_dia', { p_filial: filial.id, p_pedidos: itens })
    setEnviando(false)
    if (error) { setMsg({ tipo: 'erro', texto: 'Não foi possível enviar. Tente de novo.' }); return }
    setMsg({ tipo: 'ok', texto: `Enviado ao comprador: ${resumo}.` })
    carregar()
    recarregar()
  }

  const ultimo = envios[0]
  return (
    <>
      <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <div className="cartao">
          <span className="kpi-rotulo">1. Estoque de hoje</span>
          <span className="kpi-valor" style={{ fontSize: 26 }}>{contados} <span className="kpi-nota">produtos contados</span></span>
          {podeLancar && <button type="button" className="botao-sec" onClick={() => irPara('estoque')}>Contar estoque</button>}
        </div>
        <div className="cartao">
          <span className="kpi-rotulo">2. Perdas de hoje</span>
          <span className="kpi-valor" style={{ fontSize: 26 }}>{perdas} <span className="kpi-nota">lançadas</span></span>
          {podeLancar && <button type="button" className="botao-sec" onClick={() => irPara('perdas')}>Adicionar perda</button>}
        </div>
        <div className="cartao">
          <span className="kpi-rotulo">3. Pedido (sugestão)</span>
          <span className="kpi-valor" style={{ fontSize: 26 }}>{preenchidos.length} <span className="kpi-nota">produtos</span></span>
          <span className="kpi-nota">{ultimo ? `Último envio: ${hora(ultimo.enviado_em)} por ${ultimo.enviado_nome.split(' ')[0]}` : 'Ainda não enviado hoje'}</span>
        </div>
      </section>

      <div className="cartao form">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div><h3>Pedido do dia · {dataBR(hoje)}</h3><p>Coloque o que você acha que precisa. O comprador decide se compra ou transfere de outra filial.</p></div>
          <div className="campo"><label htmlFor="pe-busca">Buscar</label>
            <input id="pe-busca" placeholder="Nome ou código…" value={filtro} onChange={(e) => setFiltro(e.target.value)} /></div>
        </div>
        <section aria-label="Produtos para pedir" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10, maxHeight: 640, overflowY: 'auto', paddingRight: 4 }}>
          {visiveis.map((p) => {
            const resp = respondido(p.id)
            const v = (valores[p.id] ?? '').trim()
            const e = estoque[p.id]
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, background: 'var(--cartao)', border: `1px solid ${v ? 'var(--acento)' : 'var(--borda)'}` }}>
                <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={64} />
                <div style={{ display: 'grid', gap: 6, minWidth: 0, flex: 1 }}>
                  <label htmlFor={`pe-${p.id}`} style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.2 }}>{nomeProduto(p)}</label>
                  <span className="kpi-nota">cód. {p.codigo_interno ?? '—'} · tem: {e ? qtd(Number(e.quantidade), p.unidade) : '—'}</span>
                  {resp ? <Status p={resp} filiais={filiais} /> : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input id={`pe-${p.id}`} inputMode="decimal" disabled={!podeLancar} value={valores[p.id] ?? ''} placeholder="—"
                        onChange={(ev) => setValores({ ...valores, [p.id]: ev.target.value })}
                        style={{ width: 110, height: 40, padding: '0 10px', borderRadius: 6, border: '1px solid var(--borda-2)', background: 'var(--cartao-2)', color: 'var(--texto)', font: 'inherit', fontSize: 16 }} />
                      <span className="kpi-nota">{UNIDADE[p.unidade]}</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
          {visiveis.length === 0 && <p className="kpi-nota">Nenhum produto encontrado.</p>}
        </section>
        {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
        {podeLancar
          ? <div><button type="button" className="botao" disabled={enviando} onClick={enviar}>{enviando ? 'Enviando…' : ultimo ? 'Enviar de novo ao comprador' : 'Enviar ao comprador'}</button></div>
          : <p className="kpi-nota">Seu acesso é só de visualização.</p>}
      </div>

      {pedidos.length > 0 && (
        <>
          <h2 className="grupo-titulo">Pedidos de hoje e respostas</h2>
          <div className="tabela-box">
            <table>
              <thead><tr><th>Produto</th><th>Pedido</th><th>Por</th><th>Situação</th></tr></thead>
              <tbody>
                {pedidos.map((p) => {
                  const pr = porId[p.produto_id]
                  return (
                    <tr key={p.id}>
                      <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{pr && <FiguraProduto nome={pr.nome} foto={pr.foto_url} tamanho={32} />}<strong>{nomeProduto(pr)}</strong></div></td>
                      <td>{qtd(Number(p.quantidade), pr?.unidade ?? 'kg')}</td>
                      <td>{p.pedido_nome.split(' ')[0]} · {hora(p.pedido_em)}</td>
                      <td style={{ whiteSpace: 'normal' }}><Status p={p} filiais={filiais} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}

// ============ Comprador / gestor: pedidos de todas as filiais ============
export function PedidosFiliais() {
  const { nivel } = useAuth()
  const gerenciar = nivel('estoque_hort') === 'gerenciar'
  const [data, setData] = useState(hojeISO())
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [envios, setEnvios] = useState<Envio[]>([])
  const [alertas, setAlertas] = useState<Alerta[]>([])
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [produtos, setProdutos] = useState<Record<number, Produto>>({})
  const [perdasDia, setPerdasDia] = useState<Record<number, number>>({})
  const [so, setSo] = useState<'todos' | 'pendente'>('todos')
  const [origem, setOrigem] = useState<Record<number, string>>({})
  const [erro, setErro] = useState('')

  async function carregar() {
    const [pe, en, al, f, pr, pd, minhas] = await Promise.all([
      supabase.from('hort_pedidos').select('*').eq('data', data).order('pedido_em'),
      supabase.from('hort_envios').select('*').eq('data', data).order('enviado_em', { ascending: false }),
      supabase.rpc('hort_alertas_transferencia', { p_data: data }),
      supabase.from('filiais').select('id, codigo, nome, cidade').eq('ativa', true).eq('participa_hort', true).order('codigo'),
      supabase.from('hort_produtos').select('*'),
      supabase.from('hort_perdas').select('filial_id, quantidade, custo_unit').eq('data', data),
      supabase.rpc('minhas_filiais'),
    ])
    setPedidos((pe.data as Pedido[]) ?? [])
    setEnvios((en.data as Envio[]) ?? [])
    setAlertas(((al.data as Alerta[]) ?? []).sort((a, b) => Number(b.quantidade) - Number(a.quantidade)))
    const permitidas = new Set(((minhas.data as number[] | null) ?? []).map(Number))
    setFiliais(((f.data as Filial[]) ?? []).filter((x) => permitidas.has(x.id)))
    setProdutos(Object.fromEntries(((pr.data as Produto[]) ?? []).map((p) => [p.id, p])))
    const pp: Record<number, number> = {}
    for (const x of (pd.data as { filial_id: number; quantidade: number; custo_unit: number | null }[]) ?? []) pp[x.filial_id] = (pp[x.filial_id] ?? 0) + 1
    setPerdasDia(pp)
  }
  useEffect(() => { carregar() }, [data])

  const porFilial = useMemo(() => Object.fromEntries(filiais.map((f) => [f.id, f])), [filiais])
  const enviouHoje = new Set(envios.map((e) => e.filial_id))
  const faltam = filiais.filter((f) => !enviouHoje.has(f.id))
  const pendentes = pedidos.filter((p) => p.status === 'pendente').length

  async function responder(p: Pedido, status: string) {
    setErro('')
    let de: number | null = null
    if (status === 'transferir') {
      de = Number(origem[p.id] ?? alertas.find((a) => a.pedido_id === p.id)?.filial_id ?? 0) || null
      if (!de) { setErro('Escolha de qual filial vai sair a transferência.'); return }
    }
    let resposta: string | null = null
    if (status === 'recusado') resposta = window.prompt('Motivo (opcional):') ?? null
    const { error } = await supabase.rpc('hort_responder_pedido', { p_id: p.id, p_status: status, p_transferir_de: de, p_resposta: resposta })
    if (error) { setErro('Não foi possível responder o pedido.'); return }
    carregar()
  }

  function TextoAlerta({ a }: { a: Alerta }) {
    const f = porFilial[a.filial_id]
    const pr = produtos[pedidos.find((p) => p.id === a.pedido_id)?.produto_id ?? 0]
    const sit = !a.ja_enviou ? 'ainda não fez o pedido' : a.tambem_pediu ? 'também pediu este produto' : 'não pediu este produto hoje'
    return <span>⚠️ <strong>{f ? `${f.codigo} · ${f.nome}` : `Filial ${a.filial_id}`}</strong> tem {qtd(Number(a.quantidade), pr?.unidade ?? 'kg')} · {sit}</span>
  }

  const grupos = filiais.map((f) => ({ f, itens: pedidos.filter((p) => p.filial_id === f.id && (so === 'todos' || p.status === 'pendente')) })).filter((g) => g.itens.length > 0)

  return (
    <>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div className="campo curto"><label htmlFor="pf-data">Dia</label>
          <input id="pf-data" type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></div>
        <div style={{ display: 'flex', gap: 8 }} role="group" aria-label="Mostrar">
          <button type="button" className={`nivel-btn${so === 'todos' ? ' ativo' : ''}`} onClick={() => setSo('todos')}>Todos ({pedidos.length})</button>
          <button type="button" className={`nivel-btn${so === 'pendente' ? ' ativo' : ''}`} onClick={() => setSo('pendente')}>Aguardando ({pendentes})</button>
        </div>
      </div>

      {faltam.length > 0 && (
        <div className="aviso aviso-erro" role="status" style={{ display: 'grid', gap: 6 }}>
          <strong>Ainda não fizeram o pedido {data === hojeISO() ? 'hoje' : `em ${dataBR(data)}`}:</strong>
          <span>{faltam.map((f) => `${f.codigo} · ${f.nome}`).join('  ·  ')}</span>
        </div>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}

      {grupos.length === 0 && <p className="kpi-nota">{pedidos.length === 0 ? 'Nenhum pedido neste dia.' : 'Nenhum pedido aguardando.'}</p>}

      {grupos.map(({ f, itens }) => {
        const env = envios.find((e) => e.filial_id === f.id)
        return (
          <section key={f.id} className="cartao" style={{ gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <h3>{f.codigo} · {f.nome}</h3>
              <span className="kpi-nota">
                {env ? `${env.enviado_nome} enviou às ${hora(env.enviado_em)} · ${env.itens_pedido} pedido(s), ${perdasDia[f.id] ?? env.itens_perda} perda(s), ${env.itens_estoque} contado(s)` : ''}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {itens.map((p) => {
                const pr = produtos[p.produto_id]
                const meus = alertas.filter((a) => a.pedido_id === p.id)
                return (
                  <div key={p.id} style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 12, background: 'var(--cartao-2)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      {pr && <FiguraProduto nome={pr.nome} foto={pr.foto_url} tamanho={52} />}
                      <div style={{ display: 'grid', gap: 2, flex: '1 1 200px' }}>
                        <strong>{p.pedido_nome.split(' ')[0]} pediu {qtd(Number(p.quantidade), pr?.unidade ?? 'kg')} de {nomeProduto(pr)}</strong>
                        <span className="kpi-nota">cód. {pr?.codigo_interno ?? '—'} · {hora(p.pedido_em)}</span>
                      </div>
                      <Status p={p} filiais={porFilial} />
                    </div>
                    {meus.length > 0 && (
                      <div style={{ display: 'grid', gap: 4, fontSize: 14, padding: '8px 10px', borderRadius: 8, background: 'var(--alerta-fundo)', color: 'var(--alerta-texto)', border: '1px solid var(--alerta-borda)' }}>
                        {meus.map((a) => <TextoAlerta key={a.filial_id} a={a} />)}
                      </div>
                    )}
                    {gerenciar && (p.status === 'pendente' ? (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button type="button" className="botao-sec" onClick={() => responder(p, 'comprar')}>Comprar</button>
                        <select aria-label="Transferir de qual filial" value={origem[p.id] ?? String(meus[0]?.filial_id ?? '')}
                          onChange={(e) => setOrigem({ ...origem, [p.id]: e.target.value })}
                          style={{ height: 40, borderRadius: 6, border: '1px solid var(--borda-2)', background: 'var(--cartao)', color: 'var(--texto)', font: 'inherit', padding: '0 8px' }}>
                          <option value="">Transferir de…</option>
                          {filiais.filter((x) => x.id !== p.filial_id).map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nome}</option>)}
                        </select>
                        <button type="button" className="botao-sec" onClick={() => responder(p, 'transferir')}>Transferir</button>
                        <button type="button" className="botao-sec botao-perigo" onClick={() => responder(p, 'recusado')}>Recusar</button>
                      </div>
                    ) : (
                      <div><button type="button" className="botao-sec" onClick={() => responder(p, 'pendente')}>Desfazer resposta</button></div>
                    ))}
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </>
  )
}
