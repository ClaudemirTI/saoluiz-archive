import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'
import { AREAS } from '../areas'
import { FiguraProduto } from '../hort/figuras'
import { PedidosFiliais } from '../hort/Pedidos'
import { Lancar, type Modo } from '../hort/Lancar'
import { Lancamentos } from '../hort/Lancamentos'

import { UNIDADE, NOME_UNIDADE, MOTIVO, kg, brl, qtd, dataBR, hojeISO, diasAtras, nomeProduto, casa, numero } from '../hort/comum'
import type { Filial, Saldo, Produto, Estoque, LinhaPainel, Perda } from '../hort/comum'

// ---------- Página ----------
export default function EstoqueHort() {
  const { nivel } = useAuth()
  const [busca, setBusca] = useSearchParams()
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [saldos, setSaldos] = useState<Record<number, Saldo>>({})
  const [carregando, setCarregando] = useState(true)

  const de = busca.get('de')
  const pai = AREAS.find((a) => a.id === (de && nivel(de) !== 'sem_acesso' ? de : nivel('hortifruti') !== 'sem_acesso' ? 'hortifruti' : ''))
  const filialId = Number(busca.get('filial')) || null
  const filial = filiais.find((f) => f.id === filialId)

  async function carregar() {
    const [f, minhas, s] = await Promise.all([
      supabase.from('filiais').select('id, codigo, nome, cidade').eq('ativa', true).eq('participa_hort', true).order('codigo'),
      supabase.rpc('minhas_filiais'),
      supabase.rpc('hort_saldos'),
    ])
    const permitidas = new Set(((minhas.data as number[] | null) ?? []).map(Number))
    setFiliais(((f.data as Filial[]) ?? []).filter((x) => permitidas.has(x.id)))
    setSaldos(Object.fromEntries(((s.data as Saldo[]) ?? []).map((x) => [x.filial_id, x])))
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [])

  function abrir(id: number | null) {
    const p = new URLSearchParams(busca)
    if (id) p.set('filial', String(id)); else { p.delete('filial'); p.delete('aba') }
    setBusca(p)
    if (!id) carregar()
  }

  const totalKg = filiais.reduce((s, f) => s + Number(saldos[f.id]?.kg ?? 0), 0)
  const totalValor = filiais.reduce((s, f) => s + Number(saldos[f.id]?.valor ?? 0), 0)

  // Líder (só lança) com uma filial: vai direto para a filial dele, sem lista de filiais nem pedidos da rede
  const soLider = nivel('estoque_hort') === 'lancar'
  if (soLider && !carregando && filiais.length === 1 && !filial) return <FilialHort filial={filiais[0]} pai={pai?.nome} voltar={null} />
  if (filial) return <FilialHort filial={filial} pai={pai?.nome} voltar={soLider && filiais.length === 1 ? null : () => abrir(null)} />
  const ver = busca.get('ver') === 'pedidos' && !soLider ? 'pedidos' : 'filiais'
  function trocarVer(v: 'filiais' | 'pedidos') {
    const p = new URLSearchParams(busca)
    if (v === 'pedidos') p.set('ver', 'pedidos'); else p.delete('ver')
    setBusca(p)
  }
  const navVer = soLider ? null : (
    <nav className="abas" aria-label="Estoque HORT">
      {([['filiais', 'Filiais'], ['pedidos', 'Pedidos das filiais']] as const).map(([id, nome]) => (
        <button key={id} type="button" className={`aba${ver === id ? ' ativo' : ''}`}
          style={{ background: 'none', border: 0, borderBottom: `2px solid ${ver === id ? 'var(--acento)' : 'transparent'}`, cursor: 'pointer', font: 'inherit', fontWeight: 700 }}
          onClick={() => trocarVer(id)}>{nome}</button>
      ))}
    </nav>
  )
  if (ver === 'pedidos') return (
    <>
      <header className="cabecalho">
        <span>{pai ? `${pai.nome} › ` : ''}seu acesso: {NOME_NIVEL[nivel('estoque_hort')]}</span>
        <h1>Estoque <em>HORT</em></h1>
      </header>
      {navVer}
      <PedidosFiliais />
    </>
  )

  return (
    <>
      <header className="cabecalho">
        <span>{pai ? `${pai.nome} › ` : ''}seu acesso: {NOME_NIVEL[nivel('estoque_hort')]}</span>
        <h1>Estoque <em>HORT</em></h1>
      </header>
      {navVer}

      <section className="grade" aria-label="Total da rede" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Estoque total</span><span className="kpi-valor">{kg(totalKg)}</span><span className="kpi-nota">{filiais.length} filiais com HORT</span></div>
        <div className="cartao"><span className="kpi-rotulo">Valor em estoque</span><span className="kpi-valor">{brl(totalValor)}</span><span className="kpi-nota">quantidade × custo médio de compra</span></div>
      </section>

      <h2 className="grupo-titulo">Por filial · toque para abrir</h2>
      {carregando ? (
        <p className="acessos-nota">Carregando…</p>
      ) : filiais.length === 0 ? (
        <div className="aviso aviso-ok">Nenhuma filial liberada para você no HORT. Fale com o administrador.</div>
      ) : (
        <section className="grade" aria-label="Estoque por filial" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          {filiais.map((f) => {
            const s = saldos[f.id]
            return (
              <button key={f.id} type="button" className="cartao cartao-link" onClick={() => abrir(f.id)}
                style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                  <div>
                    <h3>{f.nome}</h3>
                    <p>Filial {f.codigo} · {f.cidade}</p>
                  </div>
                  <span className="etiqueta ativo">{f.codigo}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                  <div><span className="kpi-rotulo">Estoque</span><br /><span className="kpi-valor" style={{ fontSize: 24 }}>{kg(Number(s?.kg ?? 0))}</span></div>
                  <div><span className="kpi-rotulo">Valor</span><br /><span className="kpi-valor" style={{ fontSize: 24 }}>{brl(Number(s?.valor ?? 0))}</span></div>
                </div>
                <span className="kpi-nota">Último fechamento: {s?.ultimo_fechamento ? dataBR(s.ultimo_fechamento) : 'nenhum ainda'}</span>
              </button>
            )
          })}
        </section>
      )}

      <p className="acessos-nota">A filial 01 (Utilidades) não participa do HORT. Isso se ajusta em Configurações → Filiais.</p>
    </>
  )
}

