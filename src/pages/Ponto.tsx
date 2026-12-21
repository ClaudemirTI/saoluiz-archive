import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { lerAFD, type AFDLido } from '../ponto/afd'
import { avaliarDia, min, duracao, type DiaPonto, type EscalaColab } from '../ponto/regras'
import { linhasDoPdf } from '../rh/relatoriosFolha'

// ⏱️ Relógio de Ponto: batidas dos relógios (arquivos AFD), ligadas ao colaborador do RH, com os alertas da escala.
// Quem vê: RH, DP, diretoria e master. Ligar pessoas, importar e mudar relógio: quem gerencia.

interface Filial { id: number; codigo: string; nome: string; cnpj: string | null }
interface Relogio { id: number; numero_serie: string; cnpj: string | null; razao_social: string | null; formato: string; nome: string | null; filial_id: number | null; ultimo_nsr: number; arquivo_gerado_em: string | null; ultima_coleta: string | null }
interface Pessoa { id: number; tipo: 'pis' | 'cpf'; numero: string; nome_relogio: string | null; colaborador_id: number | null; vinculo: string | null; ultimo_relogio_id: number | null; ultima_batida: string | null }
interface Colab extends EscalaColab { id: number; nome: string; filial_id: number | null; cargo: string | null; setor: string | null; turno: string | null; ativo: boolean }
interface Batida { id: number; relogio_id: number; nsr: number; momento: string; pessoa_id: number }

const TZ = 'America/Sao_Paulo'
const diaLocal = (d: Date | string) => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ })
const horaLocal = (d: Date | string) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const dataBR = (dia: string) => new Date(`${dia}T12:00:00-03:00`).toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' })
const quando = (d: string | null) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')
const somaDia = (dia: string, n: number) => { const d = new Date(`${dia}T12:00:00-03:00`); d.setUTCDate(d.getUTCDate() + n); return diaLocal(d) }
const semanaDe = (dia: string) => new Date(`${dia}T12:00:00-03:00`).getUTCDay()
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim()
const pisFmt = (p: string) => `${p.slice(0, 3)}.${p.slice(3, 8)}.${p.slice(8, 10)}.${p[10]}`
const ident = (p: Pessoa) => (p.tipo === 'pis' ? `PIS ${pisFmt(p.numero)}` : `CPF •••.${p.numero.slice(3, 6)}.${p.numero.slice(6, 9)}-${p.numero.slice(9)}`)

// a API devolve no máximo 1000 linhas por vez: busca em páginas
async function tudo<T>(fazer: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await fazer(de, de + 999)
    if (error) throw error
    const d = (data as T[]) ?? []
    out.push(...d)
    if (d.length < 1000) return out
  }
}
const buscarBatidas = (ini: string, fim: string, pessoas?: number[]) => tudo<Batida>((de, ate) => {
  let q = supabase.from('ponto_batidas').select('id, relogio_id, nsr, momento, pessoa_id').gte('momento', `${ini}T00:00:00-03:00`).lt('momento', `${fim}T00:00:00-03:00`)
  if (pessoas) q = q.in('pessoa_id', pessoas)
  return q.order('momento').range(de, ate)
})

type Aba = 'hoje' | 'espelho' | 'pessoas' | 'relogios' | 'importar'

