import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { lerNFe, type NotaLida } from '../hort/nfe'
import { BotaoFoto, enviarFotoTI, linksFotos, FotoAmpliada } from './Fotos'
import { BotaoLerCodigo } from './LeitorCodigo'
import { Balanco, HistoricoBalancos } from './Balanco'
import { BotaoListaCompras } from './ListaCompras'
import Janela from '../components/Janela'

// Estoque TI · Produtos: peças e consumíveis contados por quantidade
export interface ProdutoTI { id: number; foto_path: string | null; marca: string | null; modelo: string | null; numero_serie: string | null; observacao: string | null; grupo_id: number | null; subgrupo_id: number | null; nome: string; categoria: string | null; unidade: string; ean: string | null; estoque_minimo: number; quantidade: number; custo_medio: number; ativo: boolean }

// Marca e modelo em destaque em toda tela que mostra produto (sem eles, aviso para completar o cadastro)
export const textoMarcaModelo = (p: { marca?: string | null; modelo?: string | null }) => [p.marca?.trim(), p.modelo?.trim()].filter(Boolean).join(' · ')
export const rotuloProduto = (p: { nome: string; marca?: string | null; modelo?: string | null }) => { const m = textoMarcaModelo(p); return m ? `${p.nome} — ${m}` : p.nome }
export function MarcaModelo({ p }: { p: { marca?: string | null; modelo?: string | null } }) {
  const t = textoMarcaModelo(p)
  return t ? <span className="selo-modelo" title="Marca · modelo">{t}</span> : <span className="selo-modelo sem" title="Complete a marca e o modelo em Editar">⚠️ sem marca/modelo</span>
}
interface Mov { id: number; produto_id: number; tipo: string; quantidade: number; valor_unit: number | null; nota: string | null; fornecedor: string | null; chamado_id: number | null; observacao: string | null; lancado_em: string }

const brl = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const qtd = (n: number, u: string) => `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${u}`
interface Classe { id: number; tipo: 'categoria' | 'grupo' | 'subgrupo'; nome: string; pai_id: number | null }
export function useClasses() {
  const [lista, setLista] = useState<Classe[]>([])
  async function carregar() { const { data } = await supabase.from('ti_classes').select('*').order('nome'); setLista((data as Classe[]) ?? []) }
  useEffect(() => { carregar() }, [])
  return { classes: lista, recarregarClasses: carregar }
}

