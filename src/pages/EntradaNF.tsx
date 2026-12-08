import { useEffect, useMemo, useState } from 'react'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'
import { FiguraProduto } from '../hort/figuras'
import { UNIDADE, qtd, brl, hojeISO, diasAtras, dataBR, nomeProduto, casa, numero, reduzirFoto } from '../hort/comum'
import type { Filial, Produto } from '../hort/comum'
import { lerNFe, mesmaMedida, type NotaLida } from '../hort/nfe'
import { cpfValido, cnpjValido, soDigitos, limparCnpj } from '../cpf'

// Entrada de NF do HORT: só NF movimenta estoque. Sem aprovação; fica registrado quem lançou.
type Aba = 'xml' | 'manual' | 'notas'
interface FilialCnpj extends Filial { cnpj: string | null }
interface LinhaItem {
  codigo: string; descricao: string; unidade: string; quantidade: number; valorTotal: number
  produto_id: number | null; fator: string; ignorar: boolean; origem: 'ean' | 'vinculo' | 'manual' | null
}
interface Preparada { arquivo: File; texto: string; nota: NotaLida; filial_id: string; entrada: string; itens: LinhaItem[]; ja: boolean; enviando: boolean; msg: { tipo: 'ok' | 'erro'; texto: string } | null }

const hora = (ts: string) => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const nomeErro = (m: string) =>
  m.includes('já foi lançada') ? 'Esta nota já foi lançada antes.'
  : m.includes('sem produto') ? 'Ligue todos os itens a um produto (ou marque "não é HORT").'
  : m.includes('número') ? 'Informe o número da nota.'
  : m.includes('duplicate') || m.includes('hort_notas_manual_unica') ? 'Já existe nota deste produtor com esse número.'
  : 'Não foi possível lançar a nota.'

export default function EntradaNF() {
  const { nivel, minhasFiliais, simulando } = useAuth()
  const meu = nivel('entrada_nf')
  const podeLancar = meu === 'lancar' || meu === 'gerenciar'
  const [aba, setAba] = useState<Aba>(podeLancar ? 'xml' : 'notas')
  const [filiais, setFiliais] = useState<FilialCnpj[]>([])
  const [produtos, setProdutos] = useState<Produto[]>([])

  useEffect(() => {
    Promise.all([
      supabase.from('filiais').select('id, codigo, nome, cidade, cnpj').eq('ativa', true).eq('participa_hort', true).order('codigo'),
      supabase.from('hort_produtos').select('*').eq('ativo', true).order('nome'),
      minhasFiliais(),
    ]).then(([f, p, minhas]) => {
      const ok = new Set(minhas)
      setFiliais(((f.data as FilialCnpj[]) ?? []).filter((x) => ok.has(x.id)))
      setProdutos((p.data as Produto[]) ?? [])
    })
  }, [simulando])

  const ABAS: [Aba, string][] = podeLancar ? [['xml', 'Lançar XML'], ['manual', 'Produtor rural'], ['notas', 'Notas lançadas']] : [['notas', 'Notas lançadas']]

  return (
    <>
      <header className="cabecalho">
        <span>Hortifruti › seu acesso: {NOME_NIVEL[meu]}</span>
        <h1>Entrada de <em>NF</em></h1>
      </header>
      <nav className="abas" aria-label="Entrada de NF">
        {ABAS.map(([id, nome]) => (
          <button key={id} type="button" className={`aba${aba === id ? ' ativo' : ''}`}
            style={{ background: 'none', border: 0, borderBottom: `2px solid ${aba === id ? 'var(--acento)' : 'transparent'}`, cursor: 'pointer', font: 'inherit', fontWeight: 700 }}
            onClick={() => setAba(id)}>{nome}</button>
        ))}
      </nav>
      <p className="kpi-nota">Só nota fiscal movimenta o estoque. O pedido do líder não movimenta. A nota entra na hora, sem aprovação, e fica registrado quem lançou.</p>
      {aba === 'xml' && <LancarXml filiais={filiais} produtos={produtos} simulando={simulando} />}
      {aba === 'manual' && <LancarManual filiais={filiais} produtos={produtos} simulando={simulando} />}
      {aba === 'notas' && <NotasLancadas produtos={produtos} />}
    </>
  )
}

