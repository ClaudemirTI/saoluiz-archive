import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'
import { AREAS } from '../areas'
import { FiguraProduto } from '../hort/figuras'

// ---------- Tipos ----------
interface Filial { id: number; codigo: string; nome: string; cidade: string }
interface Saldo { filial_id: number; kg: number; valor: number; ultimo_fechamento: string | null }
interface Produto { id: number; codigo_interno: string | null; codigos_extra: string[]; nome: string; tipo: string | null; unidade: string; peso_medio_kg: number | null; custo_medio: number; preco_venda: number | null; preco_venda_em: string | null; foto_url: string | null; ativo: boolean }
interface Estoque { produto_id: number; quantidade: number; kg: number; valor: number; data_contagem: string }
interface LinhaPainel { produto_id: number; perda_qtd: number; perda_kg: number; perda_valor: number; venda_qtd: number; venda_kg: number; venda_valor: number }
interface Perda { id: number; data: string; produto_id: number; quantidade: number; motivo: string; observacao: string | null; custo_unit: number | null; lancado_por: string; lancado_em: string }

const UNIDADE: Record<string, string> = { kg: 'kg', un: 'un', pe: 'pé', cx: 'cx' }
const NOME_UNIDADE: Record<string, string> = { kg: 'Quilo (kg)', un: 'Unidade', pe: 'Pé', cx: 'Caixa' }
const MOTIVO: Record<string, string> = { estragado: 'Estragado', amassado: 'Amassado', maduro_demais: 'Maduro demais', murcho: 'Murcho', vencido: 'Vencido', furto: 'Furto', outro: 'Outro' }

const kg = (n: number) => `${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`
const brl = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const qtd = (n: number, u: string) => `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${UNIDADE[u] ?? u}`
const dataBR = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR') : '—')
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
const diasAtras = (n: number) => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
const nomeProduto = (p?: Produto) => (p ? (p.tipo ? `${p.nome} ${p.tipo}` : p.nome) : '—')
// busca por nome, código interno ou outro código (PLU/EAN)
const casa = (p: Produto, termo: string) => {
  const t = termo.trim().toLowerCase()
  if (!t) return true
  return nomeProduto(p).toLowerCase().includes(t) || p.codigo_interno === t || (p.codigos_extra ?? []).includes(t)
}
const numero = (s: string) => { const v = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) ? v : NaN }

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

  if (filial) return <FilialHort filial={filial} pai={pai?.nome} voltar={() => abrir(null)} />

  return (
    <>
      <header className="cabecalho">
        <span>{pai ? `${pai.nome} › ` : ''}seu acesso: {NOME_NIVEL[nivel('estoque_hort')]}</span>
        <h1>Estoque <em>HORT</em></h1>
      </header>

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
  { id: 'painel', nome: 'Painel' },
  { id: 'produtos', nome: 'Produtos' },
  { id: 'estoque', nome: 'Lançamento de Estoque' },
  { id: 'perdas', nome: 'Lançamento de Perdas' },
] as const
type Aba = (typeof ABAS)[number]['id']

