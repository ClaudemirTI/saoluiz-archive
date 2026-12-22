import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { hojeISO, diasAtras } from '../hort/comum'

// Relatórios da TI para imprimir (ou salvar em PDF pela impressão do navegador)
type Tipo = 'chamados' | 'despesas' | 'inventario' | 'produtos'
const TITULOS: Record<Tipo, string> = { chamados: 'Chamados', despesas: 'Despesas por equipamento', inventario: 'Inventário por loja e setor', produtos: 'Estoque TI · produtos' }
interface Filial { id: number; codigo: string; nome: string }
interface Setor { id: number; nome: string }
const brl = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dt = (s?: string | null) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—')
const STATUS: Record<string, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', aguardando: 'Aguardando', resolvido: 'Resolvido', cancelado: 'Cancelado' }
const SIT: Record<string, string> = { em_uso: 'Em uso', reserva: 'Reserva', manutencao: 'Em conserto', baixado: 'Baixado', mobilizado: 'Mobilizado' }
const DESP: Record<string, string> = { peca: 'Peça', servico: 'Serviço', suprimento: 'Suprimento', outro: 'Outro' }

type Linha = (string | number)[]

export function Relatorios({ filiais, setores }: { filiais: Filial[]; setores: Setor[] }) {
  const [tipo, setTipo] = useState<Tipo>('chamados')
  const [de, setDe] = useState(diasAtras(29))
  const [ate, setAte] = useState(hojeISO())
  const [filial, setFilial] = useState('')
  const [cab, setCab] = useState<string[]>([])
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [rodape, setRodape] = useState('')
  const [carregando, setCarregando] = useState(false)
  const nomeF = (id?: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : '—' }
  const nomeS = (id?: number | null) => setores.find((x) => x.id === id)?.nome ?? '—'
  const usaPeriodo = tipo === 'chamados' || tipo === 'despesas'

  useEffect(() => {
    let vivo = true
    async function gerar() {
      setCarregando(true)
      const fimDia = `${ate}T23:59:59-03:00`
      if (tipo === 'chamados') {
        let q = supabase.from('chamados').select('id, titulo, status, criado_em, filial_id, equipamento_id, tecnico_id, aprovacao').gte('criado_em', `${de}T00:00:00-03:00`).lte('criado_em', fimDia).order('criado_em')
        if (filial) q = q.eq('filial_id', Number(filial))
        const [{ data }, { data: tec }, { data: eqs }] = await Promise.all([q, supabase.from('ti_tecnicos').select('id, nome, empresa'), supabase.from('ti_equipamentos').select('id, plaqueta')])
        const t = Object.fromEntries(((tec as { id: number; nome: string; empresa: string | null }[]) ?? []).map((x) => [x.id, x.empresa ? `${x.empresa} · ${x.nome}` : x.nome]))
        const e = Object.fromEntries(((eqs as { id: number; plaqueta: string }[]) ?? []).map((x) => [x.id, x.plaqueta]))
        const l = (data as { id: number; titulo: string; status: string; criado_em: string; filial_id: number | null; equipamento_id: number | null; tecnico_id: number | null; aprovacao: string | null }[]) ?? []
        if (!vivo) return
        setCab(['#', 'Data', 'Loja', 'Equip.', 'Assunto', 'Situação', 'Técnico'])
        setLinhas(l.map((c) => [c.id, dt(c.criado_em), nomeF(c.filial_id), c.equipamento_id ? e[c.equipamento_id] ?? '—' : '—', c.titulo, `${STATUS[c.status] ?? c.status}${c.aprovacao === 'pendente' ? ' (aguard. aprovação)' : ''}`, c.tecnico_id ? t[c.tecnico_id] ?? '—' : '—']))
        const porTec = l.reduce<Record<string, number>>((a, c) => { const k = c.tecnico_id ? t[c.tecnico_id] ?? '—' : 'Sem técnico'; a[k] = (a[k] ?? 0) + 1; return a }, {})
        setRodape(`${l.length} chamado(s) · ${l.filter((c) => c.status === 'resolvido').length} resolvido(s) · por técnico: ${Object.entries(porTec).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}`)
      } else if (tipo === 'despesas') {
        const { data } = await supabase.from('ti_despesas').select('data, tipo, descricao, valor, fornecedor, nota, chamado_id, ti_equipamentos(plaqueta, filial_id)').gte('data', de).lte('data', ate).order('data')
        let l = (data as unknown as { data: string; tipo: string; descricao: string; valor: number; fornecedor: string | null; nota: string | null; chamado_id: number | null; ti_equipamentos: { plaqueta: string; filial_id: number } | null }[]) ?? []
        if (filial) l = l.filter((x) => x.ti_equipamentos?.filial_id === Number(filial))
        if (!vivo) return
        setCab(['Data', 'Loja', 'Equip.', 'Tipo', 'Descrição', 'Fornecedor / NF', 'Chamado', 'Valor'])
        setLinhas(l.map((d) => [dt(d.data), nomeF(d.ti_equipamentos?.filial_id), d.ti_equipamentos?.plaqueta ?? '—', DESP[d.tipo] ?? d.tipo, d.descricao, [d.fornecedor, d.nota && `NF ${d.nota}`].filter(Boolean).join(' · ') || '—', d.chamado_id ? `#${d.chamado_id}` : '—', brl(d.valor)]))
        setRodape(`${l.length} despesa(s) · total ${brl(l.reduce((t, d) => t + Number(d.valor), 0))}`)
      } else if (tipo === 'inventario') {
        let q = supabase.from('ti_equipamentos').select('plaqueta, tipo, marca, modelo, numero_serie, filial_id, setor_id, situacao, responsavel, compra_valor').neq('situacao', 'baixado').order('filial_id').order('setor_id').order('plaqueta')
        if (filial) q = q.eq('filial_id', Number(filial))
        const { data } = await q
        const l = (data as { plaqueta: string; tipo: string; marca: string | null; modelo: string | null; numero_serie: string | null; filial_id: number; setor_id: number | null; situacao: string; responsavel: string | null; compra_valor: number | null }[]) ?? []
        if (!vivo) return
        setCab(['Loja', 'Setor', 'Plaqueta', 'Equipamento', 'Nº série', 'Situação', 'Responsável', 'Valor'])
        setLinhas(l.map((e) => [nomeF(e.filial_id), nomeS(e.setor_id), e.plaqueta, [e.tipo, e.marca, e.modelo].filter(Boolean).join(' · '), e.numero_serie ?? '—', SIT[e.situacao] ?? e.situacao, e.responsavel ?? '—', e.compra_valor != null ? brl(e.compra_valor) : '—']))
        setRodape(`${l.length} equipamento(s) · valor imobilizado ${brl(l.reduce((t, e) => t + Number(e.compra_valor ?? 0), 0))}`)
      } else {
        const { data } = await supabase.from('ti_produtos').select('nome, marca, modelo, categoria, unidade, quantidade, estoque_minimo, custo_medio, ativo').eq('ativo', true).order('nome')
        const l = (data as { nome: string; marca: string | null; modelo: string | null; categoria: string | null; unidade: string; quantidade: number; estoque_minimo: number; custo_medio: number }[]) ?? []
        if (!vivo) return
        setCab(['Produto', 'Marca / modelo', 'Categoria', 'Quantidade', 'Mínimo', 'Custo médio', 'Total', 'Situação'])
        setLinhas(l.map((p) => [p.nome, [p.marca, p.modelo].filter(Boolean).join(' ') || '—', p.categoria ?? '—', `${Number(p.quantidade).toLocaleString('pt-BR')} ${p.unidade}`, `${Number(p.estoque_minimo).toLocaleString('pt-BR')} ${p.unidade}`, brl(p.custo_medio), brl(Number(p.quantidade) * Number(p.custo_medio)), p.estoque_minimo > 0 && Number(p.quantidade) <= Number(p.estoque_minimo) ? 'COMPRAR' : 'ok']))
        setRodape(`${l.length} produto(s) · valor em estoque ${brl(l.reduce((t, p) => t + Number(p.quantidade) * Number(p.custo_medio), 0))}`)
      }
      setCarregando(false)
    }
    gerar()
    return () => { vivo = false }
  }, [tipo, de, ate, filial, filiais.length])

  return (
    <>
      <div className="form-linha" style={{ alignItems: 'flex-end' }}>
        <div className="campo"><label htmlFor="rel-tipo">Relatório</label>
          <select id="rel-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>{Object.entries(TITULOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {tipo !== 'produtos' && <div className="campo"><label htmlFor="rel-fil">Loja</label>
          <select id="rel-fil" value={filial} onChange={(e) => setFilial(e.target.value)}><option value="">Todas</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}</select></div>}
        {usaPeriodo && <div className="campo curto"><label htmlFor="rel-de">De</label><input id="rel-de" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>}
        {usaPeriodo && <div className="campo curto"><label htmlFor="rel-ate">Até</label><input id="rel-ate" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>}
        <button type="button" className="botao" onClick={() => window.print()} disabled={carregando}>🖨️ Imprimir</button>
      </div>
      <span className="kpi-nota">Na janela de impressão dá para escolher "Salvar como PDF".</span>

      <div className="relatorio-print cartao" style={{ overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>São Luiz · {TITULOS[tipo]}</h3>
          <span className="kpi-nota">{usaPeriodo ? `${dt(de)} a ${dt(ate)} · ` : ''}{filial && tipo !== 'produtos' ? nomeF(Number(filial)) : tipo === 'produtos' ? '' : 'Todas as lojas'} · emitido em {new Date().toLocaleString('pt-BR')}</span>
        </div>
        {carregando ? <p className="kpi-nota">Gerando…</p> : linhas.length === 0 ? <p className="kpi-nota">Nada no período.</p> : (
          <table className="tabela-relatorio">
            <thead><tr>{cab.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{linhas.map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
          </table>
        )}
        <strong style={{ fontSize: 14 }}>{rodape}</strong>
      </div>
    </>
  )
}
