import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'
import { filhosDe } from '../areas'
import { Ranking } from './EstoqueHort'
import { kg, brl, qtd, dataBR, hojeISO, diasAtras, nomeProduto } from '../hort/comum'
import type { Filial, Saldo, Produto, LinhaPainel } from '../hort/comum'

const PERIODOS = { hoje: 'Hoje', '7': '7 dias', '30': '30 dias', mes: 'Este mês' } as const
type Periodo = keyof typeof PERIODOS

interface Lancs { contagens: number; perdas: number; pedidos: number; aguardando: number }
interface Loja { filial: Filial; saldo?: Saldo; linhas: LinhaPainel[]; lancs: Lancs; perdaValor: number; perdaKg: number; vendaValor: number; vendaKg: number }

const pct = (perda: number, venda: number) => (venda + perda > 0 ? (perda / (venda + perda)) * 100 : null)
const fmtPct = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)

export default function Diretoria() {
  const { nivel } = useAuth()
  const veHort = nivel('estoque_hort') !== 'sem_acesso'
  const apps = filhosDe('diretoria').filter((a) => nivel(a.id) !== 'sem_acesso')
  return (
    <>
      <header className="cabecalho">
        <span>Administrativo · seu acesso: {NOME_NIVEL[nivel('diretoria')]}</span>
        <h1>Diretoria</h1>
      </header>
      {veHort ? <DashHort /> : <div className="aviso aviso-ok">Para ver o painel do HORT, libere “Ver” no Estoque HORT para este usuário.</div>}
      {apps.length > 0 && (
        <section className="grupo-areas" aria-label="Aplicações da Diretoria">
          <h2 className="grupo-titulo">Aplicações da Diretoria</h2>
          <div className="grade">
            {apps.map((f) => (
              <Link key={f.id} to={`/area/${f.id}?de=diretoria`} className="cartao cartao-link">
                <span className="icone">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={f.icone} /></svg>
                </span>
                <div><h3>{f.nome}</h3><p>{f.resumo}</p></div>
                <span className="estado">Abrir →</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function DashHort() {
  const { minhasFiliais, simulando, usuario } = useAuth()
  const [periodo, setPeriodo] = useState<Periodo>('7')
  const [lojas, setLojas] = useState<Loja[]>([])
  const [produtos, setProdutos] = useState<Produto[]>([])
  const [carregando, setCarregando] = useState(true)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  useEffect(() => {
    let vivo = true
    async function carregar() {
      setCarregando(true)
      const fim = hojeISO()
      const inicio = periodo === 'hoje' ? fim : periodo === 'mes' ? `${fim.slice(0, 8)}01` : diasAtras(Number(periodo) - 1)
      const [f, minhas, s, p, cont, perd, ped] = await Promise.all([
        supabase.from('filiais').select('id, codigo, nome, cidade').eq('ativa', true).eq('participa_hort', true).order('codigo'),
        minhasFiliais(),
        supabase.rpc('hort_saldos'),
        supabase.from('hort_produtos').select('*'),
        supabase.from('hort_contagens').select('filial_id, validado_por').gte('data', inicio).lte('data', fim),
        supabase.from('hort_perdas').select('filial_id, validado_por').gte('data', inicio).lte('data', fim),
        supabase.from('hort_pedidos').select('filial_id, status').gte('data', inicio).lte('data', fim),
      ])
      const permitidas = new Set(minhas)
      const filiais = ((f.data as Filial[]) ?? []).filter((x) => permitidas.has(x.id))
      const saldos = Object.fromEntries(((s.data as Saldo[]) ?? []).map((x) => [x.filial_id, x]))
      const paineis = await Promise.all(filiais.map((fl) => supabase.rpc('hort_painel', { p_filial: fl.id, p_inicio: inicio, p_fim: fim })))
      const conta = (lista: { filial_id: number }[] | null, id: number, filtro?: (x: never) => boolean) =>
        (lista ?? []).filter((x) => x.filial_id === id && (!filtro || filtro(x as never))).length
      type C = { filial_id: number; validado_por: string | null }
      type P = { filial_id: number; status: string }
      const r: Loja[] = filiais.map((fl, i) => {
        const linhas = (paineis[i].data as LinhaPainel[]) ?? []
        const soma = (k: keyof LinhaPainel) => linhas.reduce((t, l) => t + Number(l[k]), 0)
        const lancs: Lancs = {
          contagens: conta(cont.data as C[], fl.id),
          perdas: conta(perd.data as C[], fl.id),
          pedidos: conta(ped.data as P[], fl.id),
          aguardando: conta(cont.data as C[], fl.id, (x: C) => !x.validado_por) + conta(perd.data as C[], fl.id, (x: C) => !x.validado_por) + conta(ped.data as P[], fl.id, (x: P) => x.status === 'pendente'),
        }
        return { filial: fl, saldo: saldos[fl.id], linhas, lancs, perdaValor: soma('perda_valor'), perdaKg: soma('perda_kg'), vendaValor: soma('venda_valor'), vendaKg: soma('venda_kg') }
      })
      if (!vivo) return
      setProdutos((p.data as Produto[]) ?? [])
      setLojas(r)
      setCarregando(false)
    }
    carregar()
    return () => { vivo = false }
  }, [periodo, simulando, usuario?.id])

  const t = lojas.reduce((a, l) => ({
    estKg: a.estKg + Number(l.saldo?.kg ?? 0), estValor: a.estValor + Number(l.saldo?.valor ?? 0),
    perdaValor: a.perdaValor + l.perdaValor, perdaKg: a.perdaKg + l.perdaKg, vendaValor: a.vendaValor + l.vendaValor, vendaKg: a.vendaKg + l.vendaKg,
    aguardando: a.aguardando + l.lancs.aguardando,
  }), { estKg: 0, estValor: 0, perdaValor: 0, perdaKg: 0, vendaValor: 0, vendaKg: 0, aguardando: 0 })

  // Top 5 da rede: soma todas as lojas por produto
  const rede = useMemo(() => {
    const m = new Map<number, LinhaPainel>()
    lojas.forEach((l) => l.linhas.forEach((x) => {
      const a = m.get(x.produto_id) ?? { produto_id: x.produto_id, perda_qtd: 0, perda_kg: 0, perda_valor: 0, venda_qtd: 0, venda_kg: 0, venda_valor: 0 }
      m.set(x.produto_id, {
        produto_id: x.produto_id,
        perda_qtd: a.perda_qtd + Number(x.perda_qtd), perda_kg: a.perda_kg + Number(x.perda_kg), perda_valor: a.perda_valor + Number(x.perda_valor),
        venda_qtd: a.venda_qtd + Number(x.venda_qtd), venda_kg: a.venda_kg + Number(x.venda_kg), venda_valor: a.venda_valor + Number(x.venda_valor),
      })
    }))
    return [...m.values()]
  }, [lojas])
  const topPerdas = rede.filter((l) => l.perda_valor > 0 || l.perda_qtd > 0).sort((a, b) => b.perda_valor - a.perda_valor || b.perda_kg - a.perda_kg).slice(0, 5)
  const topVendas = rede.filter((l) => l.venda_qtd > 0).sort((a, b) => b.venda_valor - a.venda_valor || b.venda_kg - a.venda_kg).slice(0, 5)
  const un = (id: number) => porId[id]?.unidade ?? 'kg'
  const ordemPerda = [...lojas].sort((a, b) => b.perdaValor - a.perdaValor || b.perdaKg - a.perdaKg)
  const maxPerda = Math.max(...lojas.map((l) => l.perdaValor || l.perdaKg), 0) || 1
  const porValor = lojas.some((l) => l.perdaValor > 0)

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 className="grupo-titulo" style={{ margin: 0 }}>HORT · todas as lojas</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Período">
          {Object.entries(PERIODOS).map(([k, v]) => (
            <button key={k} type="button" className={`nivel-btn${periodo === k ? ' ativo' : ''}`} onClick={() => setPeriodo(k as Periodo)}>{v}</button>
          ))}
        </div>
      </div>

      <section className="grade" aria-label="Resumo da rede" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Estoque agora</span><span className="kpi-valor">{kg(t.estKg)}</span><span className="kpi-nota">{brl(t.estValor)}</span></div>
        <div className="cartao"><span className="kpi-rotulo">Perdas</span><span className="kpi-valor" style={{ color: t.perdaValor > 0 ? 'var(--alerta)' : undefined }}>{brl(t.perdaValor)}</span><span className="kpi-nota">{kg(t.perdaKg)}</span></div>
        <div className="cartao"><span className="kpi-rotulo">Vendas estimadas</span><span className="kpi-valor">{kg(t.vendaKg)}</span><span className="kpi-nota">{brl(t.vendaValor)} a custo</span></div>
        <div className="cartao"><span className="kpi-rotulo">Perda sobre o giro</span><span className="kpi-valor">{fmtPct(pct(t.perdaValor, t.vendaValor))}</span><span className="kpi-nota">{t.aguardando} lançamento(s) aguardando</span></div>
      </section>

      {carregando && lojas.length === 0 ? <p className="acessos-nota">Carregando…</p> : (
        <>
          <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
            <Ranking titulo="Top 5 perdas da rede" nota="em R$, pelo custo do dia da perda" cor="var(--alerta)" vazio="Nenhuma perda lançada no período."
              itens={topPerdas.map((l) => ({ id: l.produto_id, produto: porId[l.produto_id], nome: nomeProduto(porId[l.produto_id]), valor: l.perda_valor || l.perda_kg, rotulo: brl(l.perda_valor), detalhe: qtd(l.perda_qtd, un(l.produto_id)) }))} />
            <Ranking titulo="Top 5 vendas da rede" nota="estimadas pelos fechamentos de estoque" cor="var(--acento)" vazio="Aparece quando as lojas tiverem pelo menos dois fechamentos."
              itens={topVendas.map((l) => ({ id: l.produto_id, produto: porId[l.produto_id], nome: nomeProduto(porId[l.produto_id]), valor: l.venda_valor || l.venda_kg, rotulo: qtd(l.venda_qtd, un(l.produto_id)), detalhe: brl(l.venda_valor) }))} />
          </section>

          <div className="cartao">
            <div><h3>Perda por loja</h3><p>{porValor ? 'em R$, maior perda primeiro' : 'em kg (as perdas ainda estão sem custo)'}</p></div>
            {ordemPerda.every((l) => l.perdaValor === 0 && l.perdaKg === 0) ? <p className="kpi-nota">Nenhuma perda lançada no período.</p> : (
              <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
                {ordemPerda.map((l) => (
                  <li key={l.filial.id} style={{ display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}>
                      <span><strong>{l.filial.codigo}</strong> · {l.filial.nome}</span>
                      <span><strong>{brl(l.perdaValor)}</strong> <span className="kpi-nota">· {kg(l.perdaKg)} · {fmtPct(pct(l.perdaValor, l.vendaValor))} do giro</span></span>
                    </div>
                    <div className="barra fina"><div style={{ width: `${((porValor ? l.perdaValor : l.perdaKg) / maxPerda) * 100}%`, background: 'var(--alerta)' }} /></div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <h2 className="grupo-titulo">Por loja · toque para abrir o painel da loja</h2>
          <section className="grade" aria-label="Lojas" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {lojas.map((l) => (
              <Link key={l.filial.id} to={`/area/estoque_hort?filial=${l.filial.id}&aba=painel&de=diretoria`} className="cartao cartao-link" style={{ color: 'inherit' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                  <div><h3>{l.filial.nome}</h3><p>Último fechamento: {l.saldo?.ultimo_fechamento ? dataBR(l.saldo.ultimo_fechamento) : 'nenhum ainda'}</p></div>
                  <span className="etiqueta ativo">{l.filial.codigo}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                  <div><span className="kpi-rotulo">Estoque</span><br /><strong>{kg(Number(l.saldo?.kg ?? 0))}</strong><br /><span className="kpi-nota">{brl(Number(l.saldo?.valor ?? 0))}</span></div>
                  <div><span className="kpi-rotulo">Perdas</span><br /><strong style={{ color: l.perdaValor > 0 || l.perdaKg > 0 ? 'var(--alerta)' : undefined }}>{brl(l.perdaValor)}</strong><br /><span className="kpi-nota">{kg(l.perdaKg)}</span></div>
                </div>
                <div className="kpi-nota" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <span>{l.lancs.contagens} contagem(ns)</span><span>{l.lancs.perdas} perda(s)</span><span>{l.lancs.pedidos} pedido(s)</span>
                </div>
                <div className={`linha-tom ${l.lancs.aguardando > 0 ? 'tom-espera' : 'tom-ok'}`} style={{ padding: '6px 10px', borderRadius: 8, fontSize: 13 }}>
                  {l.lancs.aguardando > 0 ? `⏳ ${l.lancs.aguardando} aguardando aprovação` : l.lancs.contagens + l.lancs.perdas + l.lancs.pedidos > 0 ? '✔ tudo aprovado' : 'Sem lançamentos no período'}
                </div>
              </Link>
            ))}
          </section>
        </>
      )}
    </>
  )
}
