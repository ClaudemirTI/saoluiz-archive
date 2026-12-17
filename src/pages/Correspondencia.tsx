import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { brl } from '../hort/comum'
import { BotaoLerCodigo } from '../ti/LeitorCodigo'

// Correspondência: a loja manda NF-e e malote ao CD (com motorista); o CD confere se bateu.
interface Filial { id: number; codigo: string; nome: string }
interface Envio {
  id: number; filial_id: number; motorista_id: number | null; motorista_nome: string | null; status: 'aberto' | 'enviado' | 'conferido' | 'divergente'
  observacao: string | null; criado_nome: string | null; criado_em: string; enviado_em: string | null; conferido_nome: string | null; conferido_em: string | null; obs_conferencia: string | null
  corr_notas?: { count: number }[]; corr_malotes?: { count: number }[]
}
interface Nota { id: number; envio_id: number; chave: string; uf: string | null; emissao: string | null; cnpj: string | null; serie: number | null; numero: number | null; fornecedor_nome: string | null; origem: 'loja' | 'cd'; conferencia: 'ok' | 'faltou' | 'a_mais' | null }
interface Malote { id: number; envio_id: number; data_movimento: string; lacre: string; lacre_conferido: string | null; conferencia: 'ok' | 'divergente' | 'faltou' | null }
interface Cheque { id: number; malote_id: number; numero: string; valor: number; conferencia: 'ok' | 'faltou' | null }

const STATUS: Record<Envio['status'], { nome: string; tom: string }> = {
  aberto: { nome: '✏️ Em montagem', tom: '' }, enviado: { nome: '🚚 A caminho do CD', tom: 'tom-espera' },
  conferido: { nome: '✔ Conferido', tom: 'tom-ok' }, divergente: { nome: '⚠️ Com divergência', tom: 'tom-recusa' },
}
const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const dataBR = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR')
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
const ontemISO = () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
const cnpjFmt = (c: string | null) => (c && c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c ?? '')
const numeroBR = (s: string) => { const v = Number(String(s).replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(v) ? v : NaN }

// chave de acesso: 44 números + dígito verificador (módulo 11)
export function lerChave(texto: string): { chave: string } | { erro: string } {
  const so = texto.replace(/\s/g, '')
  const achada = so.match(/\d{44}/)?.[0]
  if (!achada) return { erro: 'Não encontrei a chave de 44 números. Leia o código de barras da DANFE ou digite a chave.' }
  let soma = 0, peso = 2
  for (let i = 42; i >= 0; i--) { soma += Number(achada[i]) * peso; peso = peso === 9 ? 2 : peso + 1 }
  const resto = soma % 11, dv = resto < 2 ? 0 : 11 - resto
  if (dv !== Number(achada[43])) return { erro: 'Chave inválida (dígito verificador não confere). Confira os números.' }
  return { chave: achada }
}
const nomeNota = (n: Nota) => `NF ${n.numero ?? '?'}${n.serie ? ` · série ${n.serie}` : ''}`
const fornecedor = (n: Nota) => n.fornecedor_nome ?? `CNPJ ${cnpjFmt(n.cnpj)}`

async function carregarItens(envio: number) {
  const [n, m] = await Promise.all([
    supabase.from('corr_notas').select('*').eq('envio_id', envio).order('id'),
    supabase.from('corr_malotes').select('*').eq('envio_id', envio).order('id'),
  ])
  const malotes = (m.data as Malote[]) ?? []
  const c = malotes.length ? await supabase.from('corr_cheques').select('*').in('malote_id', malotes.map((x) => x.id)).order('id') : { data: [] }
  return { notas: (n.data as Nota[]) ?? [], malotes, cheques: (c.data as Cheque[]) ?? [] }
}

export default function Correspondencia() {
  const { nivel, minhasFiliais } = useAuth()
  const [busca, setBusca] = useSearchParams()
  const gerenciar = nivel('correspondencia') === 'gerenciar'
  const lancar = nivel('correspondencia') === 'lancar' || gerenciar
  const [aba, setAba] = useState<'conferencia' | 'envios'>(gerenciar ? 'conferencia' : 'envios')
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [minhas, setMinhas] = useState<number[]>([])
  const [aberto, setAberto] = useState<number | null>(busca.get('envio') ? Number(busca.get('envio')) : null)

  useEffect(() => {
    supabase.from('filiais').select('id, codigo, nome').order('codigo').then(({ data }) => setFiliais((data as Filial[]) ?? []))
    minhasFiliais().then(setMinhas)
  }, [])
  const nomeFilial = (id: number) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : '—' }
  const abrir = (id: number | null) => { setAberto(id); const b = new URLSearchParams(busca); if (id) b.set('envio', String(id)); else b.delete('envio'); setBusca(b, { replace: true }) }

  return (
    <>
      <header className="cabecalho">
        <span>Loja · NF-e e malote para o CD</span>
        <h1>Correspondência</h1>
      </header>
      {aberto ? (
        <EnvioAberto id={aberto} gerenciar={gerenciar} nomeFilial={nomeFilial} voltar={() => abrir(null)} />
      ) : (
        <>
          {gerenciar && (
            <div className="abas" role="tablist">
              <button type="button" role="tab" aria-selected={aba === 'conferencia'} className={`aba${aba === 'conferencia' ? ' ativo' : ''}`} onClick={() => setAba('conferencia')}>🏭 Conferência do CD</button>
              <button type="button" role="tab" aria-selected={aba === 'envios'} className={`aba${aba === 'envios' ? ' ativo' : ''}`} onClick={() => setAba('envios')}>🏪 Envios das lojas</button>
            </div>
          )}
          {aba === 'conferencia' && gerenciar
            ? <ListaEnvios titulo="🚚 A caminho do CD" filtro={['enviado']} vazio="Nenhuma correspondência a caminho." nomeFilial={nomeFilial} abrir={abrir} />
            : <Envios lancar={lancar} filiais={filiais.filter((f) => gerenciar || minhas.includes(f.id))} nomeFilial={nomeFilial} abrir={abrir} />}
          <ListaEnvios titulo="Últimos conferidos" filtro={['conferido', 'divergente']} vazio="Nenhum envio conferido ainda." nomeFilial={nomeFilial} abrir={abrir} />
        </>
      )}
    </>
  )
}

