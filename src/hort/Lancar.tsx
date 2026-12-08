import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { FiguraProduto } from './figuras'
import { UNIDADE, MOTIVO, qtd, kg, hojeISO, dataBR, nomeProduto, casa, numero, reduzirFoto } from './comum'
import type { Filial, Produto, Estoque } from './comum'

// Lançar como um pedido: escolhe o produto, põe a quantidade, confere o pedido e confirma.
export type Modo = 'estoque' | 'perda' | 'pedido'
interface Item { produto_id: number; quantidade: number; motivo?: string; observacao?: string; foto?: Blob; fotoPrevia?: string }

const MODOS: { id: Modo; nome: string; acao: string; dica: string }[] = [
  { id: 'estoque', nome: 'Estoque', acao: 'Salvar estoque', dica: 'Conte o que tem na banca e na câmara.' },
  { id: 'perda', nome: 'Perdas', acao: 'Lançar perdas', dica: 'O que foi para o lixo e por quê.' },
  { id: 'pedido', nome: 'Pedido', acao: 'Enviar pedido ao comprador', dica: 'O que você acha que precisa. O comprador decide.' },
]

export function Lancar({ filial, produtos, estoque, podeLancar, recarregar, modoInicial, verLancamentos }: {
  filial: Filial; produtos: Produto[]; estoque: Record<number, Estoque>; podeLancar: boolean; recarregar: () => void; modoInicial?: Modo; verLancamentos: () => void
}) {
  const { usuario, simulando } = useAuth()
  // Lançador de NF só lança perdas (que vão para aprovação como as do líder)
  const soPerdas = usuario?.papel === 'lancador_nf'
  const [modo, setModo] = useState<Modo>(soPerdas ? 'perda' : modoInicial ?? 'estoque')
  const [data, setData] = useState(hojeISO())
  const [carrinhos, setCarrinhos] = useState<Record<Modo, Item[]>>({ estoque: [], perda: [], pedido: [] })
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<Produto | null>(null)
  const [form, setForm] = useState<{ quantidade: string; motivo: string; observacao: string; foto?: Blob; fotoPrevia?: string }>({ quantidade: '', motivo: 'estragado', observacao: '' })
  const [preparandoFoto, setPreparandoFoto] = useState(false)
  const [contadoNoDia, setContadoNoDia] = useState<Record<number, number>>({})
  const [pedidosHoje, setPedidosHoje] = useState<{ produto_id: number; quantidade: number; status: string }[]>([])
  const [resumoHoje, setResumoHoje] = useState({ contados: 0, perdas: 0 })
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [salvando, setSalvando] = useState(false)

  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const ativos = produtos.filter((p) => p.ativo)
  const visiveis = ativos.filter((p) => casa(p, busca))
  const carrinho = carrinhos[modo]
  const info = MODOS.find((m) => m.id === modo)!
  const dataDoModo = modo === 'pedido' ? hojeISO() : data

  async function carregar() {
    const hoje = hojeISO()
    const [c, pe, ch, ph] = await Promise.all([
      supabase.from('hort_contagens').select('produto_id, quantidade').eq('filial_id', filial.id).eq('data', data),
      supabase.from('hort_pedidos').select('produto_id, quantidade, status').eq('filial_id', filial.id).eq('data', hoje),
      supabase.from('hort_contagens').select('id', { count: 'exact', head: true }).eq('filial_id', filial.id).eq('data', hoje),
      supabase.from('hort_perdas').select('id', { count: 'exact', head: true }).eq('filial_id', filial.id).eq('data', hoje),
    ])
    setContadoNoDia(Object.fromEntries(((c.data as { produto_id: number; quantidade: number }[]) ?? []).map((x) => [x.produto_id, Number(x.quantidade)])))
    setPedidosHoje(((pe.data as { produto_id: number; quantidade: number; status: string }[]) ?? []))
    setResumoHoje({ contados: ch.count ?? 0, perdas: ph.count ?? 0 })
  }
  useEffect(() => { carregar() }, [filial.id, data])
  useEffect(() => { setMsg(null) }, [modo])

  function abrir(p: Produto) {
    const ja = carrinho.find((i) => i.produto_id === p.id)
    setForm({
      quantidade: ja ? String(ja.quantidade).replace('.', ',') : '',
      motivo: ja?.motivo ?? 'estragado',
      observacao: ja?.observacao ?? '',
      foto: ja?.foto,
      fotoPrevia: ja?.fotoPrevia,
    })
    setAberto(p)
  }

  function somar(delta: number) {
    const atual = numero(form.quantidade || '0')
    const novo = Math.max(0, (Number.isNaN(atual) ? 0 : atual) + delta)
    setForm({ ...form, quantidade: String(novo).replace('.', ',') })
  }

  function adicionar() {
    if (!aberto) return
    const q = numero(form.quantidade)
    if (Number.isNaN(q) || q < 0 || (modo !== 'estoque' && q === 0)) { setMsg({ tipo: 'erro', texto: 'Informe a quantidade.' }); return }
    const item: Item = { produto_id: aberto.id, quantidade: q, ...(modo === 'perda' ? { motivo: form.motivo, observacao: form.observacao.trim() || undefined, foto: form.foto, fotoPrevia: form.fotoPrevia } : {}) }
    setCarrinhos({ ...carrinhos, [modo]: [...carrinho.filter((i) => i.produto_id !== aberto.id), item] })
    setAberto(null)
    setMsg(null)
  }

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return
    setPreparandoFoto(true)
    try {
      const blob = await reduzirFoto(arquivo)
      setForm((f) => ({ ...f, foto: blob, fotoPrevia: URL.createObjectURL(blob) }))
    } catch {
      setMsg({ tipo: 'erro', texto: 'Não foi possível usar essa foto. Tente outra.' })
    }
    setPreparandoFoto(false)
  }

  function remover(id: number) {
    setCarrinhos({ ...carrinhos, [modo]: carrinho.filter((i) => i.produto_id !== id) })
  }

  async function confirmar() {
    if (!usuario || carrinho.length === 0) return
    if (simulando) { setMsg({ tipo: 'erro', texto: 'Modo "Ver como": nada é gravado. Volte a ser você para lançar de verdade.' }); return }
    setMsg(null)
    setSalvando(true)
    let erro: unknown = null
    if (modo === 'estoque') {
      const { error } = await supabase.from('hort_contagens').upsert(
        carrinho.map((i) => ({ filial_id: filial.id, data, produto_id: i.produto_id, quantidade: i.quantidade, lancado_por: usuario.id })),
        { onConflict: 'filial_id,data,produto_id' })
      erro = error
    } else if (modo === 'perda') {
      // primeiro as fotos, depois as perdas com o caminho de cada foto
      const linhas = []
      for (const i of carrinho) {
        let foto_path: string | null = null
        if (i.foto) {
          const caminho = `perdas/${filial.id}/${data}/${crypto.randomUUID()}.webp`
          const up = await supabase.storage.from('hort-perdas').upload(caminho, i.foto, { contentType: 'image/webp' })
          if (up.error) { erro = up.error; break }
          foto_path = caminho
        }
        linhas.push({ filial_id: filial.id, data, produto_id: i.produto_id, quantidade: i.quantidade, motivo: i.motivo, observacao: i.observacao ?? null, foto_path, lancado_por: usuario.id })
      }
      if (!erro) erro = (await supabase.from('hort_perdas').insert(linhas)).error
    } else {
      // pedido: junta o que já estava pendente hoje com o carrinho (o carrinho vale por cima)
      const mapa = new Map<number, number>()
      pedidosHoje.filter((p) => p.status === 'pendente').forEach((p) => mapa.set(p.produto_id, Number(p.quantidade)))
      carrinho.forEach((i) => mapa.set(i.produto_id, i.quantidade))
      const { error } = await supabase.rpc('hort_enviar_dia', { p_filial: filial.id, p_pedidos: [...mapa].map(([produto_id, quantidade]) => ({ produto_id, quantidade })) })
      erro = error
    }
    setSalvando(false)
    if (erro) {
      setMsg({ tipo: 'erro', texto: modo === 'estoque'
        ? 'Não foi possível salvar. Algum produto já foi contado nesse dia por outra pessoa: só ela (no mesmo dia) ou quem gerencia pode corrigir.'
        : 'Não foi possível salvar. Tente de novo.' })
      return
    }
    if (modo !== 'pedido') {
      await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: modo === 'estoque' ? 'lancou_estoque_hort' : 'lancou_perda_hort', p_filial_id: filial.id, p_detalhes: { data, itens: carrinho.length } })
    }
    const n = carrinho.length
    setCarrinhos({ ...carrinhos, [modo]: [] })
    setMsg({ tipo: 'ok', texto: modo === 'pedido' ? `Pedido enviado ao comprador (${n} item(ns)).` : `${n} item(ns) salvos em ${dataBR(data)}.` })
    carregar()
    recarregar()
  }

  const totalKg = carrinho.reduce((s, i) => {
    const p = porId[i.produto_id]
    return s + i.quantidade * (p?.unidade === 'kg' ? 1 : Number(p?.peso_medio_kg ?? 0))
  }, 0)
  const naCesta = (id: number) => carrinho.find((i) => i.produto_id === id)

  function dicaProduto(p: Produto) {
    if (modo === 'estoque' && contadoNoDia[p.id] != null) return `Já contado em ${dataBR(data)}: ${qtd(contadoNoDia[p.id], p.unidade)} · vai substituir`
    if (modo === 'pedido') {
      const ped = pedidosHoje.find((x) => x.produto_id === p.id)
      if (ped) return ped.status === 'pendente' ? `Já pedido hoje: ${qtd(Number(ped.quantidade), p.unidade)} · vai substituir` : 'O comprador já respondeu este item hoje'
    }
    const e = estoque[p.id]
    return e ? `Tem agora: ${qtd(Number(e.quantidade), p.unidade)}` : 'Sem contagem ainda'
  }

  if (!podeLancar) return <div className="aviso aviso-ok">Seu acesso é só de visualização. Veja o que foi lançado na aba Lançamentos.</div>

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} role="group" aria-label="O que lançar">
        {MODOS.filter((m) => !soPerdas || m.id === 'perda').map((m) => (
          <button key={m.id} type="button" className={`nivel-btn${modo === m.id ? ' ativo' : ''}`} onClick={() => setModo(m.id)} style={{ height: 44, fontSize: 15 }}>
            {m.nome}{carrinhos[m.id].length ? ` (${carrinhos[m.id].length})` : ''}
          </button>
        ))}
        <span className="kpi-nota" style={{ marginLeft: 'auto' }}>Hoje: {resumoHoje.contados} contados · {resumoHoje.perdas} perdas · <button type="button" onClick={verLancamentos} style={{ background: 'none', border: 0, padding: 0, color: 'var(--acento-texto)', font: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>ver lançamentos</button></span>
      </div>

      <div className="carrinho-layout">
        <section className="cartao" style={{ gap: 12 }} aria-label="Produtos">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <div><h3>{info.nome}</h3><p>{info.dica} Toque no produto para adicionar ao pedido.</p></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {modo !== 'pedido' && (
                <div className="campo curto"><label htmlFor="l-data">Dia</label>
                  <input id="l-data" type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></div>
              )}
              <div className="campo"><label htmlFor="l-busca">Buscar</label>
                <input id="l-busca" placeholder="Nome ou código…" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            </div>
          </div>
          <div className="catalogo">
            {visiveis.map((p) => {
              const c = naCesta(p.id)
              return (
                <button key={p.id} type="button" onClick={() => abrir(p)}
                  style={{ position: 'relative', display: 'grid', justifyItems: 'center', gap: 6, padding: '12px 8px', borderRadius: 12, cursor: 'pointer', font: 'inherit', color: 'var(--texto)', textAlign: 'center',
                    background: 'var(--cartao-2)', border: `2px solid ${c ? 'var(--acento)' : 'transparent'}` }}>
                  {c && <span className="etiqueta ativo" style={{ position: 'absolute', top: 6, right: 6 }}>{qtd(c.quantidade, p.unidade)}</span>}
                  <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={72} />
                  <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.2 }}>{nomeProduto(p)}</span>
                  <span className="kpi-nota" style={{ fontSize: 12 }}>cód. {p.codigo_interno ?? '—'}</span>
                </button>
              )
            })}
            {visiveis.length === 0 && <p className="kpi-nota">Nenhum produto encontrado.</p>}
          </div>
        </section>

        <aside id="carrinho" className="cartao carrinho-painel" style={{ gap: 12 }} aria-label="Pedido">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" /></svg>
            <h3 style={{ margin: 0 }}>Pedido · {info.nome}</h3>
          </div>
          <span className="kpi-nota">{modo === 'pedido' ? `Pedido de hoje, ${dataBR(dataDoModo)}` : `Dia ${dataBR(dataDoModo)}`} · {filial.codigo} · {filial.nome}</span>
          {carrinho.length === 0 ? <p className="kpi-nota">Vazio. Toque num produto para adicionar.</p> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, maxHeight: '46vh', overflowY: 'auto' }}>
              {carrinho.map((i) => {
                const p = porId[i.produto_id]
                return (
                  <li key={i.produto_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10, background: 'var(--cartao-2)' }}>
                    {p && <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={40} />}
                    <button type="button" onClick={() => p && abrir(p)} style={{ flex: 1, minWidth: 0, background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'var(--texto)', font: 'inherit', cursor: 'pointer' }}>
                      <strong style={{ fontSize: 14, display: 'block' }}>{nomeProduto(p)}</strong>
                      <span className="kpi-nota">{qtd(i.quantidade, p?.unidade ?? 'kg')}{i.motivo ? ` · ${MOTIVO[i.motivo]}` : ''}{modo === 'perda' ? (i.foto ? ' · 📷 com foto' : ' · sem foto') : ''}</span>
                    </button>
                    <button type="button" aria-label={`Tirar ${nomeProduto(p)} do pedido`} onClick={() => remover(i.produto_id)}
                      style={{ width: 36, height: 36, borderRadius: 18, border: '1px solid var(--borda-2)', background: 'transparent', color: 'var(--texto)', cursor: 'pointer', fontSize: 18 }}>×</button>
                  </li>
                )
              })}
            </ul>
          )}
          {carrinho.length > 0 && <span className="kpi-nota">{carrinho.length} item(ns) · cerca de {kg(totalKg)}</span>}
          {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
          <button type="button" className="botao" disabled={salvando || carrinho.length === 0} onClick={confirmar}>{salvando ? 'Salvando…' : info.acao}</button>
          {carrinho.length > 0 && <button type="button" className="botao-sec" onClick={() => setCarrinhos({ ...carrinhos, [modo]: [] })}>Limpar pedido</button>}
        </aside>
      </div>

      {carrinho.length > 0 && (
        <a href="#carrinho" className="carrinho-flutuante">Ver pedido ({carrinho.length})</a>
      )}

      {aberto && (
        <div role="dialog" aria-modal="true" aria-label={nomeProduto(aberto)} className="modal-fundo" onClick={() => setAberto(null)}>
          <div className="cartao modal-caixa" onClick={(e) => e.stopPropagation()} style={{ gap: 14 }}>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <FiguraProduto nome={aberto.nome} foto={aberto.foto_url} tamanho={96} />
              <div style={{ display: 'grid', gap: 4 }}>
                <strong style={{ fontSize: 18, lineHeight: 1.2 }}>{nomeProduto(aberto)}</strong>
                <span className="kpi-nota">cód. {aberto.codigo_interno ?? '—'} · medida: {UNIDADE[aberto.unidade]}</span>
                <span className="kpi-nota">{dicaProduto(aberto)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'center' }}>
              <button type="button" aria-label="Diminuir" onClick={() => somar(-1)} style={{ width: 56, height: 56, borderRadius: 16, border: 0, background: 'var(--cartao-3)', color: 'var(--texto)', fontSize: 28, fontWeight: 700, cursor: 'pointer' }}>−</button>
              <input autoFocus inputMode="decimal" aria-label={`Quantidade em ${UNIDADE[aberto.unidade]}`} value={form.quantidade} placeholder="0"
                onChange={(e) => setForm({ ...form, quantidade: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter') adicionar() }}
                style={{ width: 130, height: 56, textAlign: 'center', fontSize: 28, fontWeight: 700, borderRadius: 12, border: '1px solid var(--borda-2)', background: 'var(--cartao-2)', color: 'var(--texto)' }} />
              <button type="button" aria-label="Aumentar" onClick={() => somar(1)} style={{ width: 56, height: 56, borderRadius: 16, border: 0, background: 'var(--cartao-3)', color: 'var(--texto)', fontSize: 28, fontWeight: 700, cursor: 'pointer' }}>+</button>
              <span style={{ fontWeight: 700 }}>{UNIDADE[aberto.unidade]}</span>
            </div>
            {modo === 'perda' && (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Motivo">
                  {Object.entries(MOTIVO).map(([k, v]) => (
                    <button key={k} type="button" className={`nivel-btn${form.motivo === k ? ' ativo' : ''}`} onClick={() => setForm({ ...form, motivo: k })}>{v}</button>
                  ))}
                </div>
                <div className="campo"><label htmlFor="l-obs">Observação (opcional)</label>
                  <input id="l-obs" value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} /></div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  {form.fotoPrevia && <img src={form.fotoPrevia} alt="Foto da perda" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 12 }} />}
                  <label className="botao-sec" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', height: 48 }}>
                    📷 {preparandoFoto ? 'Preparando…' : form.foto ? 'Trocar foto' : 'Tirar foto da perda'}
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => escolherFoto(e.target.files?.[0])} />
                  </label>
                  {form.foto && <button type="button" className="botao-sec" onClick={() => setForm({ ...form, foto: undefined, fotoPrevia: undefined })}>Remover foto</button>}
                  {!form.foto && <span className="kpi-nota">A foto ajuda o gestor a aprovar.</span>}
                </div>
              </>
            )}
            {msg?.tipo === 'erro' && <div className="aviso aviso-erro" role="alert">{msg.texto}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button type="button" className="botao-sec" style={{ height: 52 }} onClick={() => setAberto(null)}>Cancelar</button>
              <button type="button" className="botao" disabled={preparandoFoto} onClick={adicionar}>{naCesta(aberto.id) ? 'Atualizar' : 'Adicionar ao pedido'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