// ---------- Dentro de uma filial ----------
const ABAS = [
  { id: 'lancar', nome: 'Lançar' },
  { id: 'lancamentos', nome: 'Lançamentos' },
  { id: 'painel', nome: 'Painel' },
  { id: 'produtos', nome: 'Produtos' },
] as const
// endereços antigos (avisos já enviados) continuam funcionando
const ANTIGAS: Record<string, { aba: string; modo?: Modo }> = {
  envio: { aba: 'lancamentos' }, estoque: { aba: 'lancar', modo: 'estoque' }, perdas: { aba: 'lancar', modo: 'perda' },
}
type Aba = (typeof ABAS)[number]['id']

function FilialHort({ filial, pai, voltar }: { filial: Filial; pai?: string; voltar: (() => void) | null }) {
  const { nivel } = useAuth()
  const [busca, setBusca] = useSearchParams()
  const pedida = busca.get('aba') ?? ''
  const antiga = ANTIGAS[pedida]
  const aba = (ABAS.find((a) => a.id === (antiga?.aba ?? pedida))?.id ?? 'lancar') as Aba
  const modoPedido = (busca.get('modo') as Modo | null) ?? antiga?.modo
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [estoque, setEstoque] = useState<Record<number, Estoque>>({})
  const meuNivel = nivel('estoque_hort')
  const podeLancar = meuNivel === 'lancar' || meuNivel === 'gerenciar'
  const gerenciar = meuNivel === 'gerenciar'

  async function carregar() {
    const [p, e] = await Promise.all([
      supabase.from('hort_produtos').select('*').order('nome').order('tipo', { nullsFirst: true }),
      supabase.rpc('hort_estoque_atual', { p_filial: filial.id }),
    ])
    setProdutos((p.data as Produto[]) ?? [])
    setEstoque(Object.fromEntries(((e.data as Estoque[]) ?? []).map((x) => [x.produto_id, x])))
  }
  useEffect(() => { carregar() }, [filial.id])

  function irPara(a: Aba) {
    const p = new URLSearchParams(busca)
    p.set('aba', a)
    setBusca(p)
  }

  return (
    <>
      <header className="cabecalho">
        <span>
          {pai ? `${pai} › ` : ''}
          {voltar
            ? <button type="button" onClick={voltar} style={{ background: 'none', border: 0, padding: 0, color: 'var(--acento-texto)', font: 'inherit', cursor: 'pointer' }}>Estoque HORT</button>
            : 'Estoque HORT'}
          {' › '}seu acesso: {NOME_NIVEL[meuNivel]}
        </span>
        <h1>{filial.nome} <em>· {filial.codigo}</em></h1>
      </header>

      <nav className="abas" aria-label="Menu da filial">
        {ABAS.filter((a) => a.id !== 'produtos' || meuNivel !== 'lancar').map((a) => (
          <button key={a.id} type="button" className={`aba${aba === a.id ? ' ativo' : ''}`}
            style={{ background: 'none', border: 0, borderBottom: `2px solid ${aba === a.id ? 'var(--acento)' : 'transparent'}`, cursor: 'pointer', font: 'inherit', fontWeight: 700 }}
            onClick={() => irPara(a.id)}>{a.nome}</button>
        ))}
      </nav>

      {aba === 'painel' && <Painel filial={filial} produtos={produtos} estoque={estoque} />}
      {aba === 'lancar' && <Lancar filial={filial} produtos={produtos} estoque={estoque} podeLancar={podeLancar} recarregar={carregar} modoInicial={modoPedido} verLancamentos={() => irPara('lancamentos')} />}
      {aba === 'lancamentos' && <Lancamentos filial={filial} produtos={produtos} podeLancar={podeLancar} gerenciar={gerenciar} recarregar={carregar} />}
      {aba === 'produtos' && meuNivel !== 'lancar' && <Produtos produtos={produtos} estoque={estoque} gerenciar={gerenciar} recarregar={carregar} />}
    </>
  )
}