// ---------- Escolher produto (janela com busca e figuras) ----------
function EscolherProduto({ produtos, titulo, fechar, escolher }: { produtos: Produto[]; titulo: string; fechar: () => void; escolher: (p: Produto) => void }) {
  const [busca, setBusca] = useState('')
  const lista = produtos.filter((p) => casa(p, busca)).slice(0, 120)
  return (
    <div role="dialog" aria-modal="true" aria-label="Escolher produto" className="modal-fundo" onClick={fechar}>
      <div className="cartao modal-caixa" onClick={(e) => e.stopPropagation()} style={{ gap: 12, width: 'min(640px, 100%)' }}>
        <h3>Qual produto é?</h3>
        <p>{titulo}</p>
        <input autoFocus placeholder="Buscar por nome ou código…" value={busca} onChange={(e) => setBusca(e.target.value)}
          style={{ height: 48, padding: '0 12px', borderRadius: 8, border: '1px solid var(--borda-2)', background: 'var(--cartao-2)', color: 'var(--texto)', font: 'inherit', fontSize: 16 }} />
        <div className="catalogo" style={{ maxHeight: '50vh' }}>
          {lista.map((p) => (
            <button key={p.id} type="button" onClick={() => escolher(p)}
              style={{ display: 'grid', justifyItems: 'center', gap: 4, padding: '10px 6px', borderRadius: 12, cursor: 'pointer', font: 'inherit', color: 'var(--texto)', textAlign: 'center', background: 'var(--cartao-2)', border: '1px solid var(--borda)' }}>
              <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={56} />
              <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.2 }}>{nomeProduto(p)}</span>
              <span className="kpi-nota" style={{ fontSize: 11 }}>cód. {p.codigo_interno ?? '—'} · {UNIDADE[p.unidade]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="botao-sec" onClick={fechar}>Cancelar</button>
      </div>
    </div>
  )
}

function SeletorFilial({ filiais, valor, mudar, id }: { filiais: Filial[]; valor: string; mudar: (v: string) => void; id: string }) {
  return (
    <select id={id} value={valor} onChange={(e) => mudar(e.target.value)}>
      <option value="">Escolha a filial…</option>
      {filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
    </select>
  )
}

// ---------- Lançar por XML ----------
function LancarXml({ filiais, produtos, simulando }: { filiais: FilialCnpj[]; produtos: Produto[]; simulando: boolean }) {
  const [notas, setNotas] = useState<Preparada[]>([])
  const [erro, setErro] = useState('')
  const [ligando, setLigando] = useState<{ nota: number; item: number } | null>(null)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  async function abrirArquivos(arquivos: FileList | null) {
    if (!arquivos?.length) return
    setErro('')
    const novas: Preparada[] = []
    for (const arquivo of Array.from(arquivos)) {
      try {
        const texto = await arquivo.text()
        const nota = lerNFe(texto)
        // filial pelo CNPJ do destinatário
        const dest = limparCnpj(nota.destDocumento ?? '')
        const filial = filiais.find((f) => f.cnpj && limparCnpj(f.cnpj) === dest)
        // vínculos já feitos com este fornecedor
        const { data: forn } = await supabase.from('hort_fornecedores').select('id').eq('documento', limparCnpj(nota.emitente.documento)).maybeSingle()
        const vinc: Record<string, { produto_id: number; fator: number }> = {}
        if (forn) {
          const { data: v } = await supabase.from('hort_vinculos').select('codigo_fornecedor, produto_id, fator').eq('fornecedor_id', (forn as { id: number }).id)
          for (const x of (v as { codigo_fornecedor: string; produto_id: number; fator: number }[]) ?? []) vinc[x.codigo_fornecedor] = { produto_id: x.produto_id, fator: Number(x.fator) }
        }
        const { data: ja } = nota.chave ? await supabase.from('hort_notas').select('id').eq('chave', nota.chave).maybeSingle() : { data: null }
        const itens: LinhaItem[] = nota.itens.map((it) => {
          const v = vinc[it.codigo]
          const porEan = it.ean ? produtos.find((p) => p.codigo_interno === it.ean || (p.codigos_extra ?? []).includes(it.ean!)) : undefined
          const prod = v ? porId[v.produto_id] : porEan
          const fator = v ? v.fator : prod && mesmaMedida(it.unidade, prod.unidade) ? 1 : 1
          return {
            codigo: it.codigo, descricao: it.descricao, unidade: it.unidade, quantidade: it.quantidade, valorTotal: it.valorTotal,
            produto_id: prod?.id ?? null, fator: String(fator).replace('.', ','), ignorar: false, origem: v ? 'vinculo' : porEan ? 'ean' : null,
          }
        })
        novas.push({ arquivo, texto, nota, filial_id: filial ? String(filial.id) : '', entrada: hojeISO(), itens, ja: !!ja, enviando: false, msg: null })
      } catch (e) {
        setErro(`${arquivo.name}: ${(e as Error).message}`)
      }
    }
    setNotas((n) => [...n, ...novas])
  }

  function mudarItem(ni: number, ii: number, patch: Partial<LinhaItem>) {
    setNotas((ns) => ns.map((n, i) => (i !== ni ? n : { ...n, itens: n.itens.map((it, j) => (j === ii ? { ...it, ...patch } : it)) })))
  }
  function mudarNota(ni: number, patch: Partial<Preparada>) {
    setNotas((ns) => ns.map((n, i) => (i === ni ? { ...n, ...patch } : n)))
  }

  async function lancar(ni: number) {
    const n = notas[ni]
    if (simulando) { mudarNota(ni, { msg: { tipo: 'erro', texto: 'Modo "Ver como": nada é gravado.' } }); return }
    if (!n.filial_id) { mudarNota(ni, { msg: { tipo: 'erro', texto: 'Escolha a filial que recebeu a nota.' } }); return }
    const validos = n.itens.filter((i) => !i.ignorar)
    if (validos.length === 0) { mudarNota(ni, { msg: { tipo: 'erro', texto: 'Nenhum item de HORT nesta nota.' } }); return }
    if (validos.some((i) => !i.produto_id)) { mudarNota(ni, { msg: { tipo: 'erro', texto: 'Ligue todos os itens a um produto (ou marque "não é HORT").' } }); return }
    for (const i of validos) { const f = numero(i.fator); if (Number.isNaN(f) || f <= 0) { mudarNota(ni, { msg: { tipo: 'erro', texto: `Fator inválido em ${i.descricao}.` } }); return } }
    mudarNota(ni, { enviando: true, msg: null })
    const caminho = `xml/${n.nota.chave || crypto.randomUUID()}.xml`
    const up = await supabase.storage.from('hort-notas').upload(caminho, new Blob([n.texto], { type: 'text/xml' }), { contentType: 'text/xml' })
    if (up.error && !/exist|duplicate/i.test(up.error.message)) { mudarNota(ni, { enviando: false, msg: { tipo: 'erro', texto: 'Não foi possível guardar o XML.' } }); return }
    const { error } = await supabase.rpc('hort_lancar_nota', {
      p_nota: {
        filial_id: Number(n.filial_id), origem: 'xml', chave: n.nota.chave || null, numero: n.nota.numero, serie: n.nota.serie,
        emissao: n.nota.emissao, entrada: n.entrada, valor_total: n.nota.valorTotal, arquivo_path: caminho,
        fornecedor: { documento: n.nota.emitente.documento, nome: n.nota.emitente.nome, tipo: 'empresa', inscricao: n.nota.emitente.inscricao },
        itens: validos.map((i) => ({ produto_id: i.produto_id, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, quantidade_nota: i.quantidade, fator: numero(i.fator), valor_total: i.valorTotal })),
      },
    })
    if (error) { mudarNota(ni, { enviando: false, msg: { tipo: 'erro', texto: nomeErro(error.message) } }); return }
    mudarNota(ni, { enviando: false, ja: true, msg: { tipo: 'ok', texto: `Nota ${n.nota.numero} lançada. O estoque e o custo médio já foram atualizados.` } })
  }

  const aberta = ligando ? notas[ligando.nota]?.itens[ligando.item] : null

  return (
    <>
      <label className="cartao" style={{ alignItems: 'center', textAlign: 'center', cursor: 'pointer', borderStyle: 'dashed', borderWidth: 2 }}>
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M12 17v-6M9 14l3-3 3 3" /></svg>
        <strong>Escolher XML da NF-e</strong>
        <span className="kpi-nota">Pode escolher vários de uma vez</span>
        <input type="file" accept=".xml,text/xml,application/xml" multiple className="sr-only" onChange={(e) => { abrirArquivos(e.target.files); e.target.value = '' }} />
      </label>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}

      {notas.map((n, ni) => {
        const validos = n.itens.filter((i) => !i.ignorar)
        const faltam = validos.filter((i) => !i.produto_id).length
        return (
          <section key={ni} className="cartao" style={{ gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'grid', gap: 2 }}>
                <h3>NF {n.nota.numero}{n.nota.serie ? `-${n.nota.serie}` : ''} · {n.nota.emitente.nome}</h3>
                <span className="kpi-nota">Emissão {dataBR(n.nota.emissao)} · {brl(n.nota.valorTotal)} · {n.nota.itens.length} item(ns) · {n.arquivo.name}</span>
                {n.nota.chave && <span className="kpi-nota" style={{ wordBreak: 'break-all' }}>Chave {n.nota.chave}</span>}
              </div>
              <button type="button" className="botao-sec" onClick={() => setNotas((ns) => ns.filter((_, i) => i !== ni))}>Tirar da lista</button>
            </div>
            {n.ja && !n.msg && <div className="aviso aviso-erro">Esta nota já foi lançada antes.</div>}
            <div className="form-linha">
              <div className="campo"><label htmlFor={`f-${ni}`}>Filial que recebeu</label>
                <SeletorFilial id={`f-${ni}`} filiais={filiais} valor={n.filial_id} mudar={(v) => mudarNota(ni, { filial_id: v })} />
                {!n.filial_id && <small>O CNPJ do destinatário ({n.nota.destDocumento ?? '—'}) não bate com nenhuma filial cadastrada. Escolha a filial.</small>}</div>
              <div className="campo curto"><label htmlFor={`e-${ni}`}>Data de entrada</label>
                <input id={`e-${ni}`} type="date" value={n.entrada} max={hojeISO()} onChange={(e) => mudarNota(ni, { entrada: e.target.value })} /></div>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {n.itens.map((it, ii) => {
                const p = it.produto_id ? porId[it.produto_id] : undefined
                const precisaFator = p && !mesmaMedida(it.unidade, p.unidade)
                const f = numero(it.fator)
                const qtdFinal = Number.isNaN(f) ? 0 : it.quantidade * f
                return (
                  <li key={ii} className={`linha-tom ${it.ignorar ? '' : p ? 'tom-ok' : 'tom-espera'}`} style={{ opacity: it.ignorar ? 0.55 : 1 }}>
                    {p ? <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={44} /> : <span style={{ width: 44, height: 44, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--cartao-3)', fontSize: 20 }}>?</span>}
                    <div style={{ display: 'grid', gap: 2, flex: '1 1 240px', minWidth: 0 }}>
                      <strong style={{ fontSize: 14 }}>{it.descricao}</strong>
                      <span className="kpi-nota">cód. fornecedor {it.codigo || '—'} · {it.quantidade.toLocaleString('pt-BR')} {it.unidade} · {brl(it.valorTotal)}</span>
                      {it.ignorar ? <span className="kpi-nota">não é HORT · não entra no estoque</span>
                        : p ? <span className="tom-texto">→ {nomeProduto(p)} · entra {qtd(qtdFinal, p.unidade)}{qtdFinal > 0 ? ` · custo ${brl(it.valorTotal / qtdFinal)}/${UNIDADE[p.unidade]}` : ''}{it.origem === 'ean' ? ' · achado pelo código de barras' : it.origem === 'vinculo' ? ' · ligado antes' : ''}</span>
                        : <span className="tom-texto">⏳ ligue a um produto do HORT</span>}
                    </div>
                    {!it.ignorar && precisaFator && (
                      <div className="campo curto" style={{ maxWidth: 170 }}>
                        <label htmlFor={`fa-${ni}-${ii}`}>1 {it.unidade} = quantos {UNIDADE[p!.unidade]}?</label>
                        <input id={`fa-${ni}-${ii}`} inputMode="decimal" value={it.fator} onChange={(e) => mudarItem(ni, ii, { fator: e.target.value })} />
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {!it.ignorar && <button type="button" className="botao-sec" onClick={() => setLigando({ nota: ni, item: ii })}>{p ? 'Trocar produto' : 'Ligar produto'}</button>}
                      <button type="button" className="botao-sec" onClick={() => mudarItem(ni, ii, { ignorar: !it.ignorar })}>{it.ignorar ? 'É HORT' : 'Não é HORT'}</button>
                    </div>
                  </li>
                )
              })}
            </ul>
            {n.msg && <div className={`aviso ${n.msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{n.msg.texto}</div>}
            {!(n.ja && n.msg?.tipo === 'ok') && (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="botao" disabled={n.enviando || n.ja} onClick={() => lancar(ni)}>{n.enviando ? 'Lançando…' : 'Lançar nota'}</button>
                <span className="kpi-nota">{validos.length} item(ns) de HORT{faltam ? ` · faltam ${faltam} para ligar` : ''}</span>
              </div>
            )}
          </section>
        )
      })}

      {ligando && aberta && (
        <EscolherProduto produtos={produtos} titulo={`Na nota: ${aberta.descricao} (${aberta.unidade})`} fechar={() => setLigando(null)}
          escolher={(p) => {
            const fator = mesmaMedida(aberta.unidade, p.unidade) ? '1' : aberta.fator
            mudarItem(ligando.nota, ligando.item, { produto_id: p.id, origem: 'manual', fator })
            setLigando(null)
          }} />
      )}
    </>
  )
}

// ---------- Nota de produtor rural (manual) ----------
interface ItemManual { produto_id: number; quantidade: string; valor: string }
function LancarManual({ filiais, produtos, simulando }: { filiais: Filial[]; produtos: Produto[]; simulando: boolean }) {
  const vazio = { nome: '', documento: '', inscricao: '', numero: '', serie: '', emissao: hojeISO(), entrada: hojeISO(), filial_id: '', observacao: '' }
  const [f, setF] = useState(vazio)
  const [itens, setItens] = useState<ItemManual[]>([])
  const [foto, setFoto] = useState<{ blob: Blob; previa: string } | null>(null)
  const [escolhendo, setEscolhendo] = useState(false)
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])
  const total = itens.reduce((s, i) => s + (Number.isNaN(numero(i.valor || '0')) ? 0 : numero(i.valor || '0')), 0)

  async function lancar() {
    setMsg(null)
    if (simulando) { setMsg({ tipo: 'erro', texto: 'Modo "Ver como": nada é gravado.' }); return }
    const doc = soDigitos(f.documento)
    if (f.nome.trim().length < 3) { setMsg({ tipo: 'erro', texto: 'Informe o nome do produtor.' }); return }
    if (!(doc.length === 11 ? cpfValido(doc) : cnpjValido(doc))) { setMsg({ tipo: 'erro', texto: 'CPF ou CNPJ do produtor inválido.' }); return }
    if (!f.numero.trim()) { setMsg({ tipo: 'erro', texto: 'O número da nota do produtor é obrigatório.' }); return }
    if (!f.filial_id) { setMsg({ tipo: 'erro', texto: 'Escolha a filial que recebeu.' }); return }
    if (itens.length === 0) { setMsg({ tipo: 'erro', texto: 'Adicione os produtos da nota.' }); return }
    for (const i of itens) {
      const q = numero(i.quantidade), v = numero(i.valor || '0')
      if (Number.isNaN(q) || q <= 0) { setMsg({ tipo: 'erro', texto: `Quantidade inválida em ${nomeProduto(porId[i.produto_id])}.` }); return }
      if (Number.isNaN(v) || v < 0) { setMsg({ tipo: 'erro', texto: `Valor inválido em ${nomeProduto(porId[i.produto_id])}.` }); return }
    }
    setEnviando(true)
    let arquivo_path: string | null = null
    if (foto) {
      arquivo_path = `manual/${crypto.randomUUID()}.webp`
      const up = await supabase.storage.from('hort-notas').upload(arquivo_path, foto.blob, { contentType: 'image/webp' })
      if (up.error) { setEnviando(false); setMsg({ tipo: 'erro', texto: 'Não foi possível guardar a foto da nota.' }); return }
    }
    const { error } = await supabase.rpc('hort_lancar_nota', {
      p_nota: {
        filial_id: Number(f.filial_id), origem: 'manual', chave: null, numero: f.numero.trim(), serie: f.serie.trim(), emissao: f.emissao, entrada: f.entrada,
        valor_total: total, arquivo_path, observacao: f.observacao,
        fornecedor: { documento: doc, nome: f.nome.trim(), tipo: 'produtor', inscricao: f.inscricao },
        itens: itens.map((i) => ({ produto_id: i.produto_id, codigo: null, descricao: nomeProduto(porId[i.produto_id]), unidade: UNIDADE[porId[i.produto_id]?.unidade ?? 'kg'], quantidade_nota: numero(i.quantidade), fator: 1, valor_total: numero(i.valor || '0') })),
      },
    })
    setEnviando(false)
    if (error) { setMsg({ tipo: 'erro', texto: nomeErro(error.message) }); return }
    setMsg({ tipo: 'ok', texto: `Nota ${f.numero} de ${f.nome} lançada. O estoque já foi atualizado.` })
    setF({ ...vazio, filial_id: f.filial_id }); setItens([]); setFoto(null)
  }

  return (
    <div className="cartao form">
      <h3>Nota de produtor rural</h3>
      <div className="form-linha">
        <div className="campo"><label htmlFor="m-nome">Produtor</label><input id="m-nome" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="m-doc">CPF ou CNPJ</label><input id="m-doc" inputMode="numeric" value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="m-ie">Inscrição de produtor (opcional)</label><input id="m-ie" value={f.inscricao} onChange={(e) => setF({ ...f, inscricao: e.target.value })} /></div>
      </div>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor="m-num">Nº da nota</label><input id="m-num" value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="m-serie">Série (opcional)</label><input id="m-serie" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="m-emi">Emissão</label><input id="m-emi" type="date" value={f.emissao} max={hojeISO()} onChange={(e) => setF({ ...f, emissao: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="m-ent">Entrada</label><input id="m-ent" type="date" value={f.entrada} max={hojeISO()} onChange={(e) => setF({ ...f, entrada: e.target.value })} /></div>
        <div className="campo"><label htmlFor="m-fil">Filial que recebeu</label><SeletorFilial id="m-fil" filiais={filiais} valor={f.filial_id} mudar={(v) => setF({ ...f, filial_id: v })} /></div>
      </div>

      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {itens.map((i, k) => {
          const p = porId[i.produto_id]
          return (
            <li key={k} className="linha-tom tom-ok">
              {p && <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={44} />}
              <strong style={{ flex: '1 1 180px', fontSize: 14 }}>{nomeProduto(p)}</strong>
              <div className="campo curto" style={{ maxWidth: 130 }}><label htmlFor={`mq-${k}`}>Quantidade ({UNIDADE[p?.unidade ?? 'kg']})</label>
                <input id={`mq-${k}`} inputMode="decimal" value={i.quantidade} onChange={(e) => setItens(itens.map((x, j) => (j === k ? { ...x, quantidade: e.target.value } : x)))} /></div>
              <div className="campo curto" style={{ maxWidth: 140 }}><label htmlFor={`mv-${k}`}>Valor total (R$)</label>
                <input id={`mv-${k}`} inputMode="decimal" value={i.valor} onChange={(e) => setItens(itens.map((x, j) => (j === k ? { ...x, valor: e.target.value } : x)))} /></div>
              <button type="button" aria-label="Tirar item" className="botao-sec" onClick={() => setItens(itens.filter((_, j) => j !== k))}>×</button>
            </li>
          )
        })}
      </ul>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className="botao-sec" onClick={() => setEscolhendo(true)}>+ Adicionar produto</button>
        <span className="kpi-nota">Total da nota: <strong>{brl(total)}</strong></span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {foto && <img src={foto.previa} alt="Foto da nota" style={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 12 }} />}
        <label className="botao-sec" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', height: 48 }}>
          📷 {foto ? 'Trocar foto da nota' : 'Foto da nota (opcional)'}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => { const a = e.target.files?.[0]; if (a) { const b = await reduzirFoto(a); setFoto({ blob: b, previa: URL.createObjectURL(b) }) } }} />
        </label>
        {foto && <button type="button" className="botao-sec" onClick={() => setFoto(null)}>Remover foto</button>}
      </div>
      <div className="campo"><label htmlFor="m-obs">Observação (opcional)</label><input id="m-obs" value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} /></div>
      {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
      <div><button type="button" className="botao" disabled={enviando} onClick={lancar}>{enviando ? 'Lançando…' : 'Lançar nota do produtor'}</button></div>

      {escolhendo && (
        <EscolherProduto produtos={produtos} titulo="Produto da nota do produtor" fechar={() => setEscolhendo(false)}
          escolher={(p) => { setItens([...itens, { produto_id: p.id, quantidade: '', valor: '' }]); setEscolhendo(false) }} />
      )}
    </div>
  )
}

// ---------- Notas lançadas ----------
interface Nota { id: number; filial_id: number; origem: string; chave: string | null; numero: string; serie: string | null; emissao: string; entrada: string; valor_total: number; arquivo_path: string | null; observacao: string | null; lancado_nome: string; lancado_em: string; hort_fornecedores: { nome: string; documento: string; tipo: string } | null }
interface Entrada { nota_id: number; produto_id: number; quantidade: number; custo_unit: number; item_descricao: string | null; item_quantidade: number | null; item_unidade: string | null }

function NotasLancadas({ produtos }: { produtos: Produto[] }) {
  const [dias, setDias] = useState(30)
  const [notas, setNotas] = useState<Nota[]>([])
  const [itens, setItens] = useState<Entrada[]>([])
  const [filiais, setFiliais] = useState<Record<number, string>>({})
  const [aberta, setAberta] = useState<number | null>(null)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  useEffect(() => {
    const desde = diasAtras(dias - 1)
    Promise.all([
      supabase.from('hort_notas').select('*, hort_fornecedores(nome, documento, tipo)').gte('entrada', desde).order('lancado_em', { ascending: false }),
      supabase.from('filiais').select('id, codigo, nome'),
    ]).then(async ([n, f]) => {
      const lista = (n.data as Nota[]) ?? []
      setNotas(lista)
      setFiliais(Object.fromEntries(((f.data as { id: number; codigo: string; nome: string }[]) ?? []).map((x) => [x.id, `${x.codigo} · ${x.nome}`])))
      if (lista.length) {
        const { data } = await supabase.from('hort_entradas').select('nota_id, produto_id, quantidade, custo_unit, item_descricao, item_quantidade, item_unidade').in('nota_id', lista.map((x) => x.id))
        setItens((data as Entrada[]) ?? [])
      } else setItens([])
    })
  }, [dias])

  async function verArquivo(n: Nota) {
    if (!n.arquivo_path) return
    const { data } = await supabase.storage.from('hort-notas').createSignedUrl(n.arquivo_path, 600)
    if (data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener')
  }

  return (
    <>
      <div style={{ display: 'flex', gap: 8 }}>
        {[7, 30, 90].map((d) => <button key={d} type="button" className={`nivel-btn${dias === d ? ' ativo' : ''}`} onClick={() => setDias(d)}>{d} dias</button>)}
      </div>
      {notas.length === 0 && <p className="kpi-nota">Nenhuma nota lançada nos últimos {dias} dias.</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {notas.map((n) => {
          const seus = itens.filter((i) => i.nota_id === n.id)
          return (
            <li key={n.id} className="linha-tom tom-ok" style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className={`etiqueta ${n.origem === 'xml' ? 'ativo' : 'pendente'}`}>{n.origem === 'xml' ? 'NF-e (XML)' : 'Produtor rural'}</span>
                <div style={{ display: 'grid', gap: 2, flex: '1 1 260px' }}>
                  <strong>NF {n.numero}{n.serie ? `-${n.serie}` : ''} · {n.hort_fornecedores?.nome ?? '—'}</strong>
                  <span className="kpi-nota">{filiais[n.filial_id] ?? ''} · entrada {dataBR(n.entrada)} · {brl(Number(n.valor_total))} · {seus.length} item(ns)</span>
                  <span className="tom-texto">✔ lançada por {n.lancado_nome.split(' ')[0]} em {hora(n.lancado_em)}</span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="botao-sec" onClick={() => setAberta(aberta === n.id ? null : n.id)}>{aberta === n.id ? 'Fechar' : 'Itens'}</button>
                  {n.arquivo_path && <button type="button" className="botao-sec" onClick={() => verArquivo(n)}>{n.origem === 'xml' ? 'Ver XML' : 'Ver foto'}</button>}
                </div>
              </div>
              {aberta === n.id && (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                  {seus.map((i, k) => {
                    const p = porId[i.produto_id]
                    return (
                      <li key={k} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        {p && <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={32} />}
                        <span style={{ flex: '1 1 220px', fontSize: 14 }}><strong>{qtd(Number(i.quantidade), p?.unidade ?? 'kg')}</strong> · {nomeProduto(p)} <span className="kpi-nota">· {brl(Number(i.custo_unit))}/{UNIDADE[p?.unidade ?? 'kg']}{i.item_descricao && i.item_descricao !== nomeProduto(p) ? ` · na nota: ${i.item_descricao} (${Number(i.item_quantidade).toLocaleString('pt-BR')} ${i.item_unidade ?? ''})` : ''}</span></span>
                      </li>
                    )
                  })}
                  {n.observacao && <li className="kpi-nota">Obs.: {n.observacao}</li>}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}
