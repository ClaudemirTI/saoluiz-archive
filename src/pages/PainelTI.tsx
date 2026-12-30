import { MobilizadosAgora, EstoqueTIResumo } from '../ti/Mobilizacao'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'

// Painel da equipe de TI: calendário de preventivas e eventos + top 5 equipamentos (chamados e gastos).
interface Evento {
  id: number; titulo: string; descricao: string | null; tipo: string; data: string; data_fim: string | null; hora: string | null
  repeticao: string; ate: string | null; equipamento_id: number | null; filial_id: number | null; responsavel_id: string | null
}
interface Feito { evento_id: number; data: string; feito_nome: string | null }
interface Equip { id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null; filial_id: number }
// data = dia mostrado; inicio/fim = começo e fim desta vez (evento de vários dias); o "feito" vale para a vez toda (pelo início)
interface Ocorrencia { ev: Evento; data: string; inicio: string; fim: string; feito?: Feito }

const TIPO_EV: Record<string, { nome: string; cor: string }> = {
  preventiva: { nome: 'Preventiva', cor: '#2f9e5b' }, evento: { nome: 'Evento', cor: '#3b82f6' }, visita: { nome: 'Visita a filial', cor: '#a855f7' },
  compra: { nome: 'Compra / entrega', cor: '#e0a106' }, outro: { nome: 'Outro', cor: '#8a8f98' },
}
const REPETE: Record<string, { nome: string; meses?: number; dias?: number }> = {
  nenhuma: { nome: 'Não repete' }, semanal: { nome: 'Toda semana', dias: 7 }, mensal: { nome: 'Todo mês', meses: 1 }, bimestral: { nome: 'A cada 2 meses', meses: 2 },
  trimestral: { nome: 'A cada 3 meses', meses: 3 }, semestral: { nome: 'A cada 6 meses', meses: 6 }, anual: { nome: 'Todo ano', meses: 12 },
}
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const deIso = (s: string) => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d) }
const hoje = () => iso(new Date())
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const nomeEq = (e?: Equip) => (e ? `${e.plaqueta} · ${[e.marca, e.modelo].filter(Boolean).join(' ') || e.tipo}` : '')