function ListaEnvios({ titulo, filtro, vazio, nomeFilial, abrir, filial }: { titulo: string; filtro: Envio['status'][]; vazio: string; nomeFilial: (id: number) => string; abrir: (id: number) => void; filial?: number }) {
  const [lista, setLista] = useState<Envio[] | null>(null)
  useEffect(() => {
    let q = supabase.from('corr_envios').select('*, corr_notas(count), corr_malotes(count)').in('status', filtro).order('criado_em', { ascending: false }).limit(30)
    if (filial) q = q.eq('filial_id', filial)
    q.then(({ data }) => setLista((data as Envio[]) ?? []))
  }, [filial, filtro.join()])
  return (
    <section className="cartao" style={{ gap: 10 }}>
      <h3 style={{ margin: 0 }}>{titulo}{lista ? ` · ${lista.length}` : ''}</h3>
      {lista === null ? <p className="kpi-nota">Carregando…</p> : lista.length === 0 ? <p className="kpi-nota">{vazio}</p> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
          {lista.map((e) => (
            <li key={e.id}>
              <button type="button" className={`linha-tom ${STATUS[e.status].tom}`} onClick={() => abrir(e.id)} style={{ width: '100%', textAlign: 'left', cursor: 'pointer', border: 'none', display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', font: 'inherit', color: 'inherit' }}>
                <span>
                  <strong>Nº {e.id} · {nomeFilial(e.filial_id)}</strong><br />
                  <span className="kpi-nota">{e.corr_notas?.[0]?.count ?? 0} NF-e · {e.corr_malotes?.[0]?.count ?? 0} malote(s){e.motorista_nome ? ` · 🚚 ${e.motorista_nome}` : ''} · {quando(e.enviado_em ?? e.criado_em)}</span>
                </span>
                <span style={{ fontWeight: 700 }}>{STATUS[e.status].nome} →</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Envios({ lancar, filiais, nomeFilial, abrir }: { lancar: boolean; filiais: Filial[]; nomeFilial: (id: number) => string; abrir: (id: number) => void }) {
  const { simulando } = useAuth()
  const [filial, setFilial] = useState<number | ''>('')
  const [erro, setErro] = useState('')
  useEffect(() => { if (filiais.length === 1) setFilial(filiais[0].id) }, [filiais.length])

  async function novo() {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!filial) { setErro('Escolha a loja.'); return }
    const { data, error } = await supabase.from('corr_envios').insert({ filial_id: filial }).select('id').single()
    if (error || !data) { setErro('Não foi possível abrir o envio.'); return }
    abrir((data as { id: number }).id)
  }
  return (
    <>
      {lancar && (
        <section className="cartao form" style={{ gap: 10 }}>
          <h3 style={{ margin: 0 }}>📦 Novo envio para o CD</h3>
          <div className="form-linha" style={{ alignItems: 'end' }}>
            {filiais.length !== 1 && (
              <div className="campo"><label htmlFor="corr-filial">Loja</label>
                <select id="corr-filial" value={filial} onChange={(e) => setFilial(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Escolha…</option>
                  {filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
                </select></div>
            )}
            <button type="button" className="botao" onClick={novo}>+ Abrir envio{filiais.length === 1 ? ` · ${nomeFilial(filiais[0].id)}` : ''}</button>
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
        </section>
      )}
      <ListaEnvios titulo="✏️ Em montagem" filtro={['aberto']} vazio="Nenhum envio em montagem." nomeFilial={nomeFilial} abrir={abrir} filial={filial || undefined} />
      <ListaEnvios titulo="🚚 A caminho do CD" filtro={['enviado']} vazio="Nada a caminho." nomeFilial={nomeFilial} abrir={abrir} filial={filial || undefined} />
    </>
  )
}

// Abre um envio: monta (loja), confere (CD) ou mostra o resultado
function EnvioAberto({ id, gerenciar, nomeFilial, voltar }: { id: number; gerenciar: boolean; nomeFilial: (id: number) => string; voltar: () => void }) {
  const { nivel, simulando } = useAuth()
  const [envio, setEnvio] = useState<Envio | null>(null)
  const [itens, setItens] = useState<{ notas: Nota[]; malotes: Malote[]; cheques: Cheque[] } | null>(null)
  const [nao, setNao] = useState(false)
  async function recarregar() {
    const { data } = await supabase.from('corr_envios').select('*').eq('id', id).maybeSingle()
    if (!data) { setNao(true); return }
    setEnvio(data as Envio); setItens(await carregarItens(id))
  }
  useEffect(() => { recarregar() }, [id])
  if (nao) return <div className="cartao"><p>Envio não encontrado ou sem acesso.</p><button type="button" className="botao-sec" onClick={voltar}>← Voltar</button></div>
  if (!envio || !itens) return <p className="kpi-nota">Carregando…</p>
  const podeMontar = envio.status === 'aberto' && nivel('correspondencia') !== 'ver' && !simulando
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="botao-sec" onClick={voltar}>← Voltar</button>
        <h2 style={{ margin: 0 }}>Envio nº {envio.id} · {nomeFilial(envio.filial_id)}</h2>
        <span className={`linha-tom ${STATUS[envio.status].tom}`} style={{ padding: '4px 10px', fontWeight: 700 }}>{STATUS[envio.status].nome}</span>
      </div>
      {podeMontar ? <Montar envio={envio} itens={itens} recarregar={recarregar} voltar={voltar} />
        : envio.status === 'enviado' && gerenciar ? <Conferir envio={envio} itens={itens} recarregar={recarregar} />
          : <Resultado envio={envio} itens={itens} />}
    </>
  )
}

function Montar({ envio, itens, recarregar, voltar }: { envio: Envio; itens: { notas: Nota[]; malotes: Malote[]; cheques: Cheque[] }; recarregar: () => void; voltar: () => void }) {
  const [motoristas, setMotoristas] = useState<{ id: number; nome: string }[]>([])
  const [novoMot, setNovoMot] = useState('')
  const [addMot, setAddMot] = useState(false)
  const [digitada, setDigitada] = useState('')
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'erro'; txt: string } | null>(null)
  const [mal, setMal] = useState({ data: ontemISO(), lacre: '' })
  const [cheque, setCheque] = useState<Record<number, { numero: string; valor: string }>>({})
  const [enviando, setEnviando] = useState(false)
  const carregarMot = () => supabase.rpc('corr_motoristas').then(({ data }) => setMotoristas((data as { id: number; nome: string }[]) ?? []))
  useEffect(() => { carregarMot() }, [])

  async function escolherMotorista(idM: number | null) {
    await supabase.from('corr_envios').update({ motorista_id: idM }).eq('id', envio.id); recarregar()
  }
  async function salvarMotorista() {
    const { data, error } = await supabase.rpc('corr_novo_motorista', { p_nome: novoMot })
    if (error) { setAviso({ tom: 'erro', txt: 'Informe o nome completo do motorista.' }); return }
    setNovoMot(''); setAddMot(false); await carregarMot(); escolherMotorista(data as number)
  }
  async function addNota(texto: string) {
    const r = lerChave(texto)
    if ('erro' in r) { setAviso({ tom: 'erro', txt: r.erro }); return }
    if (itens.notas.some((n) => n.chave === r.chave)) { setAviso({ tom: 'erro', txt: 'Esta nota já está no envio.' }); return }
    const { data, error } = await supabase.from('corr_notas').insert({ envio_id: envio.id, chave: r.chave }).select('*').single()
    if (error) { setAviso({ tom: 'erro', txt: error.message.includes('já foi lançada') ? `Esta nota ${error.message.replace(/^.*(já foi lançada.*)$/, '$1')}.` : 'Não foi possível adicionar a nota.' }); return }
    const n = data as Nota
    setAviso({ tom: 'ok', txt: `✔ ${nomeNota(n)} · ${fornecedor(n)} adicionada` }); setDigitada(''); recarregar()
  }
  async function remover(tabela: 'corr_notas' | 'corr_malotes' | 'corr_cheques', idR: number) { await supabase.from(tabela).delete().eq('id', idR); recarregar() }
  async function addMalote() {
    if (!mal.data || !mal.lacre.trim()) { setAviso({ tom: 'erro', txt: 'Informe o dia do movimento e o nº do lacre.' }); return }
    const { error } = await supabase.from('corr_malotes').insert({ envio_id: envio.id, data_movimento: mal.data, lacre: mal.lacre.trim() })
    if (error) { setAviso({ tom: 'erro', txt: 'Não foi possível adicionar o malote.' }); return }
    setMal({ data: ontemISO(), lacre: '' }); setAviso(null); recarregar()
  }
  async function addCheque(malote: number) {
    const c = cheque[malote] ?? { numero: '', valor: '' }
    const v = numeroBR(c.valor)
    if (!c.numero.trim() || !(v > 0)) { setAviso({ tom: 'erro', txt: 'Informe o nº do cheque e o valor.' }); return }
    const { error } = await supabase.from('corr_cheques').insert({ malote_id: malote, numero: c.numero.trim(), valor: v })
    if (error) { setAviso({ tom: 'erro', txt: 'Não foi possível adicionar o cheque.' }); return }
    setCheque({ ...cheque, [malote]: { numero: '', valor: '' } }); setAviso(null); recarregar()
  }
  async function enviar() {
    setEnviando(true)
    const { error } = await supabase.rpc('corr_enviar', { p_envio: envio.id })
    setEnviando(false)
    if (error) { setAviso({ tom: 'erro', txt: error.message.includes('motorista') ? 'Escolha o motorista que vai levar.' : error.message.includes('adicione') ? 'Adicione pelo menos uma nota ou um malote.' : 'Não foi possível enviar.' }); return }
    recarregar()
  }
  async function excluirEnvio() {
    if (!window.confirm('Excluir este envio em montagem?')) return
    await supabase.from('corr_envios').delete().eq('id', envio.id); voltar()
  }

  return (
    <>
      <section className="cartao form" style={{ gap: 10 }}>
        <h3 style={{ margin: 0 }}>🚚 Motorista que vai levar</h3>
        <div className="form-linha" style={{ alignItems: 'end' }}>
          <div className="campo"><label htmlFor="corr-mot">Motorista</label>
            <select id="corr-mot" value={envio.motorista_id ?? ''} onChange={(e) => escolherMotorista(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Escolha…</option>
              {motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select></div>
          {!addMot && <button type="button" className="botao-sec" onClick={() => setAddMot(true)}>+ Novo motorista</button>}
        </div>
        {addMot && (
          <div className="form-linha" style={{ alignItems: 'end' }}>
            <div className="campo"><label htmlFor="corr-novo-mot">Nome do motorista</label><input id="corr-novo-mot" value={novoMot} onChange={(e) => setNovoMot(e.target.value)} placeholder="Nome completo" /></div>
            <button type="button" className="botao" onClick={salvarMotorista}>Salvar</button>
            <button type="button" className="botao-sec" onClick={() => setAddMot(false)}>Cancelar</button>
          </div>
        )}
      </section>

      <section className="cartao form" style={{ gap: 10 }}>
        <h3 style={{ margin: 0 }}>📄 NF-e · {itens.notas.length}</h3>
        <p className="kpi-nota">Leia o código de barras da DANFE (uma nota de cada vez) ou digite a chave de 44 números.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <BotaoLerCodigo texto="📷 Escanear nota" onLido={addNota} />
          <input aria-label="Chave de acesso" inputMode="numeric" value={digitada} onChange={(e) => setDigitada(e.target.value.replace(/[^\d\s]/g, ''))} placeholder="Chave de acesso (44 números)" style={{ flex: '1 1 220px', minHeight: 48 }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNota(digitada) } }} />
          <button type="button" className="botao-sec" onClick={() => addNota(digitada)} disabled={digitada.replace(/\D/g, '').length < 44}>Adicionar</button>
        </div>
        {aviso && <div className={`aviso ${aviso.tom === 'erro' ? 'aviso-erro' : 'aviso-ok'}`} role="status">{aviso.txt}</div>}
        {itens.notas.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {itens.notas.map((n) => (
              <li key={n.id} className="linha-tom" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span><strong>{nomeNota(n)}</strong> · {fornecedor(n)}<br /><span className="kpi-nota">emissão {n.emissao} · {n.uf}</span></span>
                <button type="button" className="link-linha" onClick={() => remover('corr_notas', n.id)}>remover</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao form" style={{ gap: 10 }}>
        <h3 style={{ margin: 0 }}>💼 Malote · {itens.malotes.length}</h3>
        {itens.malotes.map((m) => {
          const doMal = itens.cheques.filter((c) => c.malote_id === m.id)
          const c = cheque[m.id] ?? { numero: '', valor: '' }
          return (
            <div key={m.id} className="linha-tom" style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <strong>Movimento de {dataBR(m.data_movimento)} · lacre {m.lacre}</strong>
                <button type="button" className="link-linha" onClick={() => remover('corr_malotes', m.id)}>remover malote</button>
              </div>
              {doMal.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 2 }}>
                  {doMal.map((ch) => <li key={ch.id}>Cheque nº {ch.numero} · {brl(Number(ch.valor))} <button type="button" className="link-linha" onClick={() => remover('corr_cheques', ch.id)}>remover</button></li>)}
                  <li style={{ listStyle: 'none', marginLeft: -18 }}><strong>Total em cheques: {brl(doMal.reduce((t, x) => t + Number(x.valor), 0))}</strong></li>
                </ul>
              )}
              <div className="form-linha" style={{ alignItems: 'end' }}>
                <div className="campo curto"><label htmlFor={`ch-n-${m.id}`}>Nº do cheque</label><input id={`ch-n-${m.id}`} inputMode="numeric" value={c.numero} onChange={(e) => setCheque({ ...cheque, [m.id]: { ...c, numero: e.target.value } })} /></div>
                <div className="campo curto"><label htmlFor={`ch-v-${m.id}`}>Valor (R$)</label><input id={`ch-v-${m.id}`} inputMode="decimal" value={c.valor} onChange={(e) => setCheque({ ...cheque, [m.id]: { ...c, valor: e.target.value } })} placeholder="0,00" /></div>
                <button type="button" className="botao-sec" onClick={() => addCheque(m.id)}>+ Cheque</button>
              </div>
            </div>
          )
        })}
        <div className="form-linha" style={{ alignItems: 'end' }}>
          <div className="campo curto"><label htmlFor="mal-data">Movimento do dia</label><input id="mal-data" type="date" max={hojeISO()} value={mal.data} onChange={(e) => setMal({ ...mal, data: e.target.value })} /></div>
          <div className="campo"><label htmlFor="mal-lacre">Nº do lacre</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input id="mal-lacre" value={mal.lacre} onChange={(e) => setMal({ ...mal, lacre: e.target.value })} placeholder="Número do lacre" style={{ flex: 1 }} />
              <BotaoLerCodigo texto="📷" onLido={(t) => setMal((x) => ({ ...x, lacre: t.trim() }))} />
            </div></div>
          <button type="button" className="botao-sec" onClick={addMalote}>+ Adicionar malote</button>
        </div>
      </section>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="botao" disabled={enviando} onClick={enviar}>{enviando ? 'Enviando…' : '📤 Enviar ao CD'}</button>
        <button type="button" className="botao-sec botao-perigo" onClick={excluirEnvio}>Excluir envio</button>
      </div>
      <p className="kpi-nota">Depois de enviado, o CD recebe o aviso e o envio não pode mais ser alterado.</p>
    </>
  )
}

function Conferir({ envio, itens, recarregar }: { envio: Envio; itens: { notas: Nota[]; malotes: Malote[]; cheques: Cheque[] }; recarregar: () => void }) {
  const { simulando } = useAuth()
  const doEnvio = itens.notas.filter((n) => n.origem === 'loja')
  const [ok, setOk] = useState<Set<number>>(new Set())
  const [extras, setExtras] = useState<string[]>([])
  const [mal, setMal] = useState<Record<number, { chegou: boolean; lacre: string }>>(() => Object.fromEntries(itens.malotes.map((m) => [m.id, { chegou: true, lacre: '' }])))
  const [chOk, setChOk] = useState<Set<number>>(new Set())
  const [digitada, setDigitada] = useState('')
  const [obs, setObs] = useState('')
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'erro' | 'espera'; txt: string } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const alternar = (s: Set<number>, idX: number) => { const n = new Set(s); if (n.has(idX)) n.delete(idX); else n.add(idX); return n }

  function lida(texto: string) {
    const r = lerChave(texto)
    if ('erro' in r) { setAviso({ tom: 'erro', txt: r.erro }); return }
    const n = doEnvio.find((x) => x.chave === r.chave)
    if (n) { setOk((s) => new Set(s).add(n.id)); setAviso({ tom: 'ok', txt: `✔ ${nomeNota(n)} · ${fornecedor(n)} conferida` }) }
    else if (!extras.includes(r.chave)) { setExtras([...extras, r.chave]); setAviso({ tom: 'espera', txt: `⚠️ Esta nota (nº ${Number(r.chave.slice(25, 34))}) NÃO está no envio da loja. Marcada como "veio a mais".` }) }
    setDigitada('')
  }
  const faltam = doEnvio.filter((n) => !ok.has(n.id))
  const divMal = itens.malotes.filter((m) => !mal[m.id]?.chegou || (mal[m.id].lacre.replace(/\s/g, '').toUpperCase() !== m.lacre.replace(/\s/g, '').toUpperCase()))
  const chequesConta = itens.cheques.filter((c) => mal[c.malote_id]?.chegou)
  const faltaCh = chequesConta.filter((c) => !chOk.has(c.id))
  const tudoOk = faltam.length === 0 && extras.length === 0 && divMal.length === 0 && faltaCh.length === 0

  async function finalizar() {
    if (simulando) { setAviso({ tom: 'erro', txt: 'Modo "Ver como": nada é gravado.' }); return }
    if (!tudoOk && !window.confirm('Há divergências. Finalizar a conferência assim mesmo? A loja e o master serão avisados.')) return
    setSalvando(true)
    const { error } = await supabase.rpc('corr_conferir', {
      p_envio: envio.id, p_notas_ok: [...ok], p_extras: extras,
      p_malotes: itens.malotes.map((m) => ({ id: m.id, chegou: mal[m.id]?.chegou ?? false, lacre: mal[m.id]?.lacre ?? '' })),
      p_cheques_ok: [...chOk], p_obs: obs || null,
    })
    setSalvando(false)
    if (error) { setAviso({ tom: 'erro', txt: 'Não foi possível finalizar a conferência.' }); return }
    recarregar()
  }

  return (
    <>
      <div className="linha-tom" style={{ display: 'grid', gap: 2 }}>
        <span>🚚 Motorista: <strong>{envio.motorista_nome ?? '—'}</strong></span>
        <span className="kpi-nota">Enviado por {envio.criado_nome ?? '—'} em {envio.enviado_em ? quando(envio.enviado_em) : '—'}</span>
      </div>

      <section className="cartao form" style={{ gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>📄 NF-e · {ok.size} de {doEnvio.length} conferida(s)</h3>
          {doEnvio.length > 0 && <div className="barra fina" style={{ flex: '1 1 120px', maxWidth: 220 }}><div style={{ width: `${(ok.size / doEnvio.length) * 100}%`, background: 'var(--ok, #2f7d32)' }} /></div>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <BotaoLerCodigo texto="📷 Escanear nota" onLido={lida} />
          <input aria-label="Chave de acesso" inputMode="numeric" value={digitada} onChange={(e) => setDigitada(e.target.value.replace(/[^\d\s]/g, ''))} placeholder="Ou digite a chave (44 números)" style={{ flex: '1 1 220px', minHeight: 48 }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lida(digitada) } }} />
          <button type="button" className="botao-sec" onClick={() => lida(digitada)} disabled={digitada.replace(/\D/g, '').length < 44}>Conferir</button>
        </div>
        {aviso && <div className={`aviso ${aviso.tom === 'erro' ? 'aviso-erro' : aviso.tom === 'espera' ? 'aviso-alerta' : 'aviso-ok'}`} role="status">{aviso.txt}</div>}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
          {doEnvio.map((n) => (
            <li key={n.id}>
              <label className={`linha-tom ${ok.has(n.id) ? 'tom-ok' : ''}`} style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}>
                <input type="checkbox" checked={ok.has(n.id)} onChange={() => setOk(alternar(ok, n.id))} style={{ width: 22, height: 22 }} />
                <span><strong>{nomeNota(n)}</strong> · {fornecedor(n)}<br /><span className="kpi-nota">emissão {n.emissao}</span></span>
              </label>
            </li>
          ))}
          {extras.map((ch) => (
            <li key={ch} className="linha-tom tom-espera" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span>⚠️ <strong>Veio a mais:</strong> NF {Number(ch.slice(25, 34))} · CNPJ {cnpjFmt(ch.slice(6, 20))}</span>
              <button type="button" className="link-linha" onClick={() => setExtras(extras.filter((x) => x !== ch))}>tirar</button>
            </li>
          ))}
        </ul>
      </section>

      {itens.malotes.length > 0 && (
        <section className="cartao form" style={{ gap: 10 }}>
          <h3 style={{ margin: 0 }}>💼 Malote</h3>
          {itens.malotes.map((m) => {
            const s = mal[m.id] ?? { chegou: true, lacre: '' }
            const lacreOk = s.lacre.replace(/\s/g, '').toUpperCase() === m.lacre.replace(/\s/g, '').toUpperCase()
            const doMal = itens.cheques.filter((c) => c.malote_id === m.id)
            return (
              <div key={m.id} className={`linha-tom ${s.chegou && lacreOk ? 'tom-ok' : !s.chegou ? 'tom-recusa' : ''}`} style={{ display: 'grid', gap: 8 }}>
                <strong>Movimento de {dataBR(m.data_movimento)}</strong>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={s.chegou} onChange={(e) => setMal({ ...mal, [m.id]: { ...s, chegou: e.target.checked } })} style={{ width: 22, height: 22 }} /> O malote chegou</label>
                {s.chegou && (
                  <>
                    <div className="campo"><label htmlFor={`lc-${m.id}`}>Nº do lacre que chegou (sem olhar o da loja)</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input id={`lc-${m.id}`} value={s.lacre} onChange={(e) => setMal({ ...mal, [m.id]: { ...s, lacre: e.target.value } })} style={{ flex: 1 }} />
                        <BotaoLerCodigo texto="📷" onLido={(t) => setMal((x) => ({ ...x, [m.id]: { ...(x[m.id] ?? s), lacre: t.trim() } }))} />
                      </div></div>
                    {s.lacre.trim() && <span style={{ fontWeight: 700 }}>{lacreOk ? '✔ Lacre confere' : '⚠️ Lacre diferente do informado pela loja'}</span>}
                    {doMal.length > 0 && (
                      <div style={{ display: 'grid', gap: 4 }}>
                        <span className="kpi-nota">Cheques ({brl(doMal.reduce((t, x) => t + Number(x.valor), 0))}):</span>
                        {doMal.map((c) => (
                          <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input type="checkbox" checked={chOk.has(c.id)} onChange={() => setChOk(alternar(chOk, c.id))} style={{ width: 22, height: 22 }} /> Cheque nº {c.numero} · {brl(Number(c.valor))}
                          </label>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </section>
      )}

      <section className={`cartao ${tudoOk ? '' : ''}`} style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>{tudoOk ? '✔ Tudo bate' : '⚠️ Resumo da conferência'}</h3>
        {!tudoOk && (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {faltam.length > 0 && <li>{faltam.length} NF-e ainda não conferida(s) (vão como <strong>faltando</strong>)</li>}
            {extras.length > 0 && <li>{extras.length} NF-e a mais</li>}
            {divMal.length > 0 && <li>{divMal.length} malote(s) sem lacre conferido, com lacre diferente ou que não chegou</li>}
            {faltaCh.length > 0 && <li>{faltaCh.length} cheque(s) não marcado(s)</li>}
          </ul>
        )}
        <div className="campo"><label htmlFor="conf-obs">Observação (opcional)</label><input id="conf-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: malote chegou rasgado" /></div>
        <button type="button" className="botao" disabled={salvando} onClick={finalizar} style={{ justifySelf: 'start' }}>{salvando ? 'Finalizando…' : '✔ Finalizar conferência'}</button>
      </section>
    </>
  )
}

function Resultado({ envio, itens }: { envio: Envio; itens: { notas: Nota[]; malotes: Malote[]; cheques: Cheque[] } }) {
  const marca = (c: string | null) => c === 'ok' ? '✔' : c === 'faltou' ? '❌ faltou' : c === 'a_mais' ? '⚠️ veio a mais' : c === 'divergente' ? '⚠️ lacre diferente' : ''
  const tom = (c: string | null) => c === 'ok' ? 'tom-ok' : c ? 'tom-recusa' : ''
  const totalCheques = useMemo(() => itens.cheques.reduce((t, c) => t + Number(c.valor), 0), [itens.cheques])
  return (
    <>
      <div className="linha-tom" style={{ display: 'grid', gap: 2 }}>
        <span>🚚 Motorista: <strong>{envio.motorista_nome ?? '—'}</strong></span>
        <span className="kpi-nota">Montado por {envio.criado_nome ?? '—'}{envio.enviado_em ? ` · enviado ${quando(envio.enviado_em)}` : ''}</span>
        {envio.conferido_em && <span className="kpi-nota">Conferido por {envio.conferido_nome} em {quando(envio.conferido_em)}{envio.obs_conferencia ? ` · "${envio.obs_conferencia}"` : ''}</span>}
      </div>
      <section className="cartao" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>📄 NF-e · {itens.notas.filter((n) => n.origem === 'loja').length}</h3>
        {itens.notas.length === 0 ? <p className="kpi-nota">Sem notas.</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {itens.notas.map((n) => (
              <li key={n.id} className={`linha-tom ${tom(n.conferencia)}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span><strong>{nomeNota(n)}</strong> · {fornecedor(n)}<br /><span className="kpi-nota">emissão {n.emissao} · chave {n.chave}</span></span>
                <strong>{marca(n.conferencia)}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
      {itens.malotes.length > 0 && (
        <section className="cartao" style={{ gap: 8 }}>
          <h3 style={{ margin: 0 }}>💼 Malote{totalCheques > 0 ? ` · cheques ${brl(totalCheques)}` : ''}</h3>
          {itens.malotes.map((m) => (
            <div key={m.id} className={`linha-tom ${tom(m.conferencia)}`} style={{ display: 'grid', gap: 4 }}>
              <span><strong>Movimento de {dataBR(m.data_movimento)}</strong> · lacre {m.lacre}{m.lacre_conferido && m.lacre_conferido !== m.lacre ? ` · chegou com ${m.lacre_conferido}` : ''} <strong>{marca(m.conferencia)}</strong></span>
              {itens.cheques.filter((c) => c.malote_id === m.id).map((c) => <span key={c.id}>Cheque nº {c.numero} · {brl(Number(c.valor))} {marca(c.conferencia)}</span>)}
            </div>
          ))}
        </section>
      )}
    </>
  )
}