function FilialHort({ filial, pai, voltar }: { filial: Filial; pai?: string; voltar: () => void }) {
  const { nivel } = useAuth()
  const [busca, setBusca] = useSearchParams()
  const aba = (ABAS.find((a) => a.id === busca.get('aba'))?.id ?? 'painel') as Aba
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
          <button type="button" onClick={voltar} style={{ background: 'none', border: 0, padding: 0, color: 'var(--acento-texto)', font: 'inherit', cursor: 'pointer' }}>Estoque HORT</button>
          {' › '}seu acesso: {NOME_NIVEL[meuNivel]}
        </span>
        <h1>{filial.nome} <em>· {filial.codigo}</em></h1>
      </header>

      <nav className="abas" aria-label="Menu da filial">
        {ABAS.map((a) => (
          <button key={a.id} type="button" className={`aba${aba === a.id ? ' ativo' : ''}`}
            style={{ background: 'none', border: 0, borderBottom: `2px solid ${aba === a.id ? 'var(--acento)' : 'transparent'}`, cursor: 'pointer', font: 'inherit', fontWeight: 700 }}
            onClick={() => irPara(a.id)}>{a.nome}</button>
        ))}
      </nav>

      {aba === 'painel' && <Painel filial={filial} produtos={produtos} estoque={estoque} />}
      {aba === 'produtos' && <Produtos produtos={produtos} estoque={estoque} gerenciar={gerenciar} recarregar={carregar} />}
      {aba === 'estoque' && <LancEstoque filial={filial} produtos={produtos} podeLancar={podeLancar} recarregar={carregar} irProdutos={() => irPara('produtos')} />}
      {aba === 'perdas' && <LancPerdas filial={filial} produtos={produtos} podeLancar={podeLancar} gerenciar={gerenciar} recarregar={carregar} />}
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

// ---------- Lançamento de Estoque (fechamento / contagem) ----------
function LancEstoque({ filial, produtos, podeLancar, recarregar, irProdutos }: { filial: Filial; produtos: Produto[]; podeLancar: boolean; recarregar: () => void; irProdutos: () => void }) {
  const { usuario } = useAuth()
  const [data, setData] = useState(hojeISO())
  const [valores, setValores] = useState<Record<number, string>>({})
  const [existentes, setExistentes] = useState<Record<number, number>>({})
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [filtro, setFiltro] = useState('')
  const ativos = produtos.filter((p) => p.ativo)
  const visiveis = ativos.filter((p) => casa(p, filtro))

  async function carregar() {
    const { data: linhas } = await supabase.from('hort_contagens').select('produto_id, quantidade').eq('filial_id', filial.id).eq('data', data)
    const ex = Object.fromEntries(((linhas as { produto_id: number; quantidade: number }[]) ?? []).map((l) => [l.produto_id, Number(l.quantidade)]))
    setExistentes(ex)
    setValores(Object.fromEntries(Object.entries(ex).map(([k, v]) => [k, String(v).replace('.', ',')])))
  }
  useEffect(() => { carregar(); setMsg(null) }, [filial.id, data])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!usuario) return
    setMsg(null)
    const gravar: { filial_id: number; data: string; produto_id: number; quantidade: number; lancado_por: string }[] = []
    const apagar: number[] = []
    for (const p of ativos) {
      const t = (valores[p.id] ?? '').trim()
      if (t === '') { if (p.id in existentes) apagar.push(p.id); continue }
      const v = numero(t)
      if (Number.isNaN(v) || v < 0) { setMsg({ tipo: 'erro', texto: `Quantidade inválida em ${nomeProduto(p)}.` }); return }
      if (existentes[p.id] !== v) gravar.push({ filial_id: filial.id, data, produto_id: p.id, quantidade: v, lancado_por: usuario.id })
    }
    if (gravar.length === 0 && apagar.length === 0) { setMsg({ tipo: 'ok', texto: 'Nada mudou.' }); return }
    setSalvando(true)
    const r1 = gravar.length ? await supabase.from('hort_contagens').upsert(gravar, { onConflict: 'filial_id,data,produto_id' }) : { error: null }
    const r2 = apagar.length ? await supabase.from('hort_contagens').delete().eq('filial_id', filial.id).eq('data', data).in('produto_id', apagar) : { error: null }
    setSalvando(false)
    if (r1.error || r2.error) { setMsg({ tipo: 'erro', texto: 'Não foi possível salvar. Só quem lançou (no mesmo dia) ou quem gerencia pode corrigir uma contagem.' }); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: 'lancou_estoque_hort', p_filial_id: filial.id, p_detalhes: { data, itens: gravar.length, removidos: apagar.length } })
    setMsg({ tipo: 'ok', texto: `Fechamento de ${dataBR(data)} salvo: ${gravar.length} item(ns) gravado(s)${apagar.length ? `, ${apagar.length} removido(s)` : ''}.` })
    carregar()
    recarregar()
  }

  if (ativos.length === 0) return (
    <div className="aviso aviso-ok">Nenhum produto cadastrado ainda. <button type="button" className="botao-sec" onClick={irProdutos} style={{ marginLeft: 8 }}>Ir para Produtos</button></div>
  )

  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div><h3>Fechamento do estoque</h3><p>Conte o que sobrou no fim do dia. Deixe em branco o que não foi contado.</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="campo"><label htmlFor="c-busca">Buscar</label>
            <input id="c-busca" placeholder="Nome ou código…" value={filtro} onChange={(e) => setFiltro(e.target.value)} /></div>
          <div className="campo curto"><label htmlFor="c-data">Data</label>
            <input id="c-data" type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></div>
        </div>
      </div>
      <p className="kpi-nota">{Object.keys(valores).filter((k) => (valores[Number(k)] ?? '').trim() !== '').length} de {ativos.length} produtos preenchidos. A busca só filtra a lista; o que já foi digitado continua guardado.</p>
      <section aria-label="Produtos para contar" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
        {visiveis.map((p) => {
          const v = (valores[p.id] ?? '').trim()
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12, background: 'var(--cartao)', border: `1px solid ${v ? 'var(--acento)' : 'var(--borda)'}` }}>
              <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={64} />
              <div style={{ display: 'grid', gap: 6, minWidth: 0, flex: 1 }}>
                <label htmlFor={`q-${p.id}`} style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.2 }}>{nomeProduto(p)}</label>
                <span className="kpi-nota">cód. {p.codigo_interno ?? '—'}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input id={`q-${p.id}`} inputMode="decimal" disabled={!podeLancar} value={valores[p.id] ?? ''} placeholder="—"
                    onChange={(e) => setValores({ ...valores, [p.id]: e.target.value })}
                    style={{ width: 110, height: 40, padding: '0 10px', borderRadius: 6, border: '1px solid var(--borda-2)', background: 'var(--cartao-2)', color: 'var(--texto)', font: 'inherit', fontSize: 16 }} />
                  <span className="kpi-nota">{UNIDADE[p.unidade]}</span>
                </div>
              </div>
            </div>
          )
        })}
        {visiveis.length === 0 && <p className="kpi-nota">Nenhum produto encontrado.</p>}
      </section>
      {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
      {podeLancar ? <div><button className="botao" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar fechamento'}</button></div>
        : <p className="kpi-nota">Seu acesso é só de visualização.</p>}
    </form>
  )
}