const somaDias = (s: string, n: number) => { const d = deIso(s); d.setDate(d.getDate() + n); return iso(d) }
const duracao = (ev: Evento) => (ev.data_fim && ev.data_fim > ev.data ? Math.round((deIso(ev.data_fim).getTime() - deIso(ev.data).getTime()) / 86400000) : 0)
const dataBR = (s: string) => deIso(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

// Cada dia em que o evento aparece no intervalo (um evento de vários dias aparece em todos eles)
function diasDo(ev: Evento, inicio: string, fim: string): { dia: string; inicio: string; fim: string }[] {
  const dur = duracao(ev)
  const out: { dia: string; inicio: string; fim: string }[] = []
  for (const s of datasDo(ev, somaDias(inicio, -dur), fim)) {
    const e = somaDias(s, dur)
    for (let i = 0; i <= dur; i++) { const d = somaDias(s, i); if (d >= inicio && d <= fim) out.push({ dia: d, inicio: s, fim: e }) }
  }
  return out
}

// Datas em que o evento começa dentro do intervalo
function datasDo(ev: Evento, inicio: string, fim: string): string[] {
  const r = REPETE[ev.repeticao] ?? REPETE.nenhuma
  const limite = ev.ate && ev.ate < fim ? ev.ate : fim
  const base = deIso(ev.data)
  const out: string[] = []
  for (let i = 0; i < 1000; i++) {
    const d = new Date(base)
    if (r.dias) d.setDate(base.getDate() + i * r.dias)
    else if (r.meses) { d.setMonth(base.getMonth() + i * r.meses); if (d.getDate() !== base.getDate()) d.setDate(0) }
    else if (i > 0) break
    const s = iso(d)
    if (s > limite) break
    if (s >= inicio) out.push(s)
  }
  return out
}

export default function PainelTI() {
  const navigate = useNavigate()
  const { simulando } = useAuth()
  const [mes, setMes] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [eventos, setEventos] = useState<Evento[]>([])
  const [feitos, setFeitos] = useState<Feito[]>([])
  const [equips, setEquips] = useState<Equip[]>([])
  const [equipe, setEquipe] = useState<{ id: string; nome_completo: string }[]>([])
  const [filiais, setFiliais] = useState<{ id: number; codigo: string; nome: string }[]>([])
  const [dia, setDia] = useState<string>(hoje())
  const [novo, setNovo] = useState(false)
  const [periodo, setPeriodo] = useState(90)
  const [topCh, setTopCh] = useState<{ id: number; n: number }[]>([])
  const [topGasto, setTopGasto] = useState<{ id: number; v: number }[]>([])
  const [erro, setErro] = useState('')
  // chamados no calendário (pelo dia em que foram abertos)
  const [chamados, setChamados] = useState<{ id: number; titulo: string; status: string; prioridade: string; criado_em: string; filial_id: number | null }[]>([])
  useEffect(() => {
    const ini = new Date(mes.getFullYear(), mes.getMonth() - 1, 20).toISOString()
    const fim = new Date(mes.getFullYear(), mes.getMonth() + 1, 12).toISOString()
    supabase.from('chamados').select('id, titulo, status, prioridade, criado_em, filial_id').gte('criado_em', ini).lt('criado_em', fim)
      .then(({ data }) => setChamados((data as typeof chamados) ?? []))
  }, [mes])
  const chPorDia = chamados.reduce<Record<string, typeof chamados>>((a, c) => { const k = iso(new Date(c.criado_em)); (a[k] ??= []).push(c); return a }, {})

  async function carregar() {
    const [e, f, q, t, fi] = await Promise.all([
      supabase.from('ti_eventos').select('*').eq('ativo', true),
      supabase.from('ti_eventos_feitos').select('evento_id, data, feito_nome'),
      supabase.from('ti_equipamentos').select('id, plaqueta, tipo, marca, modelo, filial_id').neq('situacao', 'baixado').order('plaqueta'),
      supabase.rpc('listar_equipe_ti'),
      supabase.from('filiais').select('id, codigo, nome').eq('ativa', true).order('codigo'),
    ])
    setEventos((e.data as Evento[]) ?? []); setFeitos((f.data as Feito[]) ?? []); setEquips((q.data as Equip[]) ?? [])
    setEquipe((t.data as { id: string; nome_completo: string }[]) ?? []); setFiliais((fi.data as { id: number; codigo: string; nome: string }[]) ?? [])
  }
  useEffect(() => { carregar() }, [])

  useEffect(() => {
    const d = new Date(); d.setDate(d.getDate() - periodo)
    const desde = iso(d)
    Promise.all([
      supabase.from('chamados').select('equipamento_id').not('equipamento_id', 'is', null).gte('criado_em', `${desde}T00:00:00`),
      supabase.from('ti_despesas').select('equipamento_id, valor').gte('data', desde),
    ]).then(([c, g]) => {
      const nc: Record<number, number> = {}
      for (const x of (c.data as { equipamento_id: number }[]) ?? []) nc[x.equipamento_id] = (nc[x.equipamento_id] ?? 0) + 1
      const ng: Record<number, number> = {}
      for (const x of (g.data as { equipamento_id: number; valor: number }[]) ?? []) ng[x.equipamento_id] = (ng[x.equipamento_id] ?? 0) + Number(x.valor)
      setTopCh(Object.entries(nc).map(([id, n]) => ({ id: Number(id), n })).sort((a, b) => b.n - a.n).slice(0, 5))
      setTopGasto(Object.entries(ng).map(([id, v]) => ({ id: Number(id), v })).sort((a, b) => b.v - a.v).slice(0, 5))
    })
  }, [periodo])

  const porEq = useMemo(() => Object.fromEntries(equips.map((e) => [e.id, e])), [equips])
  const feitoEm = (ev: number, d: string) => feitos.find((f) => f.evento_id === ev && f.data === d)

  // grade do mês (começa no domingo)
  const primeiro = new Date(mes)
  const inicioGrade = new Date(primeiro); inicioGrade.setDate(1 - primeiro.getDay())
  const dias: string[] = Array.from({ length: 42 }, (_, i) => { const d = new Date(inicioGrade); d.setDate(inicioGrade.getDate() + i); return iso(d) })
  const ocorr = useMemo(() => {
    const m: Record<string, Ocorrencia[]> = {}
    for (const ev of eventos) for (const x of diasDo(ev, dias[0], dias[41])) (m[x.dia] ??= []).push({ ev, data: x.dia, inicio: x.inicio, fim: x.fim, feito: feitoEm(ev.id, x.inicio) })
    for (const k of Object.keys(m)) m[k].sort((a, b) => (a.ev.hora ?? '') < (b.ev.hora ?? '') ? -1 : 1)
    return m
  }, [eventos, feitos, mes])

  const atrasadas = useMemo(() => {
    const ini = new Date(); ini.setDate(ini.getDate() - 60)
    const lista: Ocorrencia[] = []
    for (const ev of eventos.filter((e) => e.tipo === 'preventiva'))
      for (const d of datasDo(ev, iso(ini), iso(new Date(Date.now() - 86400000)))) {
        const fim = somaDias(d, duracao(ev))
        if (fim < hoje() && !feitoEm(ev.id, d)) lista.push({ ev, data: d, inicio: d, fim })
      }
    return lista.sort((a, b) => a.data.localeCompare(b.data))
  }, [eventos, feitos])

  async function marcar(o: Ocorrencia) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    setErro('')
    const r = o.feito
      ? await supabase.from('ti_eventos_feitos').delete().eq('evento_id', o.ev.id).eq('data', o.inicio)
      : await supabase.from('ti_eventos_feitos').insert({ evento_id: o.ev.id, data: o.inicio })
    if (r.error) { setErro('Não foi possível salvar.'); return }
    carregar()
  }
  async function excluir(ev: Evento) {
    if (simulando) return
    if (!window.confirm(`Excluir "${ev.titulo}"${ev.repeticao !== 'nenhuma' ? ' e todas as repetições' : ''}?`)) return
    await supabase.from('ti_eventos').update({ ativo: false }).eq('id', ev.id)
    carregar()
  }

  const doDia = ocorr[dia] ?? []
  const maxCh = Math.max(1, ...topCh.map((x) => x.n))
  const maxG = Math.max(1, ...topGasto.map((x) => x.v))

  return (
    <section style={{ display: 'grid', gap: 16 }} aria-label="Painel da equipe de TI">
      {atrasadas.length > 0 && (
        <div className="linha-tom tom-recusa" style={{ display: 'grid' }}>
          <strong className="tom-texto">⚠️ {atrasadas.length} preventiva(s) atrasada(s)</strong>
          <span className="kpi-nota">{atrasadas.slice(0, 4).map((o) => `${o.ev.titulo} (${deIso(o.data).toLocaleDateString('pt-BR')})`).join(' · ')}{atrasadas.length > 4 ? ' …' : ''}</span>
        </div>
      )}

      <div className="painel-ti">
        <div className="cartao" style={{ gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao-sec" aria-label="Mês anterior" onClick={() => { const m = new Date(mes.getFullYear(), mes.getMonth() - 1, 1); setMes(m); setDia(iso(m).slice(0, 7) === hoje().slice(0, 7) ? hoje() : iso(m)) }}>‹</button>
            <h3 style={{ flex: 1, textAlign: 'center', textTransform: 'capitalize' }}>{MESES[mes.getMonth()]} {mes.getFullYear()}</h3>
            <button type="button" className="botao-sec" aria-label="Próximo mês" onClick={() => { const m = new Date(mes.getFullYear(), mes.getMonth() + 1, 1); setMes(m); setDia(iso(m).slice(0, 7) === hoje().slice(0, 7) ? hoje() : iso(m)) }}>›</button>
            <button type="button" className="botao-sec" onClick={() => { const d = new Date(); setMes(new Date(d.getFullYear(), d.getMonth(), 1)); setDia(hoje()) }}>Hoje</button>
          </div>
          <div className="calendario" role="grid" aria-label="Calendário">
            {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <div key={d} className="cal-sem">{d}</div>)}
            {dias.map((d) => {
              const lista = ocorr[d] ?? []
              const fora = deIso(d).getMonth() !== mes.getMonth()
              return (
                <button key={d} type="button" role="gridcell" onClick={() => setDia(d)}
                  className={`cal-dia${fora ? ' fora' : ''}${d === hoje() ? ' hoje' : ''}${d === dia ? ' sel' : ''}`}>
                  <span className="cal-num">{deIso(d).getDate()}</span>
                  {lista.slice(0, 3).map((o, i) => (
                    <span key={i} className={`cal-ev${o.feito ? ' feito' : ''}${o.fim > o.inicio ? ' varios' : ''}`} style={{ ['--c' as string]: TIPO_EV[o.ev.tipo]?.cor }}
                      title={o.fim > o.inicio ? `${o.ev.titulo} · ${dataBR(o.inicio)} a ${dataBR(o.fim)}` : o.ev.titulo}>
                      {o.fim > o.inicio && o.data !== o.inicio ? '↳ ' : o.ev.hora ? `${o.ev.hora.slice(0, 5)} ` : ''}{o.ev.titulo}</span>
                  ))}
                  {lista.length > 3 && <span className="cal-mais">+{lista.length - 3}</span>}
                  {(chPorDia[d]?.length ?? 0) > 0 && <span className="cal-ev" style={{ ['--c' as string]: '#d9480f' }}>🛠️ {chPorDia[d].length} chamado(s)</span>}
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {Object.entries(TIPO_EV).map(([k, v]) => <span key={k} className="kpi-nota" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><span style={{ width: 10, height: 10, borderRadius: 5, background: v.cor }} />{v.nome}</span>)}
            <span className="kpi-nota" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><span style={{ width: 10, height: 10, borderRadius: 5, background: '#d9480f' }} />Chamado aberto</span>
          </div>
        </div>

        <div className="cartao" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3>{deIso(dia).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</h3>
            <button type="button" className="botao-sec" style={{ whiteSpace: 'nowrap' }} onClick={() => setNovo(!novo)}>{novo ? 'Fechar' : '+ Evento'}</button>
          </div>
          {novo && <NovoEvento dia={dia} equips={equips} equipe={equipe} filiais={filiais} simulando={simulando} feito={() => { setNovo(false); carregar() }} />}
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          {doDia.length === 0 && !novo && !(chPorDia[dia]?.length) && <p className="kpi-nota">Nada marcado neste dia.</p>}
          {(chPorDia[dia]?.length ?? 0) > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              <strong style={{ fontSize: 14 }}>🛠️ Chamados abertos neste dia</strong>
              {chPorDia[dia].map((c) => (
                <button key={c.id} type="button" className="link-linha" style={{ justifySelf: 'start', textAlign: 'left' }} onClick={() => navigate(`/area/chamados?chamado=${c.id}`)}>
                  #{c.id} · {c.titulo} <span className="kpi-nota">· {c.status.replace('_', ' ')}</span>
                </button>
              ))}
            </div>
          )}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {doDia.map((o) => {
              const eq = o.ev.equipamento_id ? porEq[o.ev.equipamento_id] : undefined
              const atrasada = !o.feito && o.ev.tipo === 'preventiva' && o.fim < hoje()
              const nDias = Math.round((deIso(o.fim).getTime() - deIso(o.inicio).getTime()) / 86400000) + 1
              const diaN = Math.round((deIso(o.data).getTime() - deIso(o.inicio).getTime()) / 86400000) + 1
              return (
                <li key={`${o.ev.id}-${o.data}`} className={`linha-tom ${o.feito ? 'tom-ok' : atrasada ? 'tom-recusa' : 'tom-espera'}`} style={{ display: 'grid', gap: 4 }}>
                  <span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: TIPO_EV[o.ev.tipo]?.cor, marginRight: 6 }} /><strong>{o.ev.hora ? `${o.ev.hora.slice(0, 5)} · ` : ''}{o.ev.titulo}</strong></span>
                  {nDias > 1 && <span className="kpi-nota">📅 {dataBR(o.inicio)} a {dataBR(o.fim)} · <strong>dia {diaN} de {nDias}</strong></span>}
                  <span className="kpi-nota">
                    {TIPO_EV[o.ev.tipo]?.nome}{o.ev.repeticao !== 'nenhuma' ? ` · ${REPETE[o.ev.repeticao].nome.toLowerCase()}` : ''}
                    {o.ev.filial_id ? ` · ${filiais.find((f) => f.id === o.ev.filial_id)?.codigo ?? ''} ${filiais.find((f) => f.id === o.ev.filial_id)?.nome ?? ''}` : ''}
                    {o.ev.responsavel_id ? ` · ${(equipe.find((p) => p.id === o.ev.responsavel_id)?.nome_completo ?? '').split(' ')[0]}` : ''}
                  </span>
                  {eq && <button type="button" className="link-linha" style={{ justifySelf: 'start' }} onClick={() => navigate(`/area/patrimonio?eq=${encodeURIComponent(eq.plaqueta)}`)}>🏷️ {nomeEq(eq)}</button>}
                  {o.ev.descricao && <span className="kpi-nota">{o.ev.descricao}</span>}
                  <span className="tom-texto">{o.feito ? `✔ feito por ${(o.feito.feito_nome ?? '').split(' ')[0]}` : atrasada ? '⚠️ atrasada' : '⏳ a fazer'}</span>
                  <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="botao-sec" onClick={() => marcar(o)}>{o.feito ? 'Desfazer' : '✔ Marcar como feito'}</button>
                    <button type="button" className="botao-sec botao-perigo" onClick={() => excluir(o.ev)}>Excluir</button>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>

      <EstoqueTIResumo />
      <MobilizadosAgora filiais={filiais} />

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <h2 className="grupo-titulo" style={{ margin: 0 }}>Equipamentos que mais dão trabalho</h2>
        {[[90, '90 dias'], [365, '12 meses']].map(([d, n]) => <button key={d} type="button" className={`nivel-btn${periodo === d ? ' ativo' : ''}`} onClick={() => setPeriodo(d as number)}>{n}</button>)}
      </div>
      <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
        <Top titulo="Top 5 · mais chamados" vazio="Nenhum chamado com equipamento no período." cor="#e0a106"
          itens={topCh.map((x) => ({ id: x.id, nome: nomeEq(porEq[x.id]) || `#${x.id}`, valor: x.n, rotulo: `${x.n} chamado(s)`, max: maxCh }))}
          abrir={(id) => porEq[id] && navigate(`/area/patrimonio?eq=${encodeURIComponent(porEq[id].plaqueta)}`)} />
        <Top titulo="Top 5 · maiores gastos" vazio="Nenhuma despesa no período." cor="#d64545"
          itens={topGasto.map((x) => ({ id: x.id, nome: nomeEq(porEq[x.id]) || `#${x.id}`, valor: x.v, rotulo: brl(x.v), max: maxG }))}
          abrir={(id) => porEq[id] && navigate(`/area/patrimonio?eq=${encodeURIComponent(porEq[id].plaqueta)}`)} />
      </section>
    </section>
  )
}

function Top({ titulo, vazio, cor, itens, abrir }: { titulo: string; vazio: string; cor: string; itens: { id: number; nome: string; valor: number; rotulo: string; max: number }[]; abrir: (id: number) => void }) {
  return (
    <div className="cartao" style={{ gap: 10 }}>
      <h3>{titulo}</h3>
      {itens.length === 0 ? <p className="kpi-nota">{vazio}</p> : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
          {itens.map((i, n) => (
            <li key={i.id}>
              <button type="button" onClick={() => abrir(i.id)} style={{ width: '100%', background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'var(--texto)', font: 'inherit', cursor: 'pointer', display: 'grid', gap: 4 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}><span><strong>{n + 1}.</strong> {i.nome}</span><strong>{i.rotulo}</strong></span>
                <span className="barra fina"><span style={{ display: 'block', height: '100%', borderRadius: 5, width: `${(i.valor / i.max) * 100}%`, background: cor }} /></span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function NovoEvento({ dia, equips, equipe, filiais, simulando, feito }: {
  dia: string; equips: Equip[]; equipe: { id: string; nome_completo: string }[]; filiais: { id: number; codigo: string; nome: string }[]; simulando: boolean; feito: () => void
}) {
  const [f, setF] = useState({ titulo: '', tipo: 'preventiva', data: dia, data_fim: '', hora: '', repeticao: 'nenhuma', ate: '', equipamento_id: '', filial_id: '', responsavel_id: '', descricao: '' })
  const [procura, setProcura] = useState('')
  const [erro, setErro] = useState('')
  useEffect(() => { setF((x) => ({ ...x, data: dia, data_fim: x.data_fim && x.data_fim < dia ? '' : x.data_fim })) }, [dia])
  const t = procura.trim().toLowerCase()
  const achados = t ? equips.filter((e) => [e.plaqueta, e.marca, e.modelo, e.tipo].some((v) => v && v.toLowerCase().includes(t))).slice(0, 8) : []
  const eq = equips.find((e) => String(e.id) === f.equipamento_id)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (f.titulo.trim().length < 2) { setErro('Dê um título ao evento.'); return }
    if (f.data_fim && f.data_fim < f.data) { setErro('O último dia não pode ser antes do primeiro.'); return }
    const { error } = await supabase.from('ti_eventos').insert({
      titulo: f.titulo.trim(), tipo: f.tipo, data: f.data, data_fim: f.data_fim && f.data_fim > f.data ? f.data_fim : null, hora: f.hora || null, repeticao: f.repeticao, ate: f.ate || null,
      equipamento_id: f.equipamento_id ? Number(f.equipamento_id) : null, filial_id: f.filial_id ? Number(f.filial_id) : eq?.filial_id ?? null,
      responsavel_id: f.responsavel_id || null, descricao: f.descricao.trim() || null,
    })
    if (error) { setErro('Não foi possível salvar.'); return }
    feito()
  }
  return (
    <form className="form" onSubmit={salvar} noValidate style={{ display: 'grid', gap: 10 }}>
      <div className="campo"><label htmlFor="ev-t">Título</label><input id="ev-t" placeholder="Ex.: Limpeza dos PDVs · Revisão dos nobreaks" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></div>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor="ev-tp">Tipo</label><select id="ev-tp" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(TIPO_EV).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></div>
        <div className="campo curto"><label htmlFor="ev-d">{f.data_fim ? 'Do dia' : 'Data'}</label><input id="ev-d" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value, data_fim: f.data_fim && f.data_fim < e.target.value ? '' : f.data_fim })} /></div>
        <div className="campo curto"><label htmlFor="ev-df">Até o dia (vários dias)</label><input id="ev-df" type="date" min={f.data} value={f.data_fim} onChange={(e) => setF({ ...f, data_fim: e.target.value })} /></div>
        <div className="campo curto"><label htmlFor="ev-h">Hora (opcional)</label><input id="ev-h" type="time" value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} /></div>
      </div>
      {f.data_fim > f.data && <span className="kpi-nota">📅 {Math.round((deIso(f.data_fim).getTime() - deIso(f.data).getTime()) / 86400000) + 1} dias: aparece em todos os dias do calendário, de {dataBR(f.data)} a {dataBR(f.data_fim)}.</span>}
      <div className="form-linha">
        <div className="campo"><label htmlFor="ev-r">Repetir</label><select id="ev-r" value={f.repeticao} onChange={(e) => setF({ ...f, repeticao: e.target.value })}>{Object.entries(REPETE).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></div>
        {f.repeticao !== 'nenhuma' && <div className="campo curto"><label htmlFor="ev-a">Até (opcional)</label><input id="ev-a" type="date" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></div>}
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="ev-f">Filial (opcional)</label><select id="ev-f" value={f.filial_id} onChange={(e) => setF({ ...f, filial_id: e.target.value })}><option value="">—</option>{filiais.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nome}</option>)}</select></div>
        <div className="campo"><label htmlFor="ev-p">Responsável (opcional)</label><select id="ev-p" value={f.responsavel_id} onChange={(e) => setF({ ...f, responsavel_id: e.target.value })}><option value="">—</option>{equipe.map((p) => <option key={p.id} value={p.id}>{p.nome_completo}</option>)}</select></div>
      </div>
      {eq ? (
        <div className="linha-tom tom-ok"><span>🏷️ {nomeEq(eq)}</span><button type="button" className="botao-sec" onClick={() => setF({ ...f, equipamento_id: '' })}>Tirar</button></div>
      ) : (
        <div className="campo"><label htmlFor="ev-e">Equipamento (opcional)</label>
          <input id="ev-e" placeholder="Buscar pela plaqueta ou modelo…" value={procura} onChange={(e) => setProcura(e.target.value)} />
          {achados.length > 0 && <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>{achados.map((x) => <button key={x.id} type="button" className="botao-sec" style={{ justifyContent: 'flex-start', height: 'auto', padding: '8px 12px' }} onClick={() => { setF({ ...f, equipamento_id: String(x.id) }); setProcura('') }}>{nomeEq(x)}</button>)}</div>}
        </div>
      )}
      <div className="campo"><label htmlFor="ev-ds">Observação (opcional)</label><input id="ev-ds" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div><button className="botao" type="submit">Salvar evento</button></div>
    </form>
  )
}
