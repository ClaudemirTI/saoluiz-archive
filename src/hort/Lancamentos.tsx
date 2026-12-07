import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { FiguraProduto } from './figuras'
import { MOTIVO, qtd, brl, hojeISO, diasAtras, dataBR, nomeProduto } from './comum'
import type { Filial, Produto } from './comum'

// Tudo o que foi lançado na filial, por dia, com quem lançou e o botão de excluir.
type Tipo = 'estoque' | 'perda' | 'pedido'
interface Linha {
  tipo: Tipo; id: number; data: string; produto_id: number; quantidade: number
  quem: string; quando: string; detalhe: string; podeExcluir: boolean; status?: string
  validado: string | null; aguardando: string
}
const NOME_TIPO: Record<Tipo, string> = { estoque: 'Estoque', perda: 'Perda', pedido: 'Pedido' }
const COR_TIPO: Record<Tipo, string> = { estoque: 'ativo', perda: 'inativa', pedido: 'pendente' }
const NOME_STATUS: Record<string, string> = { pendente: 'aguardando comprador', comprar: 'comprar', transferir: 'transferir', recusado: 'recusado' }
const hora = (ts: string) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const primeiro = (n: string | null) => (n ?? '—').split(' ')[0]

export function Lancamentos({ filial, produtos, podeLancar, gerenciar, recarregar }: {
  filial: Filial; produtos: Produto[]; podeLancar: boolean; gerenciar: boolean; recarregar: () => void
}) {
  const { usuario } = useAuth()
  const [dias, setDias] = useState(7)
  const [tipo, setTipo] = useState<'todos' | Tipo>('todos')
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [erro, setErro] = useState('')
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  async function carregar() {
    const desde = diasAtras(dias - 1)
    const hoje = hojeISO()
    const [c, p, pe, f] = await Promise.all([
      supabase.from('hort_contagens').select('id, data, produto_id, quantidade, lancado_por, lancado_nome, lancado_em, validado_nome').eq('filial_id', filial.id).gte('data', desde),
      supabase.from('hort_perdas').select('id, data, produto_id, quantidade, motivo, observacao, custo_unit, lancado_por, lancado_nome, lancado_em, validado_nome').eq('filial_id', filial.id).gte('data', desde),
      supabase.from('hort_pedidos').select('id, data, produto_id, quantidade, pedido_nome, pedido_em, status, transferir_de, resposta, respondido_nome').eq('filial_id', filial.id).gte('data', desde),
      supabase.from('filiais').select('id, codigo, nome'),
    ])
    const nomeFilial = Object.fromEntries(((f.data as { id: number; codigo: string; nome: string }[]) ?? []).map((x) => [x.id, `${x.codigo} · ${x.nome}`]))
    const meu = (por: string, em: string) => podeLancar && por === usuario?.id && em.slice(0, 10) === hoje
    const l: Linha[] = [
      ...((c.data as { id: number; data: string; produto_id: number; quantidade: number; lancado_por: string; lancado_nome: string | null; lancado_em: string; validado_nome: string | null }[]) ?? []).map((x) => ({
        tipo: 'estoque' as Tipo, id: x.id, data: x.data, produto_id: x.produto_id, quantidade: Number(x.quantidade),
        quem: primeiro(x.lancado_nome), quando: x.lancado_em, detalhe: 'contagem', validado: x.validado_nome ? `validado por ${primeiro(x.validado_nome)}` : null, aguardando: 'aguardando aprovação',
        podeExcluir: gerenciar || (meu(x.lancado_por, x.lancado_em) && !x.validado_nome),
      })),
      ...((p.data as { id: number; data: string; produto_id: number; quantidade: number; motivo: string; observacao: string | null; custo_unit: number | null; lancado_por: string; lancado_nome: string | null; lancado_em: string; validado_nome: string | null }[]) ?? []).map((x) => ({
        tipo: 'perda' as Tipo, id: x.id, data: x.data, produto_id: x.produto_id, quantidade: Number(x.quantidade),
        quem: primeiro(x.lancado_nome), quando: x.lancado_em,
        detalhe: [MOTIVO[x.motivo] ?? x.motivo, Number(x.custo_unit) > 0 ? brl(Number(x.quantidade) * Number(x.custo_unit)) : '', x.observacao ?? ''].filter(Boolean).join(' · '),
        validado: x.validado_nome ? `validado por ${primeiro(x.validado_nome)}` : null, aguardando: 'aguardando aprovação',
        podeExcluir: gerenciar || (meu(x.lancado_por, x.lancado_em) && !x.validado_nome),
      })),
      ...((pe.data as { id: number; data: string; produto_id: number; quantidade: number; pedido_nome: string; pedido_em: string; status: string; transferir_de: number | null; resposta: string | null; respondido_nome: string | null }[]) ?? []).map((x) => ({
        tipo: 'pedido' as Tipo, id: x.id, data: x.data, produto_id: x.produto_id, quantidade: Number(x.quantidade),
        quem: primeiro(x.pedido_nome), quando: x.pedido_em, status: x.status,
        detalhe: x.status === 'pendente' ? 'pedido' : (NOME_STATUS[x.status] ?? x.status) + (x.transferir_de ? ` de ${nomeFilial[x.transferir_de] ?? ''}` : '') + (x.resposta ? ` · “${x.resposta}”` : ''),
        validado: x.respondido_nome ? `respondido por ${primeiro(x.respondido_nome)}` : null, aguardando: 'aguardando comprador',
        podeExcluir: x.status === 'pendente' && (podeLancar || gerenciar),
      })),
    ]
    l.sort((a, b) => (a.data === b.data ? b.quando.localeCompare(a.quando) : b.data.localeCompare(a.data)))
    setLinhas(l)
  }
  useEffect(() => { carregar() }, [filial.id, dias])

  async function excluir(l: Linha) {
    const p = porId[l.produto_id]
    if (!window.confirm(`Excluir ${NOME_TIPO[l.tipo].toLowerCase()} de ${qtd(l.quantidade, p?.unidade ?? 'kg')} de ${nomeProduto(p)} (${dataBR(l.data)})?`)) return
    setErro('')
    let error: unknown = null
    if (l.tipo === 'estoque') error = (await supabase.from('hort_contagens').delete().eq('id', l.id).select('id')).error
    else if (l.tipo === 'perda') error = (await supabase.from('hort_perdas').delete().eq('id', l.id).select('id')).error
    else error = (await supabase.rpc('hort_excluir_pedido', { p_id: l.id })).error
    if (error) { setErro('Não foi possível excluir.'); return }
    if (l.tipo !== 'pedido') {
      await supabase.rpc('registrar_atividade', { p_aplicacao: 'estoque_hort', p_acao: l.tipo === 'estoque' ? 'excluiu_contagem_hort' : 'excluiu_perda_hort', p_filial_id: filial.id, p_detalhes: { produto: nomeProduto(p), quantidade: l.quantidade, data: l.data } })
    }
    carregar()
    recarregar()
  }

  async function validar(tipoV: 'estoque' | 'perda', ids: number[], sim = true) {
    if (ids.length === 0) return
    setErro('')
    const { error } = await supabase.rpc('hort_validar', { p_tipo: tipoV, p_ids: ids, p_validar: sim })
    if (error) { setErro('Não foi possível validar.'); return }
    carregar()
  }

  const visiveis = linhas.filter((l) => tipo === 'todos' || l.tipo === tipo)
  const datas = [...new Set(visiveis.map((l) => l.data))]
  const conta = (t: Tipo) => linhas.filter((l) => l.tipo === t).length

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {([['todos', `Tudo (${linhas.length})`], ['estoque', `Estoque (${conta('estoque')})`], ['perda', `Perdas (${conta('perda')})`], ['pedido', `Pedidos (${conta('pedido')})`]] as const).map(([id, nome]) => (
          <button key={id} type="button" className={`nivel-btn${tipo === id ? ' ativo' : ''}`} onClick={() => setTipo(id)}>{nome}</button>
        ))}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {[7, 30].map((d) => <button key={d} type="button" className={`nivel-btn${dias === d ? ' ativo' : ''}`} onClick={() => setDias(d)}>{d} dias</button>)}
        </span>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      {datas.length === 0 && <p className="kpi-nota">Nada lançado nos últimos {dias} dias.</p>}
      {datas.map((d) => (
        <section key={d} className="cartao" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3>{d === hojeISO() ? 'Hoje' : dataBR(d)}</h3>
            {gerenciar && (() => {
              const pend = visiveis.filter((l) => l.data === d && l.tipo !== 'pedido' && !l.validado)
              return pend.length > 0 && (
                <button type="button" className="botao-sec" onClick={() => { validar('estoque', pend.filter((l) => l.tipo === 'estoque').map((l) => l.id)); validar('perda', pend.filter((l) => l.tipo === 'perda').map((l) => l.id)) }}>
                  Validar tudo do dia ({pend.length})
                </button>
              )
            })()}
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {visiveis.filter((l) => l.data === d).map((l) => {
              const p = porId[l.produto_id]
              return (
                <li key={`${l.tipo}-${l.id}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10, background: 'var(--cartao-2)', flexWrap: 'wrap' }}>
                  {p && <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={44} />}
                  <div style={{ display: 'grid', gap: 2, flex: '1 1 220px', minWidth: 0 }}>
                    <span><span className={`etiqueta ${COR_TIPO[l.tipo]}`} style={{ marginRight: 8 }}>{NOME_TIPO[l.tipo]}</span><strong>{qtd(l.quantidade, p?.unidade ?? 'kg')}</strong> · {nomeProduto(p)}</span>
                    <span className="kpi-nota">{l.detalhe} · lançado por {l.quem} às {hora(l.quando)}</span>
                    {l.validado
                      ? <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--acento-texto)' }}>✔ {l.validado}</span>
                      : <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--alerta)' }}>⏳ {l.aguardando}</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {gerenciar && l.tipo !== 'pedido' && (l.validado
                      ? <button type="button" className="botao-sec" onClick={() => validar(l.tipo as 'estoque' | 'perda', [l.id], false)}>Desfazer validação</button>
                      : <button type="button" className="botao-sec" onClick={() => validar(l.tipo as 'estoque' | 'perda', [l.id])}>Validar</button>)}
                    {l.podeExcluir && <button type="button" className="botao-sec botao-perigo" onClick={() => excluir(l)}>Excluir</button>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="kpi-nota">Estoque e perdas ficam “aguardando aprovação” até o gestor ou comprador validar. Quem lançou pode excluir no mesmo dia, enquanto não foi validado. Quem gerencia o Estoque HORT pode excluir sempre. Pedido só pode ser excluído enquanto o comprador não respondeu.</p>
    </>
  )
}