// ---------- Lançamento de Perdas ----------
function LancPerdas({ filial, produtos, podeLancar, gerenciar, recarregar }: { filial: Filial; produtos: Produto[]; podeLancar: boolean; gerenciar: boolean; recarregar: () => void }) {
  const { usuario } = useAuth()
  const [lista, setLista] = useState<Perda[]>([])
  const [form, setForm] = useState({ data: hojeISO(), produto_id: '', quantidade: '', motivo: 'estragado', observacao: '' })
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [busca, setBusca] = useState('')
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const ativos = produtos.filter((p) => p.ativo)
  const opcoes = ativos.filter((p) => casa(p, busca) || String(p.id) === form.produto_id)
  function buscar(t: string) {
    setBusca(t)
    const exato = ativos.find((p) => p.codigo_interno === t.trim() || (p.codigos_extra ?? []).includes(t.trim()))
    if (exato) setForm((f) => ({ ...f, produto_id: String(exato.id) }))
  }
  const unidade = porId[Number(form.produto_id)]?.unidade ?? 'kg'

  async function carregar() {
    const { data } = await supabase.from('hort_perdas').select('*').eq('filial_id', filial.id).gte('data', diasAtras(30)).order('data', { ascending: false }).order('lancado_em', { ascending: false })
    setLista((data as Perda[]) ?? [])
  }
  useEffect(() => { carregar() }, [filial.id])

  async function lancar(e: FormEvent) {
    e.preventDefault()
    if (!usuario) return
    setMsg(null)
    const q = numero(form.quantidade)
    if (!form.produto_id) { setMsg({ tipo: 'erro', texto: 'Escolha o produto.' }); return }
    if (Number.isNaN(q) || q <= 0) { setMsg({ tipo: 'erro', texto: 'Informe a quantidade perdida.' }); return }
    const { error } = await supabase.from('hort_perdas').insert({
      filial_id: filial.id, data: form.data, produto_id: Number(form.produto_id), quantidade: q, motivo: form.motivo,
      observacao: form.observacao.trim() || null, lancado_por: usuario.id,
    })
    if (error) { setMsg({ tipo: 'erro', texto: 'Não foi possível lançar a perda.' }); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: 'lancou_perda_hort', p_filial_id: filial.id, p_detalhes: { produto: nomeProduto(porId[Number(form.produto_id)]), quantidade: q, motivo: form.motivo } })
    setMsg({ tipo: 'ok', texto: `Perda lançada: ${qtd(q, unidade)} de ${nomeProduto(porId[Number(form.produto_id)])}.` })
    setForm({ ...form, produto_id: '', quantidade: '', observacao: '' })
    setBusca('')
    carregar()
    recarregar()
  }

  async function excluir(p: Perda) {
    if (!window.confirm(`Excluir a perda de ${qtd(Number(p.quantidade), porId[p.produto_id]?.unidade ?? 'kg')} de ${nomeProduto(porId[p.produto_id])}?`)) return
    const { error } = await supabase.from('hort_perdas').delete().eq('id', p.id)
    if (error) { setMsg({ tipo: 'erro', texto: 'Não foi possível excluir.' }); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: 'excluiu_perda_hort', p_filial_id: filial.id, p_detalhes: { produto: nomeProduto(porId[p.produto_id]), quantidade: p.quantidade, data: p.data } })
    carregar()
    recarregar()
  }

  const hoje = hojeISO()
  const podeExcluir = (p: Perda) => gerenciar || (podeLancar && p.lancado_por === usuario?.id && p.lancado_em.slice(0, 10) === hoje)
  const total = lista.reduce((s, p) => s + Number(p.quantidade) * Number(p.custo_unit ?? 0), 0)

  return (
    <>
      {podeLancar && (
        ativos.length === 0 ? <div className="aviso aviso-ok">Cadastre os produtos primeiro, na aba Produtos.</div> : (
          <form className="cartao form" onSubmit={lancar} noValidate>
            <h3>Nova perda</h3>
            <div className="form-linha">
              <div className="campo curto"><label htmlFor="pd-data">Data</label>
                <input id="pd-data" type="date" value={form.data} max={hoje} onChange={(e) => setForm({ ...form, data: e.target.value })} /></div>
              <div className="campo curto"><label htmlFor="pd-busca">Código ou nome</label>
                <input id="pd-busca" placeholder="Ex.: 604 ou tomate" value={busca} onChange={(e) => buscar(e.target.value)} /></div>
              <div className="campo"><label htmlFor="pd-prod">Produto</label>
                <select id="pd-prod" value={form.produto_id} onChange={(e) => setForm({ ...form, produto_id: e.target.value })}>
                  <option value="">{opcoes.length ? `Escolha… (${opcoes.length})` : 'Nenhum encontrado'}</option>
                  {opcoes.map((p) => <option key={p.id} value={p.id}>{p.codigo_interno ? `${p.codigo_interno} · ` : ''}{nomeProduto(p)}</option>)}
                </select></div>
              <div className="campo curto"><label htmlFor="pd-qtd">Quantidade ({UNIDADE[unidade]})</label>
                <input id="pd-qtd" inputMode="decimal" value={form.quantidade} onChange={(e) => setForm({ ...form, quantidade: e.target.value })} /></div>
              <div className="campo curto"><label htmlFor="pd-mot">Motivo</label>
                <select id="pd-mot" value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })}>
                  {Object.entries(MOTIVO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select></div>
            </div>
            {form.produto_id && porId[Number(form.produto_id)] && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 12, borderRadius: 12, background: 'var(--cartao-2)' }}>
                <FiguraProduto nome={porId[Number(form.produto_id)].nome} foto={porId[Number(form.produto_id)].foto_url} tamanho={80} />
                <div style={{ display: 'grid', gap: 4 }}>
                  <span className="kpi-rotulo">Confira o produto</span>
                  <strong style={{ fontSize: 18 }}>{nomeProduto(porId[Number(form.produto_id)])}</strong>
                  <span className="kpi-nota">cód. {porId[Number(form.produto_id)].codigo_interno ?? '—'} · medida: {UNIDADE[porId[Number(form.produto_id)].unidade]}</span>
                </div>
              </div>
            )}
            <div className="campo"><label htmlFor="pd-obs">Observação (opcional)</label>
              <input id="pd-obs" value={form.observacao} onChange={(e) => setForm({ ...form, observacao: e.target.value })} /></div>
            {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
            <div><button className="botao" type="submit">Lançar perda</button></div>
          </form>
        )
      )}
      {!podeLancar && msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}

      <h2 className="grupo-titulo">Últimos 30 dias · {brl(total)}</h2>
      <div className="tabela-box">
        <table>
          <thead><tr><th>Data</th><th>Produto</th><th>Quantidade</th><th>Motivo</th><th>Valor</th><th>Observação</th><th></th></tr></thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td>{dataBR(p.data)}</td>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{porId[p.produto_id] && <FiguraProduto nome={porId[p.produto_id].nome} foto={porId[p.produto_id].foto_url} tamanho={32} />}<strong>{nomeProduto(porId[p.produto_id])}</strong></div></td>
                <td>{qtd(Number(p.quantidade), porId[p.produto_id]?.unidade ?? 'kg')}</td>
                <td>{MOTIVO[p.motivo] ?? p.motivo}</td>
                <td>{brl(Number(p.quantidade) * Number(p.custo_unit ?? 0))}</td>
                <td style={{ whiteSpace: 'normal' }}>{p.observacao ?? '—'}</td>
                <td>{podeExcluir(p) && <button className="botao-sec botao-perigo" type="button" onClick={() => excluir(p)}>Excluir</button>}</td>
              </tr>
            ))}
            {lista.length === 0 && <tr><td colSpan={7} className="vazio">Nenhuma perda lançada nos últimos 30 dias.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
