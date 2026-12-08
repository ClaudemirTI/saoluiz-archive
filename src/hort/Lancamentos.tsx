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
  validado: string | null; aguardando: string; foto?: string | null
}
const NOME_TIPO: Record<Tipo, string> = { estoque: 'Estoque', perda: 'Perda', pedido: 'Pedido' }
const COR_TIPO: Record<Tipo, string> = { estoque: 'ativo', perda: 'inativa', pedido: 'pendente' }
const NOME_STATUS: Record<string, string> = { pendente: 'aguardando comprador', comprar: 'comprar', transferir: 'transferir', recusado: 'recusado' }
interface Exclusao { id: number; tipo: Tipo; registro_id: number; descricao: string; motivo: string; pedido_nome: string; pedido_em: string; status: string; decidido_nome: string | null; decidido_em: string | null }
const hora = (ts: string) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const primeiro = (n: string | null) => (n ?? '—').split(' ')[0]
interface Auditoria { id: number; tipo: Tipo; data: string; produto_id: number | null; quantidade: number | null; foto_path: string | null; dados: Record<string, unknown>; excluido_nome: string | null; excluido_em: string; motivo: string | null }
// Cor de fundo pela situação: aprovado (verde claro), aguardando (âmbar claro), recusado/excluído (vermelho claro)
const tomDe = (l: { tipo: Tipo; status?: string; validado: string | null }) =>
  l.tipo === 'pedido' ? (l.status === 'pendente' ? 'tom-espera' : l.status === 'recusado' ? 'tom-recusa' : 'tom-ok') : (l.validado ? 'tom-ok' : 'tom-espera')