// Lista com "+ adicionar novo" (categoria, grupo ou subgrupo do grupo escolhido)
function SelectClasse({ id, rotulo, tipo, pai, valor, opcoes, onMuda, onNova, desabilitado }: {
  id: string; rotulo: string; tipo: Classe['tipo']; pai?: number | null; valor: string; opcoes: Classe[]; onMuda: (v: string) => void; onNova: () => void; desabilitado?: boolean
}) {
  const { simulando } = useAuth()
  async function nova() {
    const nome = window.prompt(`Nome do novo ${rotulo.toLowerCase()}:`)?.trim()
    if (!nome) return
    if (simulando) { window.alert('Modo "Ver como": nada é gravado.'); return }
    const { data, error } = await supabase.from('ti_classes').insert({ tipo, nome, pai_id: tipo === 'subgrupo' ? pai : null }).select('id').single()
    if (error) { window.alert(error.code === '23505' ? 'Já existe com esse nome.' : 'Não foi possível criar.'); return }
    onNova(); onMuda(String((data as { id: number }).id))
  }
  return (
    <div className="campo"><label htmlFor={id}>{rotulo}</label>
      <div style={{ display: 'flex', gap: 6 }}>
        <select id={id} value={valor} disabled={desabilitado} onChange={(e) => onMuda(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
          <option value="">{desabilitado ? 'Escolha o grupo antes' : '—'}</option>
          {opcoes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        {!desabilitado && <button type="button" className="botao-sec" title={`Adicionar ${rotulo.toLowerCase()}`} style={{ minWidth: 48 }} onClick={nova}>+</button>}
      </div>
    </div>
  )
}
const UNIDADES = ['un', 'cx', 'pct', 'm', 'rolo']
const baixo = (p: ProdutoTI) => p.estoque_minimo > 0 && Number(p.quantidade) <= Number(p.estoque_minimo)

export function useProdutosTI() {
  const [lista, setLista] = useState<ProdutoTI[]>([])
  async function carregar() {
    const { data } = await supabase.from('ti_produtos').select('*').order('nome')
    setLista((data as ProdutoTI[]) ?? [])
  }
  useEffect(() => { carregar() }, [])
  return { produtos: lista, recarregar: carregar }
}

export function ProdutosTI({ gerenciar }: { gerenciar: boolean }) {
  const { produtos, recarregar } = useProdutosTI()
  const { classes } = useClasses()
  const nomeClasse = (id: number | null) => classes.find((c) => c.id === id)?.nome
  const [modo, setModo] = useState<'' | 'novo' | 'xml' | 'balanco'>('')
  const [recargaBal, setRecargaBal] = useState(0)
  const [editar, setEditar] = useState<ProdutoTI | null>(null)
  const [mov, setMov] = useState<ProdutoTI | null>(null)
  const [hist, setHist] = useState<number | null>(null)
  const [busca, setBusca] = useState('')
  const [grupo, setGrupo] = useState('')
  const [sub, setSub] = useState('')
  const buscados = produtos.filter((p) => !busca || [p.nome, p.marca, p.modelo, p.numero_serie, p.ean].some((v) => v && v.toLowerCase().includes(busca.toLowerCase())))
  const lista = buscados.filter((p) => !grupo || String(p.grupo_id ?? 'sem') === grupo)
  // separados por grupo (Informática, Impressão, Frente de caixa…); "Sem grupo" por último
  const grupos = [...new Set(buscados.map((p) => String(p.grupo_id ?? 'sem')))]
    .map((g) => ({ id: g, nome: g === 'sem' ? 'Sem grupo' : nomeClasse(Number(g)) ?? 'Grupo', qtd: buscados.filter((p) => String(p.grupo_id ?? 'sem') === g).length }))
    .sort((a, b) => (a.id === 'sem' ? 1 : b.id === 'sem' ? -1 : a.nome.localeCompare(b.nome, 'pt-BR')))
  // dentro de cada grupo, os subgrupos (Mouse, Teclado, Cooler…); "Sem subgrupo" por último
  const subsDe = (itens: ProdutoTI[]) => [...new Set(itens.map((p) => String(p.subgrupo_id ?? 'sem')))]
    .map((id) => ({ id, nome: id === 'sem' ? 'Sem subgrupo' : nomeClasse(Number(id)) ?? 'Subgrupo', itens: itens.filter((p) => String(p.subgrupo_id ?? 'sem') === id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }))
    .sort((a, b) => (a.id === 'sem' ? 1 : b.id === 'sem' ? -1 : a.nome.localeCompare(b.nome, 'pt-BR')))
  const blocos = grupos.filter((g) => !grupo || g.id === grupo).map((g) => {
    const itens = lista.filter((p) => String(p.grupo_id ?? 'sem') === g.id)
    const subs = subsDe(itens)
    return { ...g, itens, subs, mostrar: subs.filter((x) => !sub || x.id === sub) }
  })
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [grande, setGrande] = useState('')
  useEffect(() => { linksFotos(produtos.map((p) => p.foto_path).filter(Boolean) as string[]).then(setUrls) }, [produtos])
  const abaixo = produtos.filter((p) => p.ativo && baixo(p))

  return (
    <>
      {gerenciar && !modo && !editar && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="botao" onClick={() => setModo('novo')}>+ Cadastrar produto</button>
          <button type="button" className="botao-sec" onClick={() => setModo('xml')}>📄 Importar XML da NF</button>
          <button type="button" className="botao-sec" onClick={() => setModo('balanco')}>📋 Fazer balanço</button>
          <BotaoListaCompras produtos={produtos} nomeClasse={nomeClasse} />
        </div>
      )}
      {(modo === 'novo' || editar) && <Janela fechar={() => { setModo(''); setEditar(null) }} rotulo="Produto" largura={820}><FormProduto atual={editar ?? undefined} fechar={() => { setModo(''); setEditar(null) }} feito={() => { setModo(''); setEditar(null); recarregar() }} /></Janela>}
      {modo === 'balanco' && <Janela fechar={() => setModo('')} rotulo="Balanço do Estoque TI" largura={1100}><Balanco produtos={produtos} nomeClasse={nomeClasse} fechar={() => setModo('')} feito={() => { setModo(''); recarregar(); setRecargaBal((n) => n + 1) }} /></Janela>}
      {!modo && <HistoricoBalancos recarga={recargaBal} />}
      {modo === 'xml' && <Janela fechar={() => setModo('')} rotulo="Importar XML da NF" largura={1000}><XmlProdutos produtos={produtos} fechar={() => setModo('')} feito={() => { setModo(''); recarregar() }} /></Janela>}
      {mov && <Janela fechar={() => setMov(null)} rotulo="Entrada ou saída" largura={760}><Movimento p={mov} fechar={() => setMov(null)} feito={() => { setMov(null); recarregar() }} /></Janela>}

      {grande && <FotoAmpliada url={grande} fechar={() => setGrande('')} />}
      {modo !== 'balanco' && (<>
      {abaixo.length > 0 && <div className="aviso aviso-erro" style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}><span>⚠️ {abaixo.length} produto(s) no mínimo ou abaixo: {abaixo.map(rotuloProduto).join(', ')}</span>{!gerenciar && <BotaoListaCompras produtos={produtos} nomeClasse={nomeClasse} />}</div>}
      <div className="campo" style={{ maxWidth: 420 }}><label htmlFor="pt-busca">Buscar produto</label>
        <div style={{ display: 'flex', gap: 6 }}>
          <input id="pt-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: toner, mouse ou código de barras" style={{ flex: 1, minWidth: 0 }} />
          <BotaoLerCodigo texto="📷" onLido={setBusca} />
        </div>
      </div>
      {grupos.length > 1 && (
        <div className="abas-rolagem" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Filtrar por grupo">
          <button type="button" className={`nivel-btn${!grupo ? ' ativo' : ''}`} onClick={() => setGrupo('')}>Todos · {buscados.length}</button>
          {grupos.map((g) => <button key={g.id} type="button" className={`nivel-btn${grupo === g.id ? ' ativo' : ''}`} onClick={() => { setGrupo(grupo === g.id ? '' : g.id); setSub('') }}>{g.nome} · {g.qtd}</button>)}
        </div>
      )}
      {grupo && blocos[0] && blocos[0].subs.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingLeft: 10, borderLeft: '3px solid var(--acento)' }} role="group" aria-label="Filtrar por subgrupo">
          <button type="button" className={`nivel-btn${!sub ? ' ativo' : ''}`} onClick={() => setSub('')}>Todo o grupo</button>
          {blocos[0].subs.map((x) => <button key={x.id} type="button" className={`nivel-btn${sub === x.id ? ' ativo' : ''}`} onClick={() => setSub(sub === x.id ? '' : x.id)}>{x.nome} · {x.itens.length}</button>)}
        </div>
      )}
      {lista.length === 0 ? <p className="kpi-nota">{produtos.length ? 'Nada encontrado.' : 'Nenhum produto cadastrado ainda.'}</p> : blocos.map((b) => (
        <section key={b.id} style={{ display: 'grid', gap: 8 }}>
          <h3 className="grupo-titulo" style={{ margin: '6px 0 0' }}>📂 {b.nome} · {b.itens.length}</h3>
          {b.mostrar.map((x) => (
          <div key={x.id} style={{ display: 'grid', gap: 8, paddingLeft: 10, borderLeft: '3px solid var(--borda)' }}>
          <h4 style={{ margin: '4px 0 0', fontSize: 15 }}>▸ {x.nome} · {x.itens.length}</h4>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {x.itens.map((p) => (
            <li key={p.id} className={`linha-tom ${!p.ativo ? '' : baixo(p) ? 'tom-recusa' : 'tom-ok'}`} style={{ display: 'grid', gap: 6, opacity: p.ativo ? 1 : 0.6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  {p.foto_path && urls[p.foto_path] ? <button type="button" onClick={() => setGrande(urls[p.foto_path!])} style={{ padding: 0, border: 0, background: 'none', cursor: 'zoom-in' }}><img src={urls[p.foto_path]} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, display: 'block' }} /></button> : <span style={{ fontSize: 30 }} aria-hidden="true">🧰</span>}
                  <span><strong>{p.nome}</strong> <MarcaModelo p={p} /><br /><span className="kpi-nota">{p.ean ? <><span className="cod-barras">▮▯▮ {p.ean}</span> · </> : ''}{[nomeClasse(p.grupo_id), nomeClasse(p.subgrupo_id)].filter(Boolean).join(' › ') || p.categoria || 'sem grupo'} · mínimo {qtd(p.estoque_minimo, p.unidade)} · valor unitário {brl(p.custo_medio)}{p.ativo ? '' : ' · inativo'}</span></span></span>
                <span style={{ fontSize: 22, fontWeight: 800 }}>{qtd(p.quantidade, p.unidade)}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {gerenciar && <button type="button" className="botao-sec" onClick={() => setMov(p)}>± Entrada / saída</button>}
                {gerenciar && <button type="button" className="botao-sec" onClick={() => setEditar(p)}>Editar</button>}
                <button type="button" className="botao-sec" onClick={() => setHist(hist === p.id ? null : p.id)}>{hist === p.id ? 'Fechar histórico' : 'Histórico'}</button>
              </div>
              {hist === p.id && <Historico p={p} />}
            </li>
          ))}
        </ul>
          </div>
          ))}
        </section>
      ))}
      </>)}
    </>
  )
}