export default function Ponto() {
  const { nivel } = useAuth()
  const gerenciar = nivel('ponto') === 'gerenciar'
  const [aba, setAba] = useState<Aba>('hoje')
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [relogios, setRelogios] = useState<Relogio[]>([])
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [colabs, setColabs] = useState<Colab[] | null>(null)
  const [erro, setErro] = useState('')
  const [espelhoDe, setEspelhoDe] = useState<number | null>(null)

  const carregar = async () => {
    try {
      const [f, r, p, c] = await Promise.all([
        supabase.from('filiais').select('id, codigo, nome, cnpj').order('codigo'),
        supabase.from('ponto_relogios').select('*').order('id'),
        tudo<Pessoa>((de, ate) => supabase.from('ponto_pessoas').select('id, tipo, numero, nome_relogio, colaborador_id, vinculo, ultimo_relogio_id, ultima_batida').order('id').range(de, ate)),
        supabase.rpc('ponto_colaboradores'),
      ])
      setFiliais((f.data as Filial[]) ?? []); setRelogios((r.data as Relogio[]) ?? []); setPessoas(p); setColabs((c.data as Colab[]) ?? [])
    } catch { setErro('Não foi possível carregar o ponto.') }
  }
  useEffect(() => { carregar() }, [])

  const semLigar = pessoas.filter((p) => !p.colaborador_id).length
  const abas: [Aba, string][] = [['hoje', '📍 Ponto do dia'], ['espelho', '🗓️ Espelho do mês'], ['pessoas', `🔗 Pessoas do relógio${semLigar ? ` · ${semLigar} sem ligar` : ''}`], ['relogios', `⏱️ Relógios · ${relogios.length}`]]
  if (gerenciar) abas.push(['importar', '📥 Importar arquivo'])
  return (
    <>
      <header className="cabecalho">
        <span>Administrativo · RH, DP e diretoria</span>
        <h1>Relógio de <em>Ponto</em></h1>
      </header>
      <div className="abas" role="tablist">
        {abas.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={aba === k} className={`aba${aba === k ? ' ativo' : ''}`} onClick={() => setAba(k)}>{t}</button>)}
      </div>
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      {colabs === null ? <p className="kpi-nota">Carregando…</p>
        : relogios.length === 0 && aba !== 'importar' ? (
          <div className="cartao"><p>Nenhuma batida ainda. {gerenciar ? <>Use <strong>📥 Importar arquivo</strong> com os arquivos AFD/AUX dos relógios (pasta “batidas ponto”). Depois a coleta automática mantém tudo em dia.</> : 'Assim que o RH importar os arquivos dos relógios, as batidas aparecem aqui.'}</p></div>
        ) : aba === 'hoje' ? <Dia filiais={filiais} relogios={relogios} pessoas={pessoas} colabs={colabs} abrirEspelho={(id) => { setEspelhoDe(id); setAba('espelho') }} irPessoas={() => setAba('pessoas')} />
          : aba === 'espelho' ? <Espelho filiais={filiais} pessoas={pessoas} colabs={colabs} inicial={espelhoDe} />
            : aba === 'pessoas' ? <Pessoas filiais={filiais} relogios={relogios} pessoas={pessoas} colabs={colabs} gerenciar={gerenciar} recarregar={carregar} />
              : aba === 'relogios' ? <Relogios filiais={filiais} relogios={relogios} gerenciar={gerenciar} recarregar={carregar} />
                : <Importar filiais={filiais} relogios={relogios} feito={carregar} />}
    </>
  )
}