export function Lancamentos({ filial, produtos, podeLancar, gerenciar, recarregar }: {
  filial: Filial; produtos: Produto[]; podeLancar: boolean; gerenciar: boolean; recarregar: () => void
}) {
  const { simulando } = useAuth()
  const [dias, setDias] = useState(7)
  const [tipo, setTipo] = useState<'todos' | Tipo | 'excluidos'>('todos')
  const [auditoria, setAuditoria] = useState<Auditoria[]>([])
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [erro, setErro] = useState('')
  const [exclusoes, setExclusoes] = useState<Exclusao[]>([])
  const [fotos, setFotos] = useState<Record<string, string>>({})
  const [ampliada, setAmpliada] = useState<{ url: string; titulo: string } | null>(null)
  const porId = useMemo(() => Object.fromEntries(produtos.map((p) => [p.id, p])), [produtos])

  async function carregar() {
    const desde = diasAtras(dias - 1)
    const [c, p, pe, f, ex, au] = await Promise.all([
      supabase.from('hort_contagens').select('id, data, produto_id, quantidade, lancado_por, lancado_nome, lancado_em, validado_nome').eq('filial_id', filial.id).gte('data', desde),
      supabase.from('hort_perdas').select('id, data, produto_id, quantidade, motivo, observacao, custo_unit, lancado_por, lancado_nome, lancado_em, validado_nome, foto_path').eq('filial_id', filial.id).gte('data', desde),
      supabase.from('hort_pedidos').select('id, data, produto_id, quantidade, pedido_nome, pedido_em, status, transferir_de, resposta, respondido_nome').eq('filial_id', filial.id).gte('data', desde),
      supabase.from('filiais').select('id, codigo, nome'),
      supabase.from('hort_exclusoes').select('*').eq('filial_id', filial.id).gte('pedido_em', `${desde}T00:00:00`).order('pedido_em', { ascending: false }),
      supabase.from('hort_auditoria').select('id, tipo, data, produto_id, quantidade, foto_path, dados, excluido_nome, excluido_em, motivo').eq('filial_id', filial.id).gte('excluido_em', `${desde}T00:00:00`).order('excluido_em', { ascending: false }),
    ])
    const aud = (au.data as Auditoria[]) ?? []
    setAuditoria(aud)
    setExclusoes((ex.data as Exclusao[]) ?? [])
    const nomeFilial = Object.fromEntries(((f.data as { id: number; codigo: string; nome: string }[]) ?? []).map((x) => [x.id, `${x.codigo} · ${x.nome}`]))
    const l: Linha[] = [
      ...((c.data as { id: number; data: string; produto_id: number; quantidade: number; lancado_por: string; lancado_nome: string | null; lancado_em: string; validado_nome: string | null }[]) ?? []).map((x) => ({
        tipo: 'estoque' as Tipo, id: x.id, data: x.data, produto_id: x.produto_id, quantidade: Number(x.quantidade),
        quem: primeiro(x.lancado_nome), quando: x.lancado_em, detalhe: 'contagem', validado: x.validado_nome ? `validado por ${primeiro(x.validado_nome)}` : null, aguardando: 'aguardando aprovação',
        podeExcluir: gerenciar,
      })),
      ...((p.data as { id: number; data: string; produto_id: number; quantidade: number; motivo: string; observacao: string | null; custo_unit: number | null; lancado_por: string; lancado_nome: string | null; lancado_em: string; validado_nome: string | null; foto_path: string | null }[]) ?? []).map((x) => ({
        tipo: 'perda' as Tipo, foto: x.foto_path, id: x.id, data: x.data, produto_id: x.produto_id, quantidade: Number(x.quantidade),
        quem: primeiro(x.lancado_nome), quando: x.lancado_em,
        detalhe: [MOTIVO[x.motivo] ?? x.motivo, Number(x.custo_unit) > 0 ? brl(Number(x.quantidade) * Number(x.custo_unit)) : '', x.observacao ?? ''].filter(Boolean).join(' · '),
        validado: x.validado_nome ? `validado por ${primeiro(x.validado_nome)}` : null, aguardando: 'aguardando aprovação',
        podeExcluir: gerenciar,
      })),
      ...((pe.data as { id: number; data: string; produto_id: number; quantidade: number; pedido_nome: string; pedido_em: string; status: string; transferir_de: number | null; resposta: string | null; respondido_nome: string | null }[]) ?? []).map((x) => ({
        tipo: 'pedido' as Tipo, id: x.id, data: x.data, produto_id: x.produto_id, quantidade: Number(x.quantidade),
        quem: primeiro(x.pedido_nome), quando: x.pedido_em, status: x.status,
        detalhe: x.status === 'pendente' ? 'pedido' : (NOME_STATUS[x.status] ?? x.status) + (x.transferir_de ? ` de ${nomeFilial[x.transferir_de] ?? ''}` : '') + (x.resposta ? ` · “${x.resposta}”` : ''),
        validado: x.respondido_nome ? `respondido por ${primeiro(x.respondido_nome)}` : null, aguardando: 'aguardando comprador',
        podeExcluir: gerenciar,
      })),
    ]
    // links temporários das fotos das perdas (pasta privada)
    const caminhos = [...l.map((x) => x.foto), ...aud.map((x) => x.foto_path)].filter((x): x is string => !!x)
    if (caminhos.length) {
      const { data: assinadas } = await supabase.storage.from('hort-perdas').createSignedUrls(caminhos, 3600)
      setFotos(Object.fromEntries((assinadas ?? []).filter((a) => a.signedUrl).map((a) => [a.path ?? '', a.signedUrl as string])))
    }
    l.sort((a, b) => (a.data === b.data ? b.quando.localeCompare(a.quando) : b.data.localeCompare(a.data)))
    setLinhas(l)
  }
  useEffect(() => { carregar() }, [filial.id, dias])

  async function excluir(l: Linha) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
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

  async function pedirExclusao(l: Linha) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const p = porId[l.produto_id]
    const motivo = window.prompt(`Por que excluir ${NOME_TIPO[l.tipo].toLowerCase()} de ${qtd(l.quantidade, p?.unidade ?? 'kg')} de ${nomeProduto(p)}?\n\nO master ou o comprador precisa aprovar.`)
    if (motivo == null) return
    if (motivo.trim().length < 3) { setErro('Escreva o motivo da exclusão.'); return }
    setErro('')
    const { error } = await supabase.rpc('hort_pedir_exclusao', { p_tipo: l.tipo, p_id: l.id, p_motivo: motivo.trim() })
    if (error) { setErro(error.message.includes('já existe') ? 'Já existe um pedido de exclusão aguardando para este lançamento.' : 'Não foi possível pedir a exclusão.'); return }
    carregar()
  }

  async function decidir(e: Exclusao, aprovar: boolean) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (aprovar && !window.confirm(`Aprovar e apagar?\n\n${e.descricao}\nMotivo: ${e.motivo}`)) return
    setErro('')
    const { error } = await supabase.rpc('hort_decidir_exclusao', { p_id: e.id, p_aprovar: aprovar })
    if (error) { setErro('Não foi possível registrar a decisão.'); return }
    carregar()
    recarregar()
  }

  async function validar(tipoV: 'estoque' | 'perda', ids: number[], sim = true) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (ids.length === 0) return
    setErro('')
    const { error } = await supabase.rpc('hort_validar', { p_tipo: tipoV, p_ids: ids, p_validar: sim })
    if (error) { setErro('Não foi possível validar.'); return }
    carregar()
  }

  const pendenteDe = (l: Linha) => exclusoes.find((e) => e.status === 'pendente' && e.tipo === l.tipo && e.registro_id === l.id)
  const visiveis = tipo === 'excluidos' ? [] : linhas.filter((l) => tipo === 'todos' || l.tipo === tipo)
  const datas = [...new Set(visiveis.map((l) => l.data))]
  const conta = (t: Tipo) => linhas.filter((l) => l.tipo === t).length

  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {([['todos', `Tudo (${linhas.length})`], ['estoque', `Estoque (${conta('estoque')})`], ['perda', `Perdas (${conta('perda')})`], ['pedido', `Pedidos (${conta('pedido')})`], ['excluidos', `Excluídos (${auditoria.length})`]] as const).map(([id, nome]) => (
          <button key={id} type="button" className={`nivel-btn${tipo === id ? ' ativo' : ''}`} onClick={() => setTipo(id)}>{nome}</button>
        ))}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {[7, 30].map((d) => <button key={d} type="button" className={`nivel-btn${dias === d ? ' ativo' : ''}`} onClick={() => setDias(d)}>{d} dias</button>)}
        </span>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      {exclusoes.length > 0 && (
        <section className="cartao" style={{ gap: 8 }}>
          <h3>Pedidos de exclusão</h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {exclusoes.map((e) => (
              <li key={e.id} className={`linha-tom ${e.status === 'pendente' ? 'tom-espera' : e.status === 'aprovada' ? 'tom-recusa' : 'tom-ok'}`}>
                <div style={{ display: 'grid', gap: 2, flex: '1 1 240px' }}>
                  <strong style={{ fontSize: 14 }}>{e.descricao}</strong>
                  <span className="kpi-nota">Motivo: {e.motivo} · pedido por {primeiro(e.pedido_nome)} às {hora(e.pedido_em)}</span>
                  {e.status === 'pendente'
                    ? <span className="tom-texto">⏳ aguardando aprovação do master ou comprador</span>
                    : <span className="tom-texto">
                        {e.status === 'aprovada' ? '✔ exclusão aprovada (guardado em Excluídos)' : '✖ exclusão recusada (o lançamento continua)'} por {primeiro(e.decidido_nome)}{e.decidido_em ? ` às ${hora(e.decidido_em)}` : ''}
                      </span>}
                </div>
                {gerenciar && e.status === 'pendente' && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="botao-sec botao-perigo" onClick={() => decidir(e, true)}>Aprovar e apagar</button>
                    <button type="button" className="botao-sec" onClick={() => decidir(e, false)}>Recusar</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {tipo === 'excluidos' && (
        <section className="cartao" style={{ gap: 8 }}>
          <h3>Excluídos · guardados para auditoria</h3>
          <p>Tudo o que foi apagado fica guardado aqui, com a foto, quem apagou, quando e o motivo.</p>
          {auditoria.length === 0 && <p className="kpi-nota">Nada excluído nos últimos {dias} dias.</p>}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {auditoria.map((a) => {
              const p = a.produto_id ? porId[a.produto_id] : undefined
              const d = a.dados as Record<string, string | null>
              const quem = d.lancado_nome ?? d.pedido_nome ?? null
              return (
                <li key={a.id} className="linha-tom tom-recusa">
                  {p && <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={44} />}
                  {a.foto_path && fotos[a.foto_path] && (
                    <button type="button" aria-label="Ver foto da perda" onClick={() => setAmpliada({ url: fotos[a.foto_path!], titulo: `${nomeProduto(p)} · ${qtd(Number(a.quantidade), p?.unidade ?? 'kg')} · excluído` })}
                      style={{ padding: 0, border: '2px solid var(--alerta)', borderRadius: 10, background: 'none', cursor: 'zoom-in', lineHeight: 0 }}>
                      <img src={fotos[a.foto_path]} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
                    </button>
                  )}
                  <div style={{ display: 'grid', gap: 2, flex: '1 1 220px', minWidth: 0 }}>
                    <span><span className={`etiqueta ${COR_TIPO[a.tipo]}`} style={{ marginRight: 8 }}>{NOME_TIPO[a.tipo]}</span><strong>{qtd(Number(a.quantidade), p?.unidade ?? 'kg')}</strong> · {nomeProduto(p)} · {dataBR(a.data)}</span>
                    <span className="kpi-nota">{d.motivo ? `${MOTIVO[d.motivo] ?? d.motivo} · ` : ''}lançado por {primeiro(quem)}</span>
                    <span className="tom-texto">🗑 excluído por {primeiro(a.excluido_nome)} em {dataBR(a.excluido_em.slice(0, 10))} às {hora(a.excluido_em)}{a.motivo ? ` · motivo: ${a.motivo}` : ''}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {tipo !== 'excluidos' && datas.length === 0 && <p className="kpi-nota">Nada lançado nos últimos {dias} dias.</p>}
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
                <li key={`${l.tipo}-${l.id}`} className={`linha-tom ${tomDe(l)}`}>
                  {p && <FiguraProduto nome={p.nome} foto={p.foto_url} tamanho={44} />}
                  {l.foto && fotos[l.foto] && (
                    <button type="button" aria-label="Ver foto da perda" onClick={() => setAmpliada({ url: fotos[l.foto!], titulo: `${nomeProduto(p)} · ${qtd(l.quantidade, p?.unidade ?? 'kg')} · ${l.detalhe}` })}
                      style={{ padding: 0, border: '2px solid var(--alerta)', borderRadius: 10, background: 'none', cursor: 'zoom-in', lineHeight: 0 }}>
                      <img src={fotos[l.foto]} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
                    </button>
                  )}
                  <div style={{ display: 'grid', gap: 2, flex: '1 1 220px', minWidth: 0 }}>
                    <span><span className={`etiqueta ${COR_TIPO[l.tipo]}`} style={{ marginRight: 8 }}>{NOME_TIPO[l.tipo]}</span><strong>{qtd(l.quantidade, p?.unidade ?? 'kg')}</strong> · {nomeProduto(p)}</span>
                    <span className="kpi-nota">{l.detalhe} · lançado por {l.quem} às {hora(l.quando)}</span>
                    {l.validado
                      ? <span className="tom-texto">{l.status === 'recusado' ? '✖' : '✔'} {l.validado}</span>
                      : <span className="tom-texto">⏳ {l.aguardando}</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {gerenciar && l.tipo !== 'pedido' && (l.validado
                      ? <button type="button" className="botao-sec" onClick={() => validar(l.tipo as 'estoque' | 'perda', [l.id], false)}>Desfazer validação</button>
                      : <button type="button" className="botao-sec" onClick={() => validar(l.tipo as 'estoque' | 'perda', [l.id])}>Validar</button>)}
                    {l.podeExcluir && <button type="button" className="botao-sec botao-perigo" onClick={() => excluir(l)}>Excluir</button>}
                    {!gerenciar && podeLancar && (pendenteDe(l)
                      ? <span className="etiqueta pendente">exclusão pedida</span>
                      : <button type="button" className="botao-sec" onClick={() => pedirExclusao(l)}>Pedir exclusão</button>)}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {ampliada && (
        <div role="dialog" aria-modal="true" aria-label="Foto da perda" className="modal-fundo" onClick={() => setAmpliada(null)}>
          <div className="cartao modal-caixa" onClick={(e) => e.stopPropagation()} style={{ gap: 10, width: 'min(640px, 100%)' }}>
            <img src={ampliada.url} alt="Foto da perda" style={{ width: '100%', borderRadius: 10 }} />
            <span className="kpi-nota">{ampliada.titulo}</span>
            <button type="button" className="botao-sec" onClick={() => setAmpliada(null)}>Fechar</button>
          </div>
        </div>
      )}
      <p className="kpi-nota">Estoque e perdas ficam “aguardando aprovação” até o gestor ou comprador validar. Para apagar, o líder pede a exclusão com o motivo, e o master ou o comprador aprova.</p>
    </>
  )
}