// ---------- Painel: top perdas e top vendas ----------
const PERIODOS = { '7': 'Últimos 7 dias', '30': 'Últimos 30 dias', mes: 'Este mês' } as const

function Painel({ filial, produtos, estoque }: { filial: Filial; produtos: Produto[]; estoque: Record<number, Estoque> }) {
  const [periodo, setPeriodo] = useState<keyof typeof PERIODOS>('7')
  const [linhas, setLinhas] = useState<LinhaPainel[]>([])
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  useEffect(() => {
    const fim = hojeISO()
    const inicio = periodo === 'mes' ? `${fim.slice(0, 8)}01` : diasAtras(Number(periodo) - 1)
    supabase.rpc('hort_painel', { p_filial: filial.id, p_inicio: inicio, p_fim: fim }).then(({ data }) => setLinhas((data as LinhaPainel[]) ?? []))
  }, [filial.id, periodo])

  const est = Object.values(estoque)
  const estKg = est.reduce((s, e) => s + Number(e.kg), 0)
  const estValor = est.reduce((s, e) => s + Number(e.valor), 0)
  const perdaValor = linhas.reduce((s, l) => s + Number(l.perda_valor), 0)
  const perdaKg = linhas.reduce((s, l) => s + Number(l.perda_kg), 0)
  const vendaKg = linhas.reduce((s, l) => s + Number(l.venda_kg), 0)
  const vendaValor = linhas.reduce((s, l) => s + Number(l.venda_valor), 0)
  const pctPerda = vendaValor + perdaValor > 0 ? (perdaValor / (vendaValor + perdaValor)) * 100 : null

  const topPerdas = [...linhas].filter((l) => Number(l.perda_valor) > 0).sort((a, b) => Number(b.perda_valor) - Number(a.perda_valor)).slice(0, 5)
  const topVendas = [...linhas].filter((l) => Number(l.venda_qtd) > 0).sort((a, b) => Number(b.venda_valor) - Number(a.venda_valor) || Number(b.venda_kg) - Number(a.venda_kg)).slice(0, 5)

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Período">
        {Object.entries(PERIODOS).map(([k, v]) => (
          <button key={k} type="button" className={`nivel-btn${periodo === k ? ' ativo' : ''}`} onClick={() => setPeriodo(k as keyof typeof PERIODOS)}>{v}</button>
        ))}
      </div>

      <section className="grade" aria-label="Resumo" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Estoque agora</span><span className="kpi-valor">{kg(estKg)}</span><span className="kpi-nota">{brl(estValor)}</span></div>
        <div className="cartao"><span className="kpi-rotulo">Perdas no período</span><span className="kpi-valor" style={{ color: perdaValor > 0 ? 'var(--alerta)' : undefined }}>{brl(perdaValor)}</span><span className="kpi-nota">{kg(perdaKg)}</span></div>
        <div className="cartao"><span className="kpi-rotulo">Vendas estimadas</span><span className="kpi-valor">{kg(vendaKg)}</span><span className="kpi-nota">{brl(vendaValor)} a custo</span></div>
        <div className="cartao"><span className="kpi-rotulo">Perda sobre o giro</span><span className="kpi-valor">{pctPerda == null ? '—' : `${pctPerda.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`}</span><span className="kpi-nota">perdas ÷ (vendas + perdas), em R$</span></div>
      </section>

      <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Ranking titulo="Top perdas" nota="em R$, pelo custo do dia da perda" cor="var(--alerta)" vazio="Nenhuma perda lançada no período."
          itens={topPerdas.map((l) => ({ id: l.produto_id, produto: porId[l.produto_id], nome: nomeProduto(porId[l.produto_id]), valor: Number(l.perda_valor), rotulo: brl(Number(l.perda_valor)), detalhe: qtd(Number(l.perda_qtd), porId[l.produto_id]?.unidade ?? 'kg') }))} />
        <Ranking titulo="Top vendas" nota="estimadas: estoque anterior + entradas − perdas − estoque atual" cor="var(--acento)" vazio="Aparece quando houver pelo menos dois fechamentos de estoque."
          itens={topVendas.map((l) => ({ id: l.produto_id, produto: porId[l.produto_id], nome: nomeProduto(porId[l.produto_id]), valor: Number(l.venda_valor) || Number(l.venda_kg), rotulo: qtd(Number(l.venda_qtd), porId[l.produto_id]?.unidade ?? 'kg'), detalhe: brl(Number(l.venda_valor)) }))} />
      </section>
    </>
  )
}