function SelLoja({ filiais, valor, mudar, id, todas = 'Todas as lojas' }: { filiais: Filial[]; valor: string; mudar: (v: string) => void; id: string; todas?: string }) {
  return (
    <div className="campo"><label htmlFor={id}>Loja</label>
      <select id={id} value={valor} onChange={(e) => mudar(e.target.value)}>
        <option value="">{todas}</option>
        {filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
      </select></div>
  )
}

function Alertas({ d }: { d: DiaPonto }) {
  if (!d.alertas.length) return d.esperado === 'trabalho' && d.batidas.length ? <span className="tom-texto" style={{ ['--tom' as string]: '#2f9e5b' }}>✔ ok</span> : null
  return <>{d.alertas.map((a, i) => <div key={i} className="tom-texto" style={{ ['--tom' as string]: a.gravidade === 'erro' ? '#d64545' : '#e0a106' }}>{a.gravidade === 'erro' ? '⚠️' : '•'} {a.texto}</div>)}</>
}

// ───────── Ponto do dia
function Dia({ filiais, relogios, pessoas, colabs, abrirEspelho, irPessoas }: { filiais: Filial[]; relogios: Relogio[]; pessoas: Pessoa[]; colabs: Colab[]; abrirEspelho: (id: number) => void; irPessoas: () => void }) {
  const hoje = diaLocal(new Date())
  const [dia, setDia] = useState(hoje)
  const [loja, setLoja] = useState('')
  const [busca, setBusca] = useState('')
  const [soAlerta, setSoAlerta] = useState(false)
  const [batidas, setBatidas] = useState<Batida[] | null>(null)
  useEffect(() => {
    let vivo = true
    setBatidas(null)
    buscarBatidas(somaDia(dia, -1), somaDia(dia, 1)).then((b) => { if (vivo) setBatidas(b) }).catch(() => { if (vivo) setBatidas([]) })
    return () => { vivo = false }
  }, [dia])

  const linhas = useMemo(() => {
    if (!batidas) return []
    const filRel = new Map(relogios.map((r) => [r.id, r.filial_id]))
    const pessoaDe = new Map(pessoas.map((p) => [p.id, p]))
    const porColab = new Map<number, Batida[]>(), soltas = new Map<number, Batida[]>()
    for (const b of batidas) {
      const p = pessoaDe.get(b.pessoa_id)
      if (!p) continue
      if (p.colaborador_id) porColab.set(p.colaborador_id, [...(porColab.get(p.colaborador_id) ?? []), b])
      else soltas.set(p.id, [...(soltas.get(p.id) ?? []), b])
    }
    const agora = dia === hoje ? min(horaLocal(new Date())) : null
    const sem = semanaDe(dia), ontem = somaDia(dia, -1)
    const out: { chave: string; nome: string; sub: string; colabId: number | null; d: DiaPonto; ordem: number }[] = []
    for (const c of colabs) {
      const bs = porColab.get(c.id) ?? []
      const bHoje = bs.filter((b) => diaLocal(b.momento) === dia)
      const naLoja = !loja || c.filial_id === Number(loja) || bHoje.some((b) => filRel.get(b.relogio_id) === Number(loja))
      if (!naLoja) continue
      if (!c.ativo && !bHoje.length) continue
      const d = avaliarDia(c, sem, bHoje.map((b) => horaLocal(b.momento)), (() => { const o = bs.filter((b) => diaLocal(b.momento) === ontem); return o.length ? min(horaLocal(o[o.length - 1].momento)) : null })(), agora)
      if (d.esperado !== 'trabalho' && !bHoje.length) continue
      const f = filiais.find((x) => x.id === c.filial_id)
      out.push({ chave: `c${c.id}`, nome: c.nome, sub: [f ? f.codigo : null, c.setor, c.turno, d.esperado === 'sem_escala' ? 'sem escala no RH' : d.esperado === 'folga' ? 'folga' : null].filter(Boolean).join(' · '), colabId: c.id, d, ordem: min(d.previsto[0]) ?? 9999 })
    }
    for (const [pid, bs] of soltas) {
      const bHoje = bs.filter((b) => diaLocal(b.momento) === dia)
      if (!bHoje.length || (loja && !bHoje.some((b) => filRel.get(b.relogio_id) === Number(loja)))) continue
      const p = pessoaDe.get(pid)!
      out.push({ chave: `p${pid}`, nome: p.nome_relogio ?? ident(p), sub: `não ligado ao RH · ${ident(p)}`, colabId: null, d: { esperado: 'sem_escala', previsto: [], batidas: bHoje.map((b) => horaLocal(b.momento)), trabalhadoMin: null, alertas: [{ texto: 'Pessoa do relógio sem ligação com o RH', gravidade: 'aviso' }] }, ordem: 9999 })
    }
    const peso = (d: DiaPonto) => (d.alertas.some((a) => a.gravidade === 'erro') ? 0 : d.alertas.length ? 1 : 2)
    return out.sort((a, b) => peso(a.d) - peso(b.d) || a.ordem - b.ordem || a.nome.localeCompare(b.nome))
  }, [batidas, colabs, pessoas, relogios, filiais, dia, loja, hoje])

  const q = semAcento(busca)
  const vis = linhas.filter((l) => (!soAlerta || l.d.alertas.length) && (!q || semAcento(l.nome).includes(q)))
  const escalados = linhas.filter((l) => l.d.esperado === 'trabalho')
  const k = {
    escalados: escalados.length,
    bateram: escalados.filter((l) => l.d.batidas.length).length,
    atrasos: linhas.filter((l) => l.d.alertas.some((a) => /^Atraso/.test(a.texto))).length,
    sem: linhas.filter((l) => l.d.alertas.some((a) => a.texto === 'Sem batida')).length,
    alertas: linhas.filter((l) => l.d.alertas.some((a) => a.gravidade === 'erro')).length,
  }
  const coleta = relogios.filter((r) => !loja || r.filial_id === Number(loja)).map((r) => r.arquivo_gerado_em).filter((x): x is string => !!x).sort().pop()
  return (
    <>
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <div className="campo curto"><label htmlFor="pt-dia">Dia</label><input id="pt-dia" type="date" value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} /></div>
        <SelLoja filiais={filiais} valor={loja} mudar={setLoja} id="pt-loja" />
        <div className="campo"><label htmlFor="pt-busca">Buscar</label><input id="pt-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome" /></div>
      </div>
      <p className="kpi-nota">Batidas até {quando(coleta ?? null)} (hora do último arquivo do relógio). {dia === hoje ? 'Quem ainda não passou do horário não aparece como “sem batida”.' : ''}</p>
      <section className="grade" aria-label="Resumo do dia" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Escalados</span><span className="kpi-valor">{k.escalados}</span><span className="kpi-nota">{k.bateram} já bateram</span></div>
        <div className="cartao"><span className="kpi-rotulo">Atrasos</span><span className="kpi-valor" style={{ color: k.atrasos ? 'var(--alerta)' : undefined }}>{k.atrasos}</span><span className="kpi-nota">mais de 5 min</span></div>
        <div className="cartao"><span className="kpi-rotulo">Sem batida</span><span className="kpi-valor" style={{ color: k.sem ? 'var(--alerta)' : undefined }}>{k.sem}</span><span className="kpi-nota">escalados</span></div>
        <div className="cartao"><span className="kpi-rotulo">Com alerta</span><span className="kpi-valor">{k.alertas}</span><span className="kpi-nota">intervalo, folga, 11h…</span></div>
      </section>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={soAlerta} onChange={(e) => setSoAlerta(e.target.checked)} /> Só quem tem alerta</label>
      {batidas === null ? <p className="kpi-nota">Carregando batidas…</p> : vis.length === 0 ? <div className="cartao"><p>Nada para mostrar neste dia{loja ? ' nesta loja' : ''}.</p></div> : (
        <div className="tabela-box">
          <table className="tabela-relatorio">
            <thead><tr><th>Colaborador</th><th>Previsto</th><th>Batidas</th><th>Trabalhado</th><th>Situação</th></tr></thead>
            <tbody>
              {vis.map((l) => (
                <tr key={l.chave}>
                  <td>{l.colabId ? <button type="button" className="link" style={{ background: 'none', border: 0, padding: 0, color: 'var(--acento-texto)', font: 'inherit', fontWeight: 700, cursor: 'pointer', textAlign: 'left' }} onClick={() => abrirEspelho(l.colabId!)}>{l.nome}</button> : <button type="button" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 700, cursor: 'pointer', textAlign: 'left', color: 'inherit' }} onClick={irPessoas}>{l.nome}</button>}<br /><span className="kpi-nota">{l.sub}</span></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{l.d.previsto.join(' · ') || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{l.d.batidas.join(' · ') || '—'}</td>
                  <td>{l.d.trabalhadoMin != null ? duracao(l.d.trabalhadoMin) : '—'}</td>
                  <td><Alertas d={l.d} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

// ───────── Espelho do mês (uma pessoa)
function Espelho({ filiais, pessoas, colabs, inicial }: { filiais: Filial[]; pessoas: Pessoa[]; colabs: Colab[]; inicial: number | null }) {
  const [loja, setLoja] = useState('')
  const [colab, setColab] = useState<number | ''>(inicial ?? '')
  const [mes, setMes] = useState(diaLocal(new Date()).slice(0, 7))
  const [batidas, setBatidas] = useState<Batida[] | null>(null)
  const ligadas = useMemo(() => new Set(pessoas.filter((p) => p.colaborador_id).map((p) => p.colaborador_id!)), [pessoas])
  const opcoes = colabs.filter((c) => (!loja || c.filial_id === Number(loja)) && (ligadas.has(c.id) || c.id === colab))
  const c = colabs.find((x) => x.id === colab)
  const ids = useMemo(() => pessoas.filter((p) => p.colaborador_id === colab).map((p) => p.id), [pessoas, colab])
  const ini = `${mes}-01`, fim = somaDia(`${mes}-28`, 4).slice(0, 7) + '-01'
  useEffect(() => {
    if (!colab || !ids.length) { setBatidas([]); return }
    let vivo = true
    setBatidas(null)
    buscarBatidas(somaDia(ini, -1), fim, ids).then((b) => { if (vivo) setBatidas(b) }).catch(() => { if (vivo) setBatidas([]) })
    return () => { vivo = false }
  }, [colab, ids, ini, fim])
  const dias = useMemo(() => {
    if (!batidas || !c) return []
    const hoje = diaLocal(new Date())
    const por = new Map<string, string[]>()
    for (const b of batidas) { const d = diaLocal(b.momento); por.set(d, [...(por.get(d) ?? []), horaLocal(b.momento)]) }
    const out: { dia: string; d: DiaPonto }[] = []
    for (let d = ini; d < fim && d <= hoje; d = somaDia(d, 1)) {
      const ant = por.get(somaDia(d, -1))
      out.push({ dia: d, d: avaliarDia(c, semanaDe(d), por.get(d) ?? [], ant?.length ? min(ant[ant.length - 1]) : null, d === hoje ? min(horaLocal(new Date())) : null) })
    }
    return out
  }, [batidas, c, ini, fim])
  const total = dias.reduce((s, x) => s + (x.d.trabalhadoMin ?? 0), 0)
  return (
    <>
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <SelLoja filiais={filiais} valor={loja} mudar={setLoja} id="pe-loja" />
        <div className="campo"><label htmlFor="pe-colab">Colaborador</label>
          <select id="pe-colab" value={colab} onChange={(e) => setColab(e.target.value ? Number(e.target.value) : '')}>
            <option value="">— escolha —</option>
            {opcoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select></div>
        <div className="campo curto"><label htmlFor="pe-mes">Mês</label><input id="pe-mes" type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></div>
      </div>
      {!c ? <p className="kpi-nota">Escolha um colaborador (só aparecem os que já estão ligados a uma pessoa do relógio).</p> : (
        <>
          <p className="kpi-nota">{[filiais.find((f) => f.id === c.filial_id)?.nome, c.setor, c.turno, c.dias_trabalho && `trabalha ${c.dias_trabalho}`, c.entrada && `${c.entrada}–${c.saida ?? '?'}`].filter(Boolean).join(' · ') || 'Sem escala no RH'}</p>
          <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
            <div className="cartao"><span className="kpi-rotulo">Dias com batida</span><span className="kpi-valor">{dias.filter((x) => x.d.batidas.length).length}</span></div>
            <div className="cartao"><span className="kpi-rotulo">Horas no mês</span><span className="kpi-valor">{duracao(total)}</span></div>
            <div className="cartao"><span className="kpi-rotulo">Dias com alerta</span><span className="kpi-valor" style={{ color: dias.some((x) => x.d.alertas.some((a) => a.gravidade === 'erro')) ? 'var(--alerta)' : undefined }}>{dias.filter((x) => x.d.alertas.some((a) => a.gravidade === 'erro')).length}</span></div>
          </section>
          {batidas === null ? <p className="kpi-nota">Carregando…</p> : (
            <div className="tabela-box">
              <table className="tabela-relatorio">
                <thead><tr><th>Dia</th><th>Previsto</th><th>Batidas</th><th>Trabalhado</th><th>Situação</th></tr></thead>
                <tbody>
                  {dias.map(({ dia, d }) => (
                    <tr key={dia} style={d.esperado === 'folga' && !d.batidas.length ? { opacity: 0.6 } : undefined}>
                      <td style={{ whiteSpace: 'nowrap' }}>{dataBR(dia)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{d.esperado === 'folga' ? 'folga' : d.previsto.join(' · ') || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{d.batidas.join(' · ') || '—'}</td>
                      <td>{d.trabalhadoMin != null ? duracao(d.trabalhadoMin) : '—'}</td>
                      <td><Alertas d={d} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  )
}

// ───────── Pessoas do relógio: ligar PIS/CPF ao colaborador do RH
function Pessoas({ filiais, relogios, pessoas, colabs, gerenciar, recarregar }: { filiais: Filial[]; relogios: Relogio[]; pessoas: Pessoa[]; colabs: Colab[]; gerenciar: boolean; recarregar: () => void }) {
  const [filtro, setFiltro] = useState<'sem' | 'com' | 'todas'>('sem')
  const [loja, setLoja] = useState('')
  const [busca, setBusca] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [abrir, setAbrir] = useState<number | null>(null)
  const filRel = new Map(relogios.map((r) => [r.id, r.filial_id]))
  const colabDe = new Map(colabs.map((c) => [c.id, c]))
  const usados = new Set(pessoas.map((p) => p.colaborador_id).filter(Boolean))
  const q = semAcento(busca)
  const vis = pessoas.filter((p) => (filtro === 'todas' || (filtro === 'sem' ? !p.colaborador_id : !!p.colaborador_id))
    && (!loja || filRel.get(p.ultimo_relogio_id ?? -1) === Number(loja))
    && (!q || semAcento(`${p.nome_relogio ?? ''} ${colabDe.get(p.colaborador_id ?? -1)?.nome ?? ''} ${p.numero}`).includes(q)))
    .sort((a, b) => (b.ultima_batida ?? '').localeCompare(a.ultima_batida ?? ''))
  async function ligar(p: Pessoa, colab: number | null) {
    setMsg(null)
    const { error } = await supabase.rpc('ponto_vincular', { p_pessoa: p.id, p_colaborador: colab })
    if (error) setMsg({ tipo: 'erro', texto: 'Não foi possível ligar.' }); else recarregar()
  }
  async function religar() {
    setOcupado(true); setMsg(null)
    const { data, error } = await supabase.rpc('ponto_religar')
    setOcupado(false)
    setMsg(error ? { tipo: 'erro', texto: 'Não foi possível religar.' } : { tipo: 'ok', texto: `✔ ${data ?? 0} ligada(s) agora pelo CPF ou pelo nome igual ao do RH.` })
    if (!error) recarregar()
  }
  // relatórios da folha que trazem o PIS:
  //  • "Funcionários Documentação" (matrícula, nome, PIS e CPF) → liga pelo CPF do RH
  //  • "Relação PIS geral" (PIS, nome, código, admissão, demissão; CNPJ da loja no cabeçalho) → liga pela matrícula na loja
  async function folha(arq: File) {
    setOcupado(true); setMsg(null)
    try {
      const ls = await linhasDoPdf(await arq.arrayBuffer())
      const itens: { pis: string; cpf?: string; matricula?: string; nome: string }[] = []
      let filial: number | null = null
      if (ls.slice(0, 12).some((l) => /RELA[CÇ][AÃ]O PIS/i.test(l))) {
        const cnpj = ls.join(' ').match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/)?.[0]?.replace(/\D/g, '')
        filial = filiais.find((f) => (f.cnpj ?? '').replace(/\D/g, '') === cnpj)?.id ?? null
        for (const l of ls) {
          const m = l.match(/^(\d{3})\.(\d{5})\.(\d{2})\.(\d)\s+(.+?)\s+(\d{7})\s+\d{2}\/\d{2}\/\d{4}/)
          if (m) itens.push({ pis: m.slice(1, 5).join(''), matricula: m[6], nome: m[5] })
        }
      } else {
        ls.forEach((l, i) => {
          const p = l.match(/\b(\d{3})\.(\d{5})\.(\d{2})\.(\d)\b/)
          const m = l.match(/^(\d{7})\s+(.+)$/)
          if (!p || !m) return
          const cpf = [l, ls[i + 1] ?? '', ls[i - 1] ?? ''].join(' ').match(/\b(\d{3})\.(\d{3})\.(\d{3})-(\d{2})\b/)
          const nome: string[] = []
          for (const w of m[2].split(' ')) { if (/\d/.test(w)) break; nome.push(w) }
          itens.push({ pis: p.slice(1).join(''), cpf: cpf ? cpf.slice(1).join('') : undefined, matricula: m[1], nome: nome.join(' ') })
        })
      }
      if (!itens.length) { setMsg({ tipo: 'erro', texto: 'Não achei PIS neste PDF. Use a “Relação PIS geral” ou o “Funcionários Documentação” (CPF) da folha.' }); return }
      const { data, error } = await supabase.rpc('ponto_vincular_folha', { p_itens: itens, p_filial: filial })
      if (error) throw error
      const r = data as { lidos: number; ligados: number }
      setMsg({ tipo: 'ok', texto: `✔ Relatório lido: ${r.lidos} PIS${filial ? ` (${filiais.find((f) => f.id === filial)?.nome})` : ''}; ${r.ligados} ligado(s) ao RH pela ${filial ? 'matrícula' : 'CPF'} ou pelo nome. Quem não ligou ainda não está no cadastro do RH.` })
      recarregar()
    } catch { setMsg({ tipo: 'erro', texto: 'Não foi possível ler o PDF.' }) } finally { setOcupado(false) }
  }
  return (
    <>
      <p className="kpi-nota">Os relógios novos (Portaria 671) mandam o <strong>CPF</strong> e ligam sozinhos ao RH. Os antigos (1510) mandam só o <strong>PIS</strong>: ligam pelo nome gravado no relógio, pelo relatório de PIS da folha (Relação PIS geral ou Funcionários Documentação) ou aqui, escolhendo a pessoa. Isso fica só no ponto; o cadastro do RH não muda.</p>
      {gerenciar && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label className="botao" style={{ cursor: ocupado ? 'wait' : 'pointer' }}>📄 Ligar pelo relatório de PIS da folha<input type="file" accept=".pdf" hidden disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) folha(f) }} /></label>
          <button type="button" className="botao-sec" disabled={ocupado} onClick={religar}>🔄 Religar automático</button>
        </div>
      )}
      {msg && <p className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`}>{msg.texto}</p>}
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <div className="campo curto"><label htmlFor="pp-f">Mostrar</label>
          <select id="pp-f" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)}>
            <option value="sem">Sem ligação</option><option value="com">Ligadas</option><option value="todas">Todas</option>
          </select></div>
        <SelLoja filiais={filiais} valor={loja} mudar={setLoja} id="pp-loja" todas="Todos os relógios" />
        <div className="campo"><label htmlFor="pp-b">Buscar</label><input id="pp-b" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou número" /></div>
      </div>
      <p className="kpi-nota">{vis.length} pessoa(s).</p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {vis.slice(0, 300).map((p) => {
          const c = p.colaborador_id ? colabDe.get(p.colaborador_id) : undefined
          const fil = filRel.get(p.ultimo_relogio_id ?? -1)
          const chave = abrir === p.id && p.nome_relogio ? semAcento(p.nome_relogio).split(' ') : []
          const nota = (x: Colab) => { const t = semAcento(x.nome).split(' '); return chave.filter((w) => w.length > 2 && t.includes(w)).length }
          const sugest = chave.length ? colabs.filter((x) => !usados.has(x.id) && nota(x) >= 2).sort((a, b) => nota(b) - nota(a)).slice(0, 5) : []
          const daLoja = abrir === p.id ? colabs.filter((x) => x.filial_id === fil && !usados.has(x.id) && !sugest.includes(x)) : []
          return (
            <li key={p.id} className={`linha-tom${c ? ' tom-ok' : ' tom-espera'}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span><strong>{p.nome_relogio ?? '(sem nome no relógio)'}</strong><br />
                <span className="kpi-nota">{ident(p)} · {filiais.find((f) => f.id === fil)?.nome ?? 'relógio sem loja'} · última batida {quando(p.ultima_batida)}{c ? ` · ligado a ${c.nome}${p.vinculo ? ` (${({ cpf: 'pelo CPF', nome: 'pelo nome', folha: 'pela folha', manual: 'manual' } as Record<string, string>)[p.vinculo] ?? ''})` : ''}` : ''}</span></span>
              {gerenciar && (c ? <button type="button" className="botao-sec" onClick={() => ligar(p, null)}>Desligar</button> : abrir !== p.id ? <button type="button" className="botao-sec" onClick={() => setAbrir(p.id)}>Ligar a…</button> : (
                <select autoFocus aria-label={`Ligar ${p.nome_relogio ?? ident(p)} a um colaborador`} value="" onChange={(e) => { if (e.target.value) { setAbrir(null); ligar(p, Number(e.target.value)) } }} style={{ maxWidth: 320 }}>
                  <option value="">Escolha o colaborador…</option>
                  {sugest.length > 0 && <optgroup label="Nome parecido">{sugest.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>}
                  {daLoja.length > 0 && <optgroup label="Desta loja">{daLoja.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>}
                  <optgroup label="Todas">{colabs.filter((x) => !usados.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>
                </select>
              ))}
            </li>
          )
        })}
      </ul>
      {vis.length > 300 && <p className="kpi-nota">Mostrando 300; use a busca ou a loja para achar os outros.</p>}
    </>
  )
}

// ───────── Relógios
function Relogios({ filiais, relogios, gerenciar, recarregar }: { filiais: Filial[]; relogios: Relogio[]; gerenciar: boolean; recarregar: () => void }) {
  const [erro, setErro] = useState('')
  async function salvar(r: Relogio, dados: Partial<Relogio>) {
    setErro('')
    const { error } = await supabase.from('ponto_relogios').update(dados).eq('id', r.id)
    if (error) setErro('Não foi possível salvar.'); else recarregar()
  }
  const atrasado = (d: string | null) => !d || Date.now() - new Date(d).getTime() > 3 * 3600_000
  return (
    <>
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      <div className="tabela-box">
        <table className="tabela-relatorio">
          <thead><tr><th>Relógio</th><th>Loja</th><th>Empresa (CNPJ do arquivo)</th><th>Arquivo do relógio</th><th>Recebido em</th></tr></thead>
          <tbody>
            {relogios.map((r) => (
              <tr key={r.id}>
                <td>{gerenciar ? <input defaultValue={r.nome ?? ''} placeholder="Nome (ex.: Entrada loja)" maxLength={60} onBlur={(e) => e.target.value.trim() !== (r.nome ?? '') && salvar(r, { nome: e.target.value.trim() || null })} style={{ minWidth: 160 }} /> : <strong>{r.nome ?? '—'}</strong>}
                  <br /><span className="kpi-nota">nº {r.numero_serie} · Portaria {r.formato} ({r.formato === '671' ? 'CPF' : 'PIS'})</span></td>
                <td>{gerenciar ? (
                  <select value={r.filial_id ?? ''} onChange={(e) => salvar(r, { filial_id: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">—</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
                  </select>) : filiais.find((f) => f.id === r.filial_id)?.nome ?? '—'}</td>
                <td>{r.razao_social ?? '—'}<br /><span className="kpi-nota">{r.cnpj ?? ''}</span></td>
                <td style={{ color: atrasado(r.arquivo_gerado_em) ? 'var(--alerta)' : undefined }}>{quando(r.arquivo_gerado_em)}</td>
                <td>{quando(r.ultima_coleta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="kpi-nota">“Arquivo do relógio” é a hora em que o programa da Topdata gravou o arquivo; em vermelho quando passou de 3 horas. A loja vem sozinha pelo CNPJ do arquivo e pode ser trocada aqui.</p>
    </>
  )
}

// ───────── Importar arquivos AFD/AUX
function Importar({ filiais, relogios, feito }: { filiais: Filial[]; relogios: Relogio[]; feito: () => void }) {
  const hoje = diaLocal(new Date())
  const [desde, setDesde] = useState(() => { const d = new Date(`${hoje}T12:00:00-03:00`); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return diaLocal(d) })
  const [arqs, setArqs] = useState<{ nome: string; texto: string }[]>([])
  const [erro, setErro] = useState('')
  const [progresso, setProgresso] = useState('')
  const [resultado, setResultado] = useState<string[]>([])
  const lidos = useMemo(() => arqs.map((a) => { try { return { ...a, afd: lerAFD(a.texto, 0, desde) as AFDLido, erro: '' } } catch (e) { return { ...a, afd: null, erro: (e as Error).message } } }), [arqs, desde])
  async function escolher(fs: FileList | null) {
    setErro(''); setResultado([])
    if (!fs?.length) return
    const out: { nome: string; texto: string }[] = []
    for (const f of Array.from(fs)) out.push({ nome: f.name, texto: new TextDecoder('windows-1252').decode(await f.arrayBuffer()) })
    setArqs(out)
  }
  async function gravar() {
    setErro(''); setResultado([])
    const res: string[] = []
    for (const a of lidos) {
      if (!a.afd) continue
      const { cabecalho: c, batidas, pessoas, ultimoNsr } = a.afd
      const rel = { ...c, ultimo_nsr: 0 }
      let novas = 0, repetidas = 0
      const partes = Math.max(1, Math.ceil(batidas.length / 2000))
      for (let i = 0; i < partes; i++) {
        setProgresso(`${a.nome}: parte ${i + 1} de ${partes}…`)
        const ultima = i === partes - 1
        const { data, error } = await supabase.rpc('ponto_importar', { p_relogio: ultima ? { ...rel, ultimo_nsr: ultimoNsr } : rel, p_pessoas: i === 0 ? pessoas : [], p_batidas: batidas.slice(i * 2000, (i + 1) * 2000) })
        if (error) { setErro(`Parou em ${a.nome}: não foi possível gravar.`); setProgresso(''); setResultado(res); feito(); return }
        novas += (data as { novas: number }).novas; repetidas += (data as { repetidas: number }).repetidas
      }
      res.push(`✔ ${a.nome}: ${novas} batida(s) nova(s)${repetidas ? `, ${repetidas} já estavam gravadas` : ''}.`)
    }
    setProgresso(''); setResultado(res); setArqs([]); feito()
  }
  const lojaPorCnpj = (cnpj: string) => filiais.find((f) => (f.cnpj ?? '').replace(/\D/g, '') === cnpj)
  return (
    <div className="cartao form">
      <h3>📥 Importar arquivos dos relógios</h3>
      <p className="kpi-nota">Escolha os arquivos <strong>AFD…txt</strong> e <strong>AUX…txt</strong> da pasta “batidas ponto” (pode escolher todos de uma vez). Batidas já gravadas não duplicam. Depois a coleta automática do PC da TI mantém tudo em dia sozinha.</p>
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <div className="campo"><label htmlFor="pi-arq">Arquivos</label><input id="pi-arq" type="file" accept=".txt" multiple onChange={(e) => escolher(e.target.files)} /></div>
        <div className="campo curto"><label htmlFor="pi-desde">Batidas a partir de</label><input id="pi-desde" type="date" value={desde} max={hoje} onChange={(e) => e.target.value && setDesde(e.target.value)} /></div>
      </div>
      {lidos.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
          {lidos.map((a) => {
            const r = a.afd && relogios.find((x) => x.numero_serie === a.afd!.cabecalho.numero_serie)
            const f = a.afd && (filiais.find((x) => x.id === r?.filial_id) ?? lojaPorCnpj(a.afd.cabecalho.cnpj))
            return (
              <li key={a.nome} className={`linha-tom${a.afd ? ' tom-ok' : ' tom-recusa'}`}>
                <strong>{a.nome}</strong><br />
                {a.afd ? <span className="kpi-nota">{f ? `${f.codigo} · ${f.nome}` : a.afd.cabecalho.razao_social} · relógio {a.afd.cabecalho.numero_serie} · Portaria {a.afd.cabecalho.formato} · {a.afd.batidas.length} batida(s) desde {new Date(`${desde}T12:00:00-03:00`).toLocaleDateString('pt-BR')}{r ? '' : ' · relógio novo'}</span>
                  : <span className="tom-texto">{a.erro}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {progresso && <p className="kpi-nota">⏳ {progresso}</p>}
      {erro && <p className="aviso aviso-erro">{erro}</p>}
      {resultado.length > 0 && <div className="aviso aviso-ok">{resultado.map((t) => <div key={t}>{t}</div>)}</div>}
      {lidos.some((a) => a.afd) && !progresso && <div><button type="button" className="botao" onClick={gravar}>Gravar {lidos.reduce((s, a) => s + (a.afd?.batidas.length ?? 0), 0)} batida(s)</button></div>}
    </div>
  )
}