function FormProduto({ atual, nomeInicial, fechar, feito }: { atual?: ProdutoTI; nomeInicial?: string; fechar: () => void; feito: (id?: number) => void }) {
  const { simulando } = useAuth()
  const { classes, recarregarClasses } = useClasses()
  const [f, setF] = useState({ marca: atual?.marca ?? '', modelo: atual?.modelo ?? '', serie: atual?.numero_serie ?? '', obs: atual?.observacao ?? '',
    grupo: atual?.grupo_id ? String(atual.grupo_id) : '', subgrupo: atual?.subgrupo_id ? String(atual.subgrupo_id) : '',
    nome: atual?.nome ?? nomeInicial ?? '', categoria: atual?.categoria ?? '', unidade: atual?.unidade ?? 'un', ean: atual?.ean ?? '', minimo: atual ? String(atual.estoque_minimo).replace('.', ',') : '0', valor: atual && Number(atual.custo_medio) ? Number(atual.custo_medio).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : '', ativo: atual?.ativo ?? true })
  const [erro, setErro] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [salvando, setSalvando] = useState(false)
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (f.nome.trim().length < 2) { setErro('Preencha o nome.'); return }
    const valorTxt = f.valor.trim().replace(/\s|R\$/g, '')
    const valor = valorTxt === '' ? null : Number(valorTxt.includes(',') ? valorTxt.replace(/\./g, '').replace(',', '.') : valorTxt)
    if (valor != null && (!Number.isFinite(valor) || valor < 0)) { setErro('Valor unitário inválido.'); return }
    setSalvando(true)
    let foto_path = atual?.foto_path ?? null
    if (foto) {
      try { foto_path = await enviarFotoTI(foto, 'produtos') } catch { setSalvando(false); setErro('Não foi possível enviar a foto.'); return }
    }
    const dados = { foto_path, nome: f.nome.trim(), categoria: f.categoria || null, marca: f.marca.trim() || null, modelo: f.modelo.trim() || null, numero_serie: f.serie.trim() || null, observacao: f.obs.trim() || null, grupo_id: f.grupo ? Number(f.grupo) : null, subgrupo_id: f.subgrupo ? Number(f.subgrupo) : null, unidade: f.unidade, ean: f.ean.trim() || null, estoque_minimo: Number(f.minimo.replace(',', '.')) || 0, ativo: f.ativo }
    const r = atual ? await supabase.from('ti_produtos').update(dados).eq('id', atual.id).select('id').single() : await supabase.from('ti_produtos').insert(dados).select('id').single()
    if (r.error) { setSalvando(false); setErro(r.error.code === '23505' ? 'Já existe produto com esse código de barras.' : 'Não foi possível salvar.'); return }
    const id = (r.data as { id: number }).id
    // valor unitário = custo médio (balanço e relatórios); as próximas entradas com valor recalculam a média
    if (valor != null && valor !== Number(atual?.custo_medio ?? 0)) {
      const v = await supabase.rpc('ti_definir_valor_unitario', { p_produto: id, p_valor: valor })
      if (v.error) { setSalvando(false); setErro('Produto salvo, mas não foi possível gravar o valor unitário.'); return }
    }
    setSalvando(false)
    feito(id)
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <h3>{atual ? 'Editar produto' : 'Novo produto'}</h3>
      <div className="form-linha">
        <div className="campo"><label htmlFor="fp-nome">Nome</label><input id="fp-nome" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Toner HP 105A" /></div>
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="fp-marca">Marca</label><input id="fp-marca" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} placeholder="Ex.: HP" /></div>
        <div className="campo"><label htmlFor="fp-modelo">Modelo</label><input id="fp-modelo" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} placeholder="Ex.: CF258A" /></div>
        <div className="campo"><label htmlFor="fp-serie">Nº de série (opcional)</label><input id="fp-serie" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })} /></div>
      </div>
      <div className="form-linha">
        <SelectClasse id="fp-cat" rotulo="Categoria" tipo="categoria" valor={classes.find((c) => c.tipo === 'categoria' && c.nome === f.categoria)?.id.toString() ?? ''}
          opcoes={classes.filter((c) => c.tipo === 'categoria')} onNova={recarregarClasses}
          onMuda={(v) => setF((x) => ({ ...x, categoria: classes.find((c) => String(c.id) === v)?.nome ?? (v ? x.categoria : '') }))} />
        <SelectClasse id="fp-grupo" rotulo="Grupo" tipo="grupo" valor={f.grupo} opcoes={classes.filter((c) => c.tipo === 'grupo')} onNova={recarregarClasses}
          onMuda={(v) => setF((x) => ({ ...x, grupo: v, subgrupo: '' }))} />
        <SelectClasse id="fp-sub" rotulo="Subgrupo" tipo="subgrupo" pai={f.grupo ? Number(f.grupo) : null} valor={f.subgrupo} desabilitado={!f.grupo}
          opcoes={classes.filter((c) => c.tipo === 'subgrupo' && String(c.pai_id) === f.grupo)} onNova={recarregarClasses}
          onMuda={(v) => setF((x) => ({ ...x, subgrupo: v }))} />
      </div>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor="fp-un">Unidade</label><select id="fp-un" value={f.unidade} onChange={(e) => setF({ ...f, unidade: e.target.value })}>{UNIDADES.map((u) => <option key={u}>{u}</option>)}</select></div>
        <div className="campo curto"><label htmlFor="fp-min">Estoque mínimo</label><input id="fp-min" inputMode="decimal" value={f.minimo} onChange={(e) => setF({ ...f, minimo: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="fp-valor">Valor unitário (R$)</label><input id="fp-valor" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="0,00" /></div>
        <div className="campo"><label htmlFor="fp-ean">Código de barras (opcional)</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input id="fp-ean" inputMode="numeric" value={f.ean} onChange={(e) => setF({ ...f, ean: e.target.value })} style={{ flex: 1, minWidth: 0 }} />
            <BotaoLerCodigo texto="📷" onLido={(c) => setF((x) => ({ ...x, ean: c }))} />
          </div>
        </div>
      </div>
      <div className="campo"><label htmlFor="fp-obs">Observação</label><textarea id="fp-obs" rows={2} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} placeholder="Ex.: compatível com a impressora do RH" /></div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <BotaoFoto texto={foto || atual?.foto_path ? '📷 Trocar foto' : '📷 Tirar foto do produto'} onFoto={setFoto} />
        {foto && <img src={URL.createObjectURL(foto)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />}
        {!foto && atual?.foto_path && <span className="kpi-nota">Já tem foto</span>}
      </div>
      {atual && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button><button type="button" className="botao-sec" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

function Movimento({ p, fechar, feito }: { p: ProdutoTI; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const [tipo, setTipo] = useState<'entrada' | 'saida' | 'ajuste'>('entrada')
  const [q, setQ] = useState('')
  const [valor, setValor] = useState('')
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState('')
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const n = Number(q.replace(',', '.'))
    if (!n || (tipo !== 'ajuste' && n < 0)) { setErro('Informe a quantidade.'); return }
    if (tipo !== 'entrada' && obs.trim().length < 3) { setErro('Escreva o motivo.'); return }
    const { error } = await supabase.from('ti_produto_movs').insert({ produto_id: p.id, tipo, quantidade: n, valor_unit: tipo === 'entrada' && valor ? Number(valor.replace(',', '.')) : null, observacao: obs.trim() || null })
    if (error) { setErro(error.message.includes('insuficiente') ? `Estoque insuficiente: tem ${qtd(p.quantidade, p.unidade)}.` : 'Não foi possível salvar.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <h3>{p.nome} <MarcaModelo p={p} /> · tem {qtd(p.quantidade, p.unidade)}</h3>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {([['entrada', '+ Entrada'], ['saida', '− Saída'], ['ajuste', '± Ajuste (contagem)']] as const).map(([k, v]) => <button key={k} type="button" className={`nivel-btn${tipo === k ? ' ativo' : ''}`} onClick={() => setTipo(k)}>{v}</button>)}
      </div>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor="mv-q">{tipo === 'ajuste' ? 'Diferença (+ ou −)' : 'Quantidade'}</label><input id="mv-q" inputMode="decimal" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {tipo === 'entrada' && <div className="campo curto"><label htmlFor="mv-v">Valor unitário (R$)</label><input id="mv-v" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></div>}
        <div className="campo"><label htmlFor="mv-o">{tipo === 'entrada' ? 'Observação' : 'Motivo'}</label><input id="mv-o" value={obs} onChange={(e) => setObs(e.target.value)} placeholder={tipo === 'saida' ? 'Ex.: troca de toner no RH (use o chamado quando houver)' : ''} /></div>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit">Salvar</button><button type="button" className="botao-sec" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

function Historico({ p }: { p: ProdutoTI }) {
  const [movs, setMovs] = useState<Mov[] | null>(null)
  useEffect(() => { supabase.from('ti_produto_movs').select('*').eq('produto_id', p.id).order('lancado_em', { ascending: false }).limit(30).then(({ data }) => setMovs((data as Mov[]) ?? [])) }, [p.id])
  if (!movs) return <span className="kpi-nota">Carregando…</span>
  if (!movs.length) return <span className="kpi-nota">Sem movimentos.</span>
  return (
    <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 14 }}>
      {movs.map((m) => (
        <li key={m.id}>{new Date(m.lancado_em).toLocaleDateString('pt-BR')} · <strong>{m.tipo === 'entrada' ? '+' : m.tipo === 'saida' ? '−' : '±'}{qtd(Math.abs(m.quantidade), p.unidade)}</strong>
          {m.nota ? ` · NF ${m.nota}` : ''}{m.fornecedor ? ` · ${m.fornecedor}` : ''}{m.valor_unit != null ? ` · ${brl(m.valor_unit)} un` : ''}{m.chamado_id ? ` · chamado #${m.chamado_id}` : ''}{m.observacao ? ` · ${m.observacao}` : ''}</li>
      ))}
    </ul>
  )
}

// Entrada de produtos pelo XML da NF-e
interface LinhaP { n: number; incluir: boolean; descricao: string; codigo: string; ean: string | null; quantidade: number; valorUnit: number; produto: string }
function XmlProdutos({ produtos, fechar, feito }: { produtos: ProdutoTI[]; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const [nota, setNota] = useState<NotaLida | null>(null)
  const [linhas, setLinhas] = useState<LinhaP[]>([])
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function abrir(arq?: File) {
    if (!arq) return
    setErro('')
    try {
      const n = lerNFe(await arq.text())
      if (!n.itens.length) throw new Error()
      const { data: vinc } = await supabase.from('ti_produto_vinculos').select('codigo, produto_id').eq('fornecedor_doc', n.emitente.documento)
      const porCod = Object.fromEntries(((vinc as { codigo: string; produto_id: number }[]) ?? []).map((v) => [v.codigo, v.produto_id]))
      setNota(n)
      setLinhas(n.itens.map((it) => {
        const achado = porCod[it.codigo] ?? produtos.find((p) => it.ean && p.ean === it.ean)?.id
        return { n: it.n, incluir: true, descricao: it.descricao, codigo: it.codigo, ean: it.ean, quantidade: it.quantidade, valorUnit: it.quantidade ? Math.round((it.valorTotal / it.quantidade) * 100) / 100 : 0, produto: achado ? String(achado) : 'novo' }
      }))
    } catch { setErro('Não consegui ler esse arquivo. Envie o XML da NF-e.') }
  }
  const muda = (i: number, d: Partial<LinhaP>) => setLinhas((ls) => ls.map((l, k) => (k === i ? { ...l, ...d } : l)))

  async function salvar() {
    if (!nota) return
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const sel = linhas.filter((l) => l.incluir && l.quantidade > 0)
    if (!sel.length) { setErro('Marque pelo menos um item.'); return }
    setSalvando(true); setErro('')
    const movs = []
    for (const l of sel) {
      let id = Number(l.produto)
      if (l.produto === 'novo') {
        const ean = l.ean && !produtos.some((p) => p.ean === l.ean) ? l.ean : null
        const r = await supabase.from('ti_produtos').insert({ nome: l.descricao.slice(0, 120), ean }).select('id').single()
        if (r.error) { setSalvando(false); setErro(`Não foi possível criar o produto do item ${l.n}.`); return }
        id = (r.data as { id: number }).id
      }
      await supabase.from('ti_produto_vinculos').upsert({ fornecedor_doc: nota.emitente.documento, codigo: l.codigo, produto_id: id })
      movs.push({ produto_id: id, tipo: 'entrada', quantidade: l.quantidade, valor_unit: l.valorUnit || null, nota: nota.numero, fornecedor: nota.emitente.nome || null, observacao: 'Entrada por XML' })
    }
    const { error } = await supabase.from('ti_produto_movs').insert(movs)
    setSalvando(false)
    if (error) { setErro('Não foi possível dar entrada.'); return }
    feito()
  }

  return (
    <div className="cartao form">
      <h3>📄 Entrada de produtos pelo XML da NF</h3>
      {!nota ? <div className="campo"><label htmlFor="xp-arq">Arquivo XML da NF-e</label><input id="xp-arq" type="file" accept=".xml,text/xml" onChange={(e) => abrir(e.target.files?.[0])} /></div> : (
        <>
          <div className="linha-tom">NF {nota.numero} · {nota.emitente.nome} · {nota.emissao.split('-').reverse().join('/')} · {brl(nota.valorTotal)}</div>
          {linhas.map((l, i) => (
            <div key={l.n} className={`linha-tom ${l.incluir ? 'tom-ok' : ''}`} style={{ display: 'grid', gap: 8, opacity: l.incluir ? 1 : 0.55 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={l.incluir} onChange={(e) => muda(i, { incluir: e.target.checked })} /><strong>{l.descricao}</strong></label>
              {l.incluir && (
                <div className="form-linha">
                  <div className="campo"><label htmlFor={`xpp-${i}`}>Produto do estoque</label>
                    <select id={`xpp-${i}`} value={l.produto} onChange={(e) => muda(i, { produto: e.target.value })}>
                      <option value="novo">+ Criar produto novo com este nome</option>
                      {produtos.map((p) => <option key={p.id} value={p.id}>{rotuloProduto(p)}</option>)}
                    </select></div>
                  <div className="campo curto"><label htmlFor={`xpq-${i}`}>Quantidade</label><input id={`xpq-${i}`} inputMode="decimal" value={String(l.quantidade).replace('.', ',')} onChange={(e) => muda(i, { quantidade: Number(e.target.value.replace(',', '.')) || 0 })} /></div>
                  <div className="campo curto"><label>Valor un.</label><input value={brl(l.valorUnit)} disabled /></div>
                </div>
              )}
            </div>
          ))}
          <span className="kpi-nota">Na próxima nota do mesmo fornecedor, o produto já vem ligado sozinho.</span>
        </>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        {nota && <button type="button" className="botao" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Dar entrada'}</button>}
        <button type="button" className="botao-sec" style={{ height: 52 }} onClick={fechar}>Cancelar</button>
      </div>
    </div>
  )
}

// No chamado: produtos usados (baixa no estoque)
export function ProdutosNoChamado({ chamado, filial, equipe, encerrado }: { chamado: number; filial: number | null; equipe: boolean; encerrado: boolean }) {
  const { simulando } = useAuth()
  const [usados, setUsados] = useState<(Mov & { ti_produtos: { nome: string; unidade: string; marca: string | null; modelo: string | null } | null })[]>([])
  const [produtos, setProdutos] = useState<ProdutoTI[]>([])
  const [abrir, setAbrir] = useState(false)
  const [p, setP] = useState('')
  const [q, setQ] = useState('1')
  const [erro, setErro] = useState('')
  async function carregar() {
    const { data } = await supabase.from('ti_produto_movs').select('*, ti_produtos(nome, unidade, marca, modelo)').eq('chamado_id', chamado).order('lancado_em')
    setUsados((data as typeof usados) ?? [])
  }
  useEffect(() => { carregar() }, [chamado])
  useEffect(() => { if (abrir) supabase.from('ti_produtos').select('*').eq('ativo', true).gt('quantidade', 0).order('nome').then(({ data }) => setProdutos((data as ProdutoTI[]) ?? [])) }, [abrir])
  async function usar() {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const n = Number(q.replace(',', '.'))
    if (!p || !n || n <= 0) { setErro('Escolha o produto e a quantidade.'); return }
    const { error } = await supabase.from('ti_produto_movs').insert({ produto_id: Number(p), tipo: 'saida', quantidade: n, chamado_id: chamado, filial_id: filial, observacao: `Usado no chamado #${chamado}` })
    if (error) { setErro(error.message.includes('insuficiente') ? 'Estoque insuficiente.' : 'Não foi possível dar baixa.'); return }
    setErro(''); setAbrir(false); setP(''); setQ('1'); carregar()
  }
  if (!usados.length && (!equipe || encerrado)) return null
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {usados.length > 0 && <span className="kpi-nota">🧰 Produtos usados: {usados.map((m, i) => <span key={m.id}>{i > 0 ? ' · ' : ''}{qtd(m.quantidade, m.ti_produtos?.unidade ?? '')} {m.ti_produtos?.nome ?? ''} {m.ti_produtos && <MarcaModelo p={m.ti_produtos} />}</span>)}</span>}
      {equipe && !encerrado && (abrir ? (
        <div className="form-linha" style={{ alignItems: 'flex-end' }}>
          <div className="campo" style={{ flex: 1, minWidth: 200 }}><label htmlFor={`up-${chamado}`}>Produto do Estoque TI</label>
            <select id={`up-${chamado}`} value={p} onChange={(e) => setP(e.target.value)}><option value="">{produtos.length ? 'Escolha…' : 'Nenhum produto com saldo'}</option>{produtos.map((x) => <option key={x.id} value={x.id}>{rotuloProduto(x)} (tem {qtd(x.quantidade, x.unidade)})</option>)}</select></div>
          <div className="campo curto"><label htmlFor={`uq-${chamado}`}>Qtd.</label><input id={`uq-${chamado}`} inputMode="decimal" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <button type="button" className="botao" onClick={usar}>Dar baixa</button>
          <button type="button" className="botao-sec" onClick={() => setAbrir(false)}>Cancelar</button>
        </div>
      ) : <button type="button" className="botao-sec" style={{ justifySelf: 'start' }} onClick={() => setAbrir(true)}>🧰 Usar produto do estoque</button>)}
      {erro && <span className="kpi-nota" style={{ color: 'var(--alerta)' }}>{erro}</span>}
    </div>
  )
}