function Ranking({ titulo, nota, cor, vazio, itens }: { titulo: string; nota: string; cor: string; vazio: string; itens: { id: number; produto?: Produto; nome: string; valor: number; rotulo: string; detalhe: string }[] }) {
  const max = Math.max(...itens.map((i) => i.valor), 0) || 1
  return (
    <div className="cartao">
      <div><h3>{titulo}</h3><p>{nota}</p></div>
      {itens.length === 0 ? <p className="kpi-nota">{vazio}</p> : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {itens.map((i, n) => (
            <li key={i.id} style={{ display: 'grid', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><strong>{n + 1}.</strong>{i.produto && <FiguraProduto nome={i.produto.nome} foto={i.produto.foto_url} tamanho={28} />}{i.nome}</span>
                <span><strong>{i.rotulo}</strong> <span className="kpi-nota">· {i.detalhe}</span></span>
              </div>
              <div className="barra fina"><div style={{ width: `${(i.valor / max) * 100}%`, background: cor }} /></div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// Reduz a foto no próprio aparelho (até 480 px, WebP) antes de enviar
async function reduzirFoto(arquivo: File): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo)
  const escala = Math.min(1, 480 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * escala)
  canvas.height = Math.round(bmp.height * escala)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('foto'))), 'image/webp', 0.82))
}

function FotoProduto({ produto, recarregar }: { produto: Produto; recarregar: () => void }) {
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return
    setErro(''); setEnviando(true)
    try {
      const blob = await reduzirFoto(arquivo)
      const caminho = `produtos/${produto.id}-${Date.now()}.webp`
      const up = await supabase.storage.from('hort-fotos').upload(caminho, blob, { contentType: 'image/webp' })
      if (up.error) throw up.error
      const url = supabase.storage.from('hort-fotos').getPublicUrl(caminho).data.publicUrl
      const { error } = await supabase.from('hort_produtos').update({ foto_url: url }).eq('id', produto.id)
      if (error) throw error
      if (produto.foto_url) {
        const antigo = produto.foto_url.split('/hort-fotos/')[1]
        if (antigo) await supabase.storage.from('hort-fotos').remove([antigo])
      }
      await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: 'trocou_foto_produto_hort', p_detalhes: { codigo: produto.codigo_interno, nome: produto.nome } })
      recarregar()
    } catch {
      setErro('Não foi possível enviar a foto.')
    }
    setEnviando(false)
  }
  async function remover() {
    if (!produto.foto_url || !window.confirm('Remover a foto? Volta a aparecer a figura desenhada.')) return
    const antigo = produto.foto_url.split('/hort-fotos/')[1]
    await supabase.from('hort_produtos').update({ foto_url: null }).eq('id', produto.id)
    if (antigo) await supabase.storage.from('hort-fotos').remove([antigo])
    recarregar()
  }
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <FiguraProduto nome={produto.nome} foto={produto.foto_url} tamanho={96} />
      <div style={{ display: 'grid', gap: 8 }}>
        <span className="kpi-nota">{produto.foto_url ? 'Foto do produto' : 'Sem foto: aparece a figura desenhada'}</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label className="botao-sec" style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer' }}>
            {enviando ? 'Enviando…' : produto.foto_url ? 'Trocar foto' : 'Tirar ou escolher foto'}
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={enviando} onChange={(e) => escolher(e.target.files?.[0])} />
          </label>
          {produto.foto_url && <button type="button" className="botao-sec botao-perigo" onClick={remover}>Remover foto</button>}
        </div>
        {erro && <span className="kpi-nota" style={{ color: 'var(--alerta)' }}>{erro}</span>}
      </div>
    </div>
  )
}

