import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'

// Métricas dos chamados (equipe de TI e master)
interface Ch {
  id: number; status: string; categoria: string; prioridade: string; filial_id: number | null; criado_em: string; atualizado_em: string
  tecnico_id: number | null; aprovacao: string | null; equipamento_id: number | null
}
const ABERTOS = ['aberto', 'em_andamento', 'aguardando']
const horas = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 3600000
const fmtH = (h: number) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h` : `${(h / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`)

function Barras({ titulo, itens, cor = 'var(--acento)', vazio = 'Sem dados no período.' }: { titulo: string; itens: [string, number][]; cor?: string; vazio?: string }) {
  const max = Math.max(1, ...itens.map(([, n]) => n))
  return (
    <div className="cartao" style={{ gap: 10 }}>
      <h3 style={{ margin: 0 }}>{titulo}</h3>
      {itens.length === 0 ? <span className="kpi-nota">{vazio}</span> : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {itens.map(([nome, n]) => (
            <li key={nome} style={{ display: 'grid', gap: 4 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}><span>{nome}</span><strong>{n}</strong></span>
              <div className="barra fina"><div style={{ width: `${(n / max) * 100}%`, background: cor }} /></div>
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
    // abertos por dia (últimos 14 dias)
    const porDia: [string, number][] = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i)
      const fim = d.getTime() + 86400000
      return [d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), lista.filter((c) => { const t = new Date(c.criado_em).getTime(); return t >= d.getTime() && t < fim }).length]
    })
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
      porDia,
    }
  }, [lista, dias, filiais, tecnicos, categorias, prioridades])
  const maxDia = Math.max(1, ...m.porDia.map(([, n]) => n))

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

      <div className="cartao" style={{ gap: 10 }}>
        <h3 style={{ margin: 0 }}>Chamados abertos por dia · últimos 14 dias</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(14, 1fr)', gap: 4, alignItems: 'end', height: 120 }}>
          {m.porDia.map(([d, n]) => (
            <div key={d} title={`${d}: ${n}`} style={{ display: 'grid', alignItems: 'end', height: '100%', gap: 2, textAlign: 'center' }}>
              <span className="kpi-nota" style={{ fontSize: 11 }}>{n || ''}</span>
              <div style={{ height: `${(n / maxDia) * 85}%`, minHeight: n ? 4 : 1, background: n ? 'var(--acento)' : 'var(--borda)', borderRadius: 3 }} />
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(14, 1fr)', gap: 4 }}>
          {m.porDia.map(([d], i) => <span key={d} className="kpi-nota" style={{ fontSize: 10, textAlign: 'center' }}>{i % 2 === 0 ? d : ''}</span>)}
        </div>
      </div>

      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
        <Barras titulo="Por categoria" itens={m.porCategoria} />
        <Barras titulo="Por loja" itens={m.porLoja} />
        <Barras titulo="Por técnico" itens={m.porTecnico} cor="var(--texto-2)" />
        <Barras titulo="Por prioridade" itens={m.porPrioridade} cor="var(--alerta)" />
      </div>
    </section>
  )
}
