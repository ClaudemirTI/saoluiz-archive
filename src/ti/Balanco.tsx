import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { brl } from '../hort/comum'
import { MarcaModelo, type ProdutoTI } from './EstoqueProdutos'

// Balanço (inventário) do Estoque TI: conta → confere as diferenças → confirma (vira ajuste no estoque)
const num = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const lerNum = (s: string) => { const v = Number(s.replace(',', '.')); return s.trim() === '' || !Number.isFinite(v) ? null : v }

export function Balanco({ produtos, nomeClasse, fechar, feito }: {
  produtos: ProdutoTI[]; nomeClasse: (id: number | null) => string | undefined; fechar: () => void; feito: () => void
}) {
  const { simulando } = useAuth()
  const ativos = produtos.filter((p) => p.ativo)
    .sort((a, b) => (nomeClasse(a.grupo_id) ?? 'zz').localeCompare(nomeClasse(b.grupo_id) ?? 'zz', 'pt-BR') || (nomeClasse(a.subgrupo_id) ?? 'zz').localeCompare(nomeClasse(b.subgrupo_id) ?? 'zz', 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))
  const [contado, setContado] = useState<Record<number, string>>({})
  const [verSistema, setVerSistema] = useState(false)
  const [conferir, setConferir] = useState(false)
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [bipe, setBipe] = useState('')
  const [bipeMsg, setBipeMsg] = useState('')
  // leitor de código de barras (ou digitado): vai direto para o campo do produto
  function acharPorCodigo(e: FormEvent) {
    e.preventDefault()
    const cod = bipe.replace(/\D/g, '')
    const p = cod ? ativos.find((x) => (x.ean ?? '').replace(/\D/g, '') === cod) : undefined
    if (!p) { setBipeMsg(cod ? `Nenhum produto com o código ${cod}.` : ''); return }
    setBipeMsg(`✔ ${p.nome}`); setBipe('')
    const campo = document.getElementById(`bal-${p.id}`) as HTMLInputElement | null
    campo?.scrollIntoView({ block: 'center', behavior: 'smooth' }); campo?.focus(); campo?.select()
  }

  const contados = ativos.filter((p) => lerNum(contado[p.id] ?? '') != null)
  const linhas = contados.map((p) => { const c = lerNum(contado[p.id])!; return { p, c, dif: c - Number(p.quantidade) } })
  const divergentes = linhas.filter((l) => l.dif !== 0)
  const valor = divergentes.reduce((t, l) => t + l.dif * Number(p0(l.p.custo_medio)), 0)

  async function confirmar() {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!linhas.length) { setErro('Conte pelo menos um produto.'); return }
    if (linhas.some((l) => l.c < 0)) { setErro('Quantidade contada não pode ser negativa.'); return }
    setSalvando(true); setErro('')
    const { error } = await supabase.rpc('ti_registrar_balanco', { p_itens: linhas.map((l) => ({ produto_id: l.p.id, contado: l.c })), p_obs: obs || null })
    setSalvando(false)
    if (error) { setErro('Não foi possível registrar o balanço.'); return }
    feito()
  }

  let grupoAtual = ''
  return (
    <section className="cartao form" style={{ border: '2px solid var(--acento)' }} aria-label="Balanço do Estoque TI">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>📋 Balanço do Estoque TI</h3>
        <span className="kpi-nota">{contados.length} de {ativos.length} contado(s)</span>
      </div>

      {!conferir ? (
        <>
          <p className="kpi-nota">Conte o que tem na prateleira e digite a quantidade. Deixe em branco o que não contou (fica como está).</p>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            <input type="checkbox" checked={verSistema} onChange={(e) => setVerSistema(e.target.checked)} /> Mostrar quantidade do sistema (desligado = contagem às cegas, mais confiável)
          </label>
          <form onSubmit={acharPorCodigo} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label htmlFor="bal-bipe" style={{ fontSize: 14, fontWeight: 700 }}>▮▯▮ Código de barras</label>
            <input id="bal-bipe" value={bipe} onChange={(e) => setBipe(e.target.value)} inputMode="numeric" placeholder="Bipe ou digite e Enter" style={{ width: 220, fontFamily: 'ui-monospace, monospace' }} />
            {bipeMsg && <span className="kpi-nota" style={{ color: bipeMsg.startsWith('✔') ? undefined : 'var(--alerta)' }}>{bipeMsg}</span>}
          </form>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {ativos.map((p) => {
              const g = nomeClasse(p.grupo_id) ?? 'Sem grupo'
              const titulo = g !== grupoAtual ? (grupoAtual = g) : null
              const c = lerNum(contado[p.id] ?? '')
              return (
                <li key={p.id} style={{ display: 'grid', gap: 4 }}>
                  {titulo && <strong style={{ marginTop: 6 }}>📂 {titulo}</strong>}
                  <div className="linha-tom" style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <span style={{ flex: '1 1 160px' }}>
                      <strong>{p.nome}</strong> <MarcaModelo p={p} /><br />
                      <span className="kpi-nota">{nomeClasse(p.subgrupo_id) ?? ''}{p.ean ? <>{nomeClasse(p.subgrupo_id) ? ' · ' : ''}<span className="cod-barras">▮▯▮ {p.ean}</span></> : ''}{verSistema ? `${nomeClasse(p.subgrupo_id) || p.ean ? ' · ' : ''}sistema: ${num(p.quantidade)} ${p.unidade}` : ''}</span>
                    </span>
                    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input id={`bal-${p.id}`} aria-label={`Contado de ${p.nome}`} inputMode="decimal" value={contado[p.id] ?? ''} onChange={(e) => setContado({ ...contado, [p.id]: e.target.value })}
                        placeholder="—" style={{ width: 90, textAlign: 'center', fontSize: 18 }} />
                      <span className="kpi-nota">{p.unidade}</span>
                      {verSistema && c != null && c !== Number(p.quantidade) && <span style={{ color: 'var(--alerta)', fontWeight: 700 }}>{c > Number(p.quantidade) ? '+' : ''}{num(c - Number(p.quantidade))}</span>}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao" disabled={!contados.length} onClick={() => { setErro(''); setConferir(true) }}>Conferir diferenças →</button>
            <button type="button" className="botao-sec" onClick={fechar}>Cancelar</button>
          </div>
        </>
      ) : (
        <>
          <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 }}>
            <div className="cartao"><span className="kpi-rotulo">Contados</span><span className="kpi-valor">{linhas.length}</span></div>
            <div className="cartao"><span className="kpi-rotulo">Com diferença</span><span className="kpi-valor" style={{ color: divergentes.length ? 'var(--alerta)' : undefined }}>{divergentes.length}</span></div>
            <div className="cartao"><span className="kpi-rotulo">Diferença em R$</span><span className="kpi-valor" style={{ fontSize: 22 }}>{brl(valor)}</span></div>
          </div>
          {divergentes.length === 0 ? <div className="linha-tom tom-ok">✔ Tudo bate com o sistema.</div> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
              {divergentes.map((l) => (
                <li key={l.p.id} className={`linha-tom ${l.dif < 0 ? 'tom-recusa' : 'tom-espera'}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span><strong>{l.p.nome}</strong> <MarcaModelo p={l.p} /><br /><span className="kpi-nota">{l.p.ean ? <><span className="cod-barras">▮▯▮ {l.p.ean}</span> · </> : ''}sistema {num(l.p.quantidade)} → contado {num(l.c)} {l.p.unidade}</span></span>
                  <strong style={{ fontSize: 18 }}>{l.dif > 0 ? '+' : ''}{num(l.dif)} {l.p.unidade}</strong>
                </li>
              ))}
            </ul>
          )}
          <div className="campo"><label htmlFor="bal-obs">Observação (opcional)</label>
            <input id="bal-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: balanço de fim de mês" /></div>
          <p className="kpi-nota">Ao confirmar, o estoque passa a ser o que foi contado. Cada diferença fica no histórico do produto como "Balanço nº…".</p>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao" disabled={salvando} onClick={confirmar}>{salvando ? 'Registrando…' : '✔ Confirmar balanço'}</button>
            <button type="button" className="botao-sec" disabled={salvando} onClick={() => setConferir(false)}>← Voltar e corrigir</button>
          </div>
        </>
      )}
    </section>
  )
}
const p0 = (v: number | null | undefined) => v ?? 0

interface BalancoFeito { id: number; feito_nome: string | null; feito_em: string; observacao: string | null; contados: number; divergencias: number; valor_diferenca: number; itens: { produto_id: number; nome: string; unidade: string; sistema: number; contado: number; diferenca: number }[] }

export function HistoricoBalancos({ recarga }: { recarga: number }) {
  const [lista, setLista] = useState<BalancoFeito[]>([])
  const [aberto, setAberto] = useState<number | null>(null)
  useEffect(() => {
    supabase.from('ti_balancos').select('*').order('feito_em', { ascending: false }).limit(20).then(({ data }) => setLista((data as BalancoFeito[]) ?? []))
  }, [recarga])
  if (!lista.length) return null
  return (
    <details className="cartao">
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>📋 Balanços feitos · {lista.length}</summary>
      <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 6 }}>
        {lista.map((b) => (
          <li key={b.id} className={`linha-tom ${b.divergencias ? 'tom-espera' : 'tom-ok'}`} style={{ display: 'grid', gap: 6 }}>
            <button type="button" className="link-linha" style={{ textAlign: 'left' }} onClick={() => setAberto(aberto === b.id ? null : b.id)}>
              <strong>Nº {b.id}</strong> · {new Date(b.feito_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {b.feito_nome?.split(' ').slice(0, 2).join(' ')}
              <br /><span className="kpi-nota">{b.contados} contado(s) · {b.divergencias} com diferença · {brl(Number(b.valor_diferenca))}{b.observacao ? ` · ${b.observacao}` : ''}</span>
            </button>
            {aberto === b.id && (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2, fontSize: 14 }}>
                {b.itens.map((i) => (
                  <li key={i.produto_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <span>{i.nome}</span>
                    <span>{num(i.sistema)} → {num(i.contado)} {i.unidade}{Number(i.diferenca) !== 0 && <strong style={{ color: 'var(--alerta)' }}> ({Number(i.diferenca) > 0 ? '+' : ''}{num(i.diferenca)})</strong>}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}