// ---------- Produtos ----------
type FormProduto = { id?: number; codigo_interno: string; nome: string; tipo: string; unidade: string; peso_medio_kg: string; custo_medio: string; preco_venda: string; ativo: boolean }
const VAZIO_P: FormProduto = { codigo_interno: '', nome: '', tipo: '', unidade: 'kg', peso_medio_kg: '', custo_medio: '', preco_venda: '', ativo: true }
const decimalBR = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

function Produtos({ produtos, estoque, gerenciar, recarregar }: { produtos: Produto[]; estoque: Record<number, Estoque>; gerenciar: boolean; recarregar: () => void }) {
  const [edit, setEdit] = useState<FormProduto | null>(null)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('')

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!edit) return
    setErro('')
    const nome = edit.nome.trim().replace(/\s+/g, ' ')
    const tipo = edit.tipo.trim().replace(/\s+/g, ' ') || null
    const custo = edit.custo_medio ? numero(edit.custo_medio) : 0
    const peso = edit.peso_medio_kg ? numero(edit.peso_medio_kg) : null
    if (nome.length < 2) { setErro('Informe o nome do produto.'); return }
    if (Number.isNaN(custo) || custo < 0) { setErro('Custo médio inválido.'); return }
    const venda = edit.preco_venda ? numero(edit.preco_venda) : null
    const codigo = edit.codigo_interno.replace(/\D/g, '') || null
    if (peso != null && (Number.isNaN(peso) || peso <= 0)) { setErro('Peso inválido.'); return }
    if (venda != null && (Number.isNaN(venda) || venda < 0)) { setErro('Preço de venda inválido.'); return }
    const anterior = produtos.find((p) => p.id === edit.id)
    const vendaMudou = venda !== (anterior?.preco_venda == null ? null : Number(anterior.preco_venda))
    const dados = {
      codigo_interno: codigo, nome, tipo, unidade: edit.unidade, peso_medio_kg: edit.unidade === 'kg' ? null : peso, custo_medio: custo, ativo: edit.ativo,
      preco_venda: venda, ...(vendaMudou ? { preco_venda_em: venda == null ? null : hojeISO() } : {}),
    }
    const { error } = edit.id
      ? await supabase.from('hort_produtos').update(dados).eq('id', edit.id)
      : await supabase.from('hort_produtos').insert(dados)
    if (error) { setErro(error.code === '23505' ? 'Já existe um produto com esse código interno.' : 'Não foi possível salvar.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: edit.id ? 'editou_produto_hort' : 'cadastrou_produto_hort', p_detalhes: { codigo, nome, tipo } })
    setEdit(null)
    recarregar()
  }

  async function excluir(p: Produto) {
    if (!window.confirm(`Excluir ${nomeProduto(p)}? Essa ação não pode ser desfeita.`)) return
    setErro('')
    const { error } = await supabase.from('hort_produtos').delete().eq('id', p.id)
    if (error) { setErro(error.code === '23503' ? `${nomeProduto(p)} já tem lançamentos. Use "Editar" e desmarque "Ativo" para tirá-lo das listas.` : 'Não foi possível excluir.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: 'excluiu_produto_hort', p_detalhes: { nome: p.nome, tipo: p.tipo } })
    recarregar()
  }

  const lista = produtos.filter((p) => casa(p, filtro))

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {gerenciar && !edit && <button className="botao" type="button" onClick={() => { setEdit({ ...VAZIO_P }); setErro('') }}>+ Novo produto</button>}
        <div className="campo" style={{ flex: '1 1 220px', maxWidth: 360 }}>
          <label htmlFor="p-busca" className="sr-only">Buscar produto</label>
          <input id="p-busca" placeholder="Buscar por nome ou código…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        </div>
      </div>

      {edit && (
        <form className="cartao form" onSubmit={salvar} noValidate>
          <h3>{edit.id ? 'Editar produto' : 'Novo produto'}</h3>
          <p>O cadastro vale para todas as filiais. O preço de venda é o do SG e muda com o tempo.</p>
          {edit.id && produtos.find((p) => p.id === edit.id)
            ? <FotoProduto produto={produtos.find((p) => p.id === edit.id)!} recarregar={recarregar} />
            : <p className="kpi-nota">Salve o produto para poder colocar a foto.</p>}
          <div className="form-linha">
            <div className="campo curto"><label htmlFor="p-cod">Código interno</label>
              <input id="p-cod" inputMode="numeric" value={edit.codigo_interno} onChange={(e) => setEdit({ ...edit, codigo_interno: e.target.value })} /></div>
            <div className="campo"><label htmlFor="p-nome">Produto</label>
              <input id="p-nome" placeholder="Ex.: Tomate" value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></div>
            <div className="campo"><label htmlFor="p-tipo">Tipo (opcional)</label>
              <input id="p-tipo" placeholder="Ex.: Saladete" value={edit.tipo} onChange={(e) => setEdit({ ...edit, tipo: e.target.value })} /></div>
            <div className="campo curto"><label htmlFor="p-un">Medida</label>
              <select id="p-un" value={edit.unidade} onChange={(e) => setEdit({ ...edit, unidade: e.target.value })}>
                {Object.entries(NOME_UNIDADE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></div>
          </div>
          <div className="form-linha">
            {edit.unidade !== 'kg' && (
              <div className="campo curto"><label htmlFor="p-peso">Peso de 1 {UNIDADE[edit.unidade]} (kg) para somar em kg</label>
                <input id="p-peso" inputMode="decimal" placeholder="0,300" value={edit.peso_medio_kg} onChange={(e) => setEdit({ ...edit, peso_medio_kg: e.target.value })} /></div>
            )}
            <div className="campo curto"><label htmlFor="p-custo">Custo médio (R$/{UNIDADE[edit.unidade]})</label>
              <input id="p-custo" inputMode="decimal" placeholder="0,00" value={edit.custo_medio} onChange={(e) => setEdit({ ...edit, custo_medio: e.target.value })} /></div>
            <div className="campo curto"><label htmlFor="p-venda">Preço de venda (R$/{UNIDADE[edit.unidade]})</label>
              <input id="p-venda" inputMode="decimal" placeholder="0,00" value={edit.preco_venda} onChange={(e) => setEdit({ ...edit, preco_venda: e.target.value })} /></div>
            <label className="checkbox"><input type="checkbox" checked={edit.ativo} onChange={(e) => setEdit({ ...edit, ativo: e.target.checked })} /> Ativo</label>
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="botao" type="submit">Salvar</button>
            <button className="botao-sec" type="button" style={{ height: 52 }} onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </form>
      )}
      {!edit && erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}

      <div className="tabela-box">
        <table>
          <thead><tr><th>Código</th><th>Produto</th><th>Medida</th><th>Preço de venda</th><th>Custo médio</th><th>Estoque aqui</th><th>Em kg</th><th>Valor</th><th>Contado em</th>{gerenciar && <th></th>}</tr></thead>
          <tbody>
            {lista.map((p) => {
              const e = estoque[p.id]
              return (
                <tr key={p.id} style={{ opacity: p.ativo ? 1 : 0.55 }}>
                  <td><strong>{p.codigo_interno ?? '—'}</strong>{p.codigos_extra?.length ? <span className="kpi-nota" title={p.codigos_extra.join(', ')}> +{p.codigos_extra.length}</span> : null}</td>
                  <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={40} /><span><strong>{p.nome}</strong>{p.tipo && <> <span className="kpi-nota">{p.tipo}</span></>}{!p.ativo && <span className="etiqueta inativa" style={{ marginLeft: 8 }}>inativo</span>}</span></div></td>
                  <td>{UNIDADE[p.unidade]}{p.peso_medio_kg ? <span className="kpi-nota"> · {Number(p.peso_medio_kg).toLocaleString('pt-BR')} kg</span> : p.unidade !== 'kg' ? <span className="kpi-nota"> · sem peso</span> : null}</td>
                  <td>{p.preco_venda == null ? '—' : brl(Number(p.preco_venda))}{p.preco_venda_em && <><br /><span className="kpi-nota">em {dataBR(p.preco_venda_em)}</span></>}</td>
                  <td>{Number(p.custo_medio) > 0 ? brl(Number(p.custo_medio)) : '—'}</td>
                  <td>{qtd(Number(e?.quantidade ?? 0), p.unidade)}</td>
                  <td>{kg(Number(e?.kg ?? 0))}</td>
                  <td>{brl(Number(e?.valor ?? 0))}</td>
                  <td>{dataBR(e?.data_contagem ?? null)}</td>
                  {gerenciar && <td><div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button className="botao-sec" type="button" onClick={() => { setEdit({ id: p.id, codigo_interno: p.codigo_interno ?? '', nome: p.nome, tipo: p.tipo ?? '', unidade: p.unidade, peso_medio_kg: decimalBR(p.peso_medio_kg), custo_medio: Number(p.custo_medio) > 0 ? decimalBR(p.custo_medio) : '', preco_venda: decimalBR(p.preco_venda), ativo: p.ativo }); setErro('') }}>Editar</button>
                    <button className="botao-sec botao-perigo" type="button" onClick={() => excluir(p)}>Excluir</button>
                  </div></td>}
                </tr>
              )
            })}
            {lista.length === 0 && <tr><td colSpan={gerenciar ? 10 : 9} className="vazio">{produtos.length === 0 ? 'Nenhum produto cadastrado ainda.' : 'Nenhum produto encontrado.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
