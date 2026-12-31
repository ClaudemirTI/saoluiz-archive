import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import Janela from '../components/Janela'
import { useTipoGrafico, SeletorGrafico, Pizza, Linha, CORES_GRAFICO, type Serie } from './Graficos'

// Métricas dos chamados (equipe de TI e master)
interface Ch {
  id: number; status: string; categoria: string; prioridade: string; filial_id: number | null; criado_em: string; atualizado_em: string
  tecnico_id: number | null; aprovacao: string | null; equipamento_id: number | null
}
const ABERTOS = ['aberto', 'em_andamento', 'aguardando']
const horas = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3600000
const fmtH = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h` : `${(h / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`)

function Barras({ titulo, chave, itens, cor = 'var(--acento)', vazio = 'Sem dados no período.' }: { titulo: string; chave: string; itens: [string, number][]; cor?: string; vazio?: string }) {
  const [tipo, setTipo] = useTipoGrafico(`chamados-${chave}`)
  const max = Math.max(1, ...itens.map(([, n]) => n))
  const total = itens.reduce((t, [, n]) => t + n, 0) || 1
  return (
    <div className="cartao" style={{ gap: 10 }}>
      <div className="cartao-topo">
        <h3 style={{ margin: 0 }}>{titulo}</h3>
        <SeletorGrafico tipos={['barras', 'pizza']} valor={tipo} onChange={setTipo} rotulo={titulo} />
      </div>
      {itens.length === 0 ? <span className="kpi-nota">{vazio}</span> : tipo === 'pizza' ? (
        <Pizza itens={itens} centro={{ rotulo: 'Chamados', valor: String(total) }} />
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {itens.map(([nome, n]) => (
            <li key={nome} style={{ display: 'grid', gap: 4 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}><span>{nome}</span><span><strong>{n}</strong> <span className="kpi-nota">· {Math.round((n / total) * 100)}%</span></span></span>
              <div className="barra"><div style={{ width: `${(n / max) * 100}%`, background: cor }} /></div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function DashChamados({ lista, filiais, categorias, prioridades }: {
  lista: Ch[]; filiais: { id: number; codigo: string; nome: string }[]; categorias: Record<string, string>; prioridades: Record<string, string>
}) {
  const [dias, setDias] = useState(30)
  const [tecnicos, setTecnicos] = useState<Record<number, string>>({})
  useEffect(() => {
    supabase.from('ti_tecnicos').select('id, nome, empresa').then(({ data }) =>
      setTecnicos(Object.fromEntries(((data as { id: number; nome: string; empresa: string | null }[]) ?? []).map((t) => [t.id, t.empresa ? `${t.empresa} · ${t.nome}` : t.nome]))))
  }, [])

  const m = useMemo(() => {
    const desde = Date.now() - dias * 86400000
    const doPeriodo = lista.filter((c) => new Date(c.criado_em).getTime() >= desde)
    const resolvidos = doPeriodo.filter((c) => c.status === 'resolvido')
    const tempos = resolvidos.map((c) => horas(c.criado_em, c.atualizado_em)).sort((a, b) => a - b)
    const media = tempos.length ? tempos.reduce((t, h) => t + h, 0) / tempos.length : null
    const em24 = tempos.length ? Math.round((tempos.filter((h) => h <= 24).length / tempos.length) * 100) : null
    const conta = (f: (c: Ch) => string) => Object.entries(doPeriodo.reduce<Record<string, number>>((a, c) => { const k = f(c); a[k] = (a[k] ?? 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1])
    const nomeF = (id: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : 'Sem loja' }
    const parados = lista.filter((c) => ABERTOS.includes(c.status) && horas(c.atualizado_em, new Date().toISOString()) > 48).length
    return {
      abertosAgora: lista.filter((c) => ABERTOS.includes(c.status)).length,
      urgentes: lista.filter((c) => ABERTOS.includes(c.status) && ['alta', 'urgente'].includes(c.prioridade)).length,
      aprovar: lista.filter((c) => c.aprovacao === 'pendente').length,
      parados, noPeriodo: doPeriodo.length, resolvidos: resolvidos.length, media, em24,
      reprovados: doPeriodo.filter((c) => c.aprovacao === 'reprovado').length,
      porCategoria: conta((c) => categorias[c.categoria] ?? c.categoria),
      porLoja: conta((c) => nomeF(c.filial_id)),
      porTecnico: conta((c) => (c.tecnico_id ? tecnicos[c.tecnico_id] ?? 'Técnico' : 'Sem técnico definido')),
      porPrioridade: conta((c) => prioridades[c.prioridade] ?? c.prioridade),
    }
  }, [lista, dias, filiais, tecnicos, categorias, prioridades])

  return (
    <section style={{ display: 'grid', gap: 12 }} aria-label="Métricas dos chamados">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 className="grupo-titulo" style={{ margin: 0 }}>📊 Métricas</h2>
        <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Período">
          {[7, 30, 90, 365].map((d) => <button key={d} type="button" className={`nivel-btn${dias === d ? ' ativo' : ''}`} onClick={() => setDias(d)}>{d === 365 ? '12 meses' : `${d} dias`}</button>)}
        </div>
      </div>

      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        <div className="cartao"><span className="kpi-rotulo">Em aberto agora</span><span className="kpi-valor">{m.abertosAgora}</span><span className="kpi-nota">{m.urgentes} alta/urgente</span></div>
        <div className="cartao"><span className="kpi-rotulo">Parados há +48 h</span><span className="kpi-valor" style={{ color: m.parados ? 'var(--alerta)' : undefined }}>{m.parados}</span><span className="kpi-nota">sem atualização</span></div>
        <div className="cartao"><span className="kpi-rotulo">Abertos no período</span><span className="kpi-valor">{m.noPeriodo}</span><span className="kpi-nota">{m.resolvidos} resolvido(s)</span></div>
        <div className="cartao"><span className="kpi-rotulo">Tempo médio de solução</span><span className="kpi-valor">{m.media == null ? '—' : fmtH(m.media)}</span><span className="kpi-nota">{m.em24 == null ? 'sem resolvidos' : `${m.em24}% em até 24 h`}</span></div>
        <div className="cartao"><span className="kpi-rotulo">Aguardando aprovação</span><span className="kpi-valor">{m.aprovar}</span><span className="kpi-nota">{m.reprovados} reprovado(s) no período</span></div>
      </div>

      <GastosPorLoja filiais={filiais} />

      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
        <Barras titulo="Por categoria" chave="categoria" itens={m.porCategoria} />
        <Barras titulo="Por loja" chave="loja" itens={m.porLoja} />
        <Barras titulo="Por técnico" chave="tecnico" itens={m.porTecnico} cor="var(--texto-2)" />
        <Barras titulo="Por prioridade" chave="prioridade" itens={m.porPrioridade} cor="var(--alerta)" />
      </div>
    </section>
  )
}

// 💰 Gasto da TI por loja: mês a mês ou no ano (serviços/consertos + produtos do estoque usados nos chamados)
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const curto = (v: number) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`)
interface Gasto { filial_id: number | null; mes: number; servicos: number; produtos: number }
interface ItemGasto { filial_id: number | null; data: string; tipo: 'servico' | 'produto'; descricao: string; chamado_id: number | null; valor: number }

function GastosPorLoja({ filiais }: { filiais: { id: number; codigo: string; nome: string }[] }) {
  const hoje = new Date()
  const [modo, setModo] = useState<'mes' | 'ano'>('mes')
  const [ano, setAno] = useState(hoje.getFullYear())
  const [mes, setMes] = useState(hoje.getMonth() + 1)
  const [dados, setDados] = useState<Record<number, Gasto[]>>({})
  const [erro, setErro] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  const [grafico, setGrafico] = useTipoGrafico('chamados-gastos', 'barras', ['barras', 'pizza', 'linha'])
  const [itens, setItens] = useState<Record<string, ItemGasto[] | 'erro'>>({})
  const chavePeriodo = modo === 'mes' ? `${ano}-${mes}` : String(ano)
  useEffect(() => { setAberta(null) }, [chavePeriodo])
  useEffect(() => {
    if (!aberta || itens[chavePeriodo]) return
    supabase.rpc('ti_gastos_detalhe', { p_ano: ano, p_mes: modo === 'mes' ? mes : null }).then(({ data, error }) =>
      setItens((d) => ({ ...d, [chavePeriodo]: error ? 'erro' : ((data as ItemGasto[]) ?? []).map((x) => ({ ...x, valor: Number(x.valor) })) })))
  }, [aberta, chavePeriodo]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    for (const a of [ano, ano - 1]) {
      if (dados[a]) continue
      supabase.rpc('ti_gastos', { p_ano: a }).then(({ data, error }) => {
        if (error) { setErro(true); return }
        setDados((d) => ({ ...d, [a]: ((data as Gasto[]) ?? []).map((g) => ({ ...g, servicos: Number(g.servicos), produtos: Number(g.produtos) })) }))
      })
    }
  }, [ano]) // eslint-disable-line react-hooks/exhaustive-deps

  const nomeF = (id: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : 'Sem loja' }
  const doAno = dados[ano] ?? []
  const filtro = (lista: Gasto[], m?: number) => lista.filter((g) => m == null || g.mes === m)
  const somar = (lista: Gasto[]) => lista.reduce((t, g) => t + g.servicos + g.produtos, 0)
  const atual = modo === 'mes' ? filtro(doAno, mes) : doAno
  const anterior = modo === 'mes' ? (mes === 1 ? filtro(dados[ano - 1] ?? [], 12) : filtro(doAno, mes - 1)) : dados[ano - 1] ?? []
  const total = somar(atual), totalAnt = somar(anterior)
  const porLoja = Object.values(atual.reduce<Record<string, { id: number | null; nome: string; s: number; p: number }>>((acc, g) => {
    const k = String(g.filial_id ?? 'sem'); acc[k] = acc[k] ?? { id: g.filial_id, nome: nomeF(g.filial_id), s: 0, p: 0 }; acc[k].s += g.servicos; acc[k].p += g.produtos; return acc
  }, {})).sort((a, b) => b.s + b.p - (a.s + a.p))
  const maxLoja = Math.max(1, ...porLoja.map((l) => l.s + l.p))
  const porMes = Array.from({ length: 12 }, (_, i) => somar(filtro(doAno, i + 1)))
  const maxMes = Math.max(1, ...porMes)
  const variacao = totalAnt > 0 ? Math.round(((total - totalAnt) / totalAnt) * 100) : null
  const nomePeriodo = modo === 'mes' ? `${MESES[mes - 1]} de ${ano}` : String(ano)
  const nomeAnt = modo === 'mes' ? MESES[(mes + 10) % 12] : String(ano - 1)
  const voltar = () => { if (modo === 'ano') setAno(ano - 1); else if (mes === 1) { setMes(12); setAno(ano - 1) } else setMes(mes - 1) }
  const avancar = () => { if (modo === 'ano') setAno(ano + 1); else if (mes === 12) { setMes(1); setAno(ano + 1) } else setMes(mes + 1) }
  const noFim = modo === 'ano' ? ano >= hoje.getFullYear() : ano > hoje.getFullYear() || (ano === hoje.getFullYear() && mes >= hoje.getMonth() + 1)
  const COR_S = 'var(--texto-2)', COR_P = 'var(--acento)'
  // linha: 12 meses do ano, uma linha por loja (as 5 que mais gastaram no ano) + total tracejado
  const series: Serie[] = (() => {
    const lojas = Object.values(doAno.reduce<Record<string, { id: number | null; nome: string; t: number; v: number[] }>>((acc, g) => {
      const k = String(g.filial_id ?? 'sem'); acc[k] = acc[k] ?? { id: g.filial_id, nome: nomeF(g.filial_id), t: 0, v: Array(12).fill(0) }
      const val = g.servicos + g.produtos; acc[k].t += val; acc[k].v[g.mes - 1] += val; return acc
    }, {})).sort((a, b) => b.t - a.t)
    const top = lojas.slice(0, 5).map((l, i) => ({ nome: l.nome, valores: l.v, cor: CORES_GRAFICO[i] }))
    return lojas.length > 1 ? [...top, { nome: 'Total', valores: porMes, cor: 'var(--texto)', tracejada: true }] : top
  })()

  return (
    <div className="cartao" style={{ gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>💰 Gasto da TI por loja</h3>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <SeletorGrafico tipos={['barras', 'pizza', 'linha']} valor={grafico} onChange={setGrafico} rotulo="Gasto da TI por loja" />
          <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Mensal ou anual">
            <button type="button" className={`nivel-btn${modo === 'mes' ? ' ativo' : ''}`} onClick={() => setModo('mes')}>Mensal</button>
            <button type="button" className={`nivel-btn${modo === 'ano' ? ' ativo' : ''}`} onClick={() => setModo('ano')}>Anual</button>
          </div>
          <button type="button" className="nivel-btn" onClick={voltar} aria-label="Período anterior">‹</button>
          <strong style={{ minWidth: 150, textAlign: 'center', textTransform: 'capitalize' }}>{nomePeriodo}</strong>
          <button type="button" className="nivel-btn" onClick={avancar} disabled={noFim} aria-label="Próximo período">›</button>
        </div>
      </div>
      {erro ? <span className="kpi-nota">Não foi possível carregar os gastos.</span> : !dados[ano] ? <span className="kpi-nota">Carregando…</span> : (
        <>
          <div style={{ display: 'flex', gap: 16, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className="kpi-valor">{brl(total)}</span>
            {variacao != null && <span className="kpi-nota" style={{ color: variacao > 0 ? 'var(--alerta)' : '#2f9e5b', fontWeight: 700 }}>{variacao > 0 ? '▲' : variacao < 0 ? '▼' : '='} {Math.abs(variacao)}% em relação a {nomeAnt}</span>}
            {variacao == null && totalAnt === 0 && total > 0 && <span className="kpi-nota">sem gasto em {nomeAnt}</span>}
          </div>
          {grafico === 'pizza' && porLoja.length > 0 && <Pizza itens={porLoja.map((l) => [l.nome, l.s + l.p])} formatar={brl} centro={{ rotulo: 'Total', valor: curto(total) }} />}
          {grafico === 'linha' && (series.length === 0 ? <span className="kpi-nota">Nenhum gasto em {ano}.</span> : (
            <>
              <span className="kpi-nota">Evolução mês a mês em {ano}{modo === 'mes' ? ` · ${MESES[mes - 1]} marcado` : ''} (toque num ponto para abrir o mês)</span>
              <Linha series={series} rotulos={MESES.map((x) => x[0].toUpperCase() + x.slice(1, 3))} formatar={brl} destaque={modo === 'mes' ? mes - 1 : undefined} onPonto={(i) => { setMes(i + 1); setModo('mes') }} />
            </>
          ))}
          {grafico === 'barras' && <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13 }}>
            <span><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: COR_S, verticalAlign: 'middle' }} /> Serviços e consertos</span>
            <span><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: COR_P, verticalAlign: 'middle' }} /> Produtos do estoque usados</span>
          </div>}
          {porLoja.length === 0 ? <span className="kpi-nota">Nenhum gasto em {nomePeriodo}.</span> : (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
              {porLoja.map((l) => {
                const v = l.s + l.p
                const chave = String(l.id ?? 'sem')
                return (
                  <li key={String(l.id ?? 'sem')} style={{ display: 'grid', gap: 4 }} title={`Serviços ${brl(l.s)} · Produtos ${brl(l.p)}`}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14, flexWrap: 'wrap' }}>
                      <span>{l.nome}</span>
                      <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span><strong>{brl(v)}</strong> <span className="kpi-nota">· {total ? Math.round((v / total) * 100) : 0}%</span></span>
                        <button type="button" className="nivel-btn" style={{ padding: '2px 10px', fontSize: 12 }} aria-expanded={aberta === chave} onClick={() => setAberta(chave)}>Ver detalhes</button>
                      </span>
                    </span>
                    {grafico === 'barras' && <div style={{ height: 16, borderRadius: 6, background: 'var(--cartao-3)', overflow: 'hidden', display: 'flex' }}>
                      <div style={{ width: `${(l.s / maxLoja) * 100}%`, background: COR_S }} />
                      <div style={{ width: `${(l.p / maxLoja) * 100}%`, background: COR_P }} />
                    </div>}
                  </li>
                )
              })}
            </ol>
          )}
          {aberta && (() => {
            const l = porLoja.find((x) => String(x.id ?? 'sem') === aberta)
            if (!l) return null
            const lista = itens[chavePeriodo]
            const linhas = Array.isArray(lista) ? lista.filter((x) => (x.filial_id ?? null) === (l.id ?? null)) : []
            return (
              <Janela fechar={() => setAberta(null)} largura={900} rotulo={`Gastos da TI · ${l.nome}`}>
                <div className="cartao" style={{ gap: 12 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>💰 {l.nome}</h3>
                    <span className="kpi-nota" style={{ textTransform: 'capitalize' }}>Gastos da TI · {nomePeriodo}</span>
                  </div>
                  <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                    <div className="linha-tom" style={{ display: 'grid' }}><span className="kpi-nota">Total</span><strong style={{ fontSize: 20 }}>{brl(l.s + l.p)}</strong></div>
                    <div className="linha-tom" style={{ display: 'grid' }}><span className="kpi-nota"><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: COR_S, marginRight: 4 }} />Serviços e consertos</span><strong style={{ fontSize: 18 }}>{brl(l.s)}</strong></div>
                    <div className="linha-tom" style={{ display: 'grid' }}><span className="kpi-nota"><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: COR_P, marginRight: 4 }} />Produtos do estoque</span><strong style={{ fontSize: 18 }}>{brl(l.p)}</strong></div>
                  </div>
                  {!lista ? <span className="kpi-nota">Carregando…</span> : lista === 'erro' ? <span className="kpi-nota">Não foi possível carregar os detalhes.</span> : linhas.length === 0 ? <span className="kpi-nota">Nenhum lançamento.</span> : (
                    <div className="tabela-box">
                      <table className="tabela-relatorio">
                        <thead><tr><th>Data</th><th>O quê</th><th>Chamado</th><th style={{ textAlign: 'right' }}>Valor</th></tr></thead>
                        <tbody>
                          {linhas.map((x, i) => (
                            <tr key={i}>
                              <td style={{ whiteSpace: 'nowrap' }}>{x.data.split('-').reverse().join('/')}</td>
                              <td><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: x.tipo === 'produto' ? COR_P : COR_S, marginRight: 6 }} aria-hidden="true" />{x.tipo === 'produto' ? 'Produto do estoque: ' : 'Serviço: '}{x.descricao}</td>
                              <td>{x.chamado_id ? `#${x.chamado_id}` : '—'}</td>
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{brl(x.valor)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot><tr><td colSpan={3} style={{ fontWeight: 800 }}>{linhas.length} lançamento(s)</td><td style={{ textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap' }}>{brl(linhas.reduce((t, x) => t + x.valor, 0))}</td></tr></tfoot>
                      </table>
                    </div>
                  )}
                </div>
              </Janela>
            )
          })()}
          {modo === 'ano' && grafico === 'barras' && (
            <div style={{ display: 'grid', gap: 4 }}>
              <span className="kpi-nota">Mês a mês em {ano} (toque num mês para ver por loja)</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 6, alignItems: 'end', height: 130 }}>
                {porMes.map((v, i) => (
                  <button key={i} type="button" onClick={() => { setMes(i + 1); setModo('mes') }} title={`${MESES[i]}: ${brl(v)}`}
                    style={{ display: 'grid', alignItems: 'end', height: '100%', gap: 2, background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'center' }}>
                    <span className="kpi-nota" style={{ fontSize: 10 }}>{v ? curto(v) : ''}</span>
                    <div style={{ height: `${(v / maxMes) * 80}%`, minHeight: v ? 4 : 2, background: v ? COR_P : 'var(--borda)', borderRadius: 4 }} />
                  </button>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', gap: 6 }}>
                {MESES.map((m) => <span key={m} className="kpi-nota" style={{ fontSize: 11, textAlign: 'center', textTransform: 'capitalize' }}>{m.slice(0, 3)}</span>)}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
