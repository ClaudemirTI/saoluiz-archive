import { useState } from 'react'

// Gráficos simples em SVG (sem biblioteca): seletor de tipo, pizza (rosca) e linha.
// A escolha do tipo fica gravada no navegador de quem usa.

export type TipoGrafico = 'barras' | 'pizza' | 'linha'
const ICONE: Record<TipoGrafico, string> = { barras: '📊', pizza: '🥧', linha: '📈' }
const NOME: Record<TipoGrafico, string> = { barras: 'Barras', pizza: 'Pizza', linha: 'Linha' }

export function useTipoGrafico(chave: string, padrao: TipoGrafico = 'barras', permitidos: TipoGrafico[] = ['barras', 'pizza']): [TipoGrafico, (t: TipoGrafico) => void] {
  const [tipo, setTipo] = useState<TipoGrafico>(() => {
    try { const v = localStorage.getItem(`grafico:${chave}`) as TipoGrafico | null; return v && permitidos.includes(v) ? v : padrao } catch { return padrao }
  })
  const mudar = (t: TipoGrafico) => { setTipo(t); try { localStorage.setItem(`grafico:${chave}`, t) } catch { /* sem armazenamento: só nesta tela */ } }
  return [tipo, mudar]
}

export function SeletorGrafico({ tipos, valor, onChange, rotulo }: { tipos: TipoGrafico[]; valor: TipoGrafico; onChange: (t: TipoGrafico) => void; rotulo: string }) {
  return (
    <div className="seletor-grafico" role="group" aria-label={`Tipo de gráfico: ${rotulo}`}>
      {tipos.map((t) => (
        <button key={t} type="button" className={valor === t ? 'ativo' : ''} aria-pressed={valor === t} title={NOME[t]} aria-label={NOME[t]} onClick={() => onChange(t)}>{ICONE[t]}</button>
      ))}
    </div>
  )
}

// Cores das fatias/linhas: a 1ª é a cor do tema; as outras são fixas e se distinguem no claro, escuro e Vice.
export const CORES_GRAFICO = ['var(--acento)', '#6c5ce7', '#2f9e5b', '#e8833a', '#3b82c4', '#d63a5a', '#8a8a8a']
const COR_OUTROS = '#9a9a9a'

/** Junta o que passar de `max` fatias em "Outros", para as fatias não ficarem finas demais. */
function agrupar(itens: [string, number][], max: number): [string, number][] {
  const pos = itens.filter(([, v]) => v > 0)
  if (pos.length <= max) return pos
  const resto = pos.slice(max - 1).reduce((t, [, v]) => t + v, 0)
  return [...pos.slice(0, max - 1), ['Outros', resto]]
}

export function Pizza({ itens, formatar = (v) => String(v), maxFatias = 6, centro }: {
  itens: [string, number][]; formatar?: (v: number) => string; maxFatias?: number; centro?: { rotulo: string; valor: string }
}) {
  const [ativo, setAtivo] = useState<number | null>(null)
  const fatias = agrupar(itens, maxFatias)
  const total = fatias.reduce((t, [, v]) => t + v, 0)
  if (!total) return <span className="kpi-nota">Sem dados no período.</span>
  const cor = (i: number) => (fatias[i][0] === 'Outros' && i === fatias.length - 1 ? COR_OUTROS : CORES_GRAFICO[i % CORES_GRAFICO.length])
  const pct = (v: number) => (v / total) * 100
  let acumulado = 0
  const sel = ativo != null ? fatias[ativo] : null
  return (
    <div className="pizza">
      <svg viewBox="0 0 42 42" role="img" aria-label={fatias.map(([n, v]) => `${n}: ${formatar(v)} (${Math.round(pct(v))}%)`).join('; ')}>
        <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--cartao-3)" strokeWidth="7" />
        {fatias.map(([nome, v], i) => {
          const p = pct(v), ini = acumulado; acumulado += p
          return (
            <circle key={nome} cx="21" cy="21" r="15.915" fill="none" stroke={cor(i)} strokeWidth={ativo === i ? 8.5 : 7}
              strokeDasharray={`${Math.max(p - (fatias.length > 1 ? 0.4 : 0), 0.01)} ${100 - p + (fatias.length > 1 ? 0.4 : 0)}`} strokeDashoffset={25 - ini}
              style={{ cursor: 'pointer', transition: 'stroke-width .15s' }}
              onMouseEnter={() => setAtivo(i)} onMouseLeave={() => setAtivo(null)} onClick={() => setAtivo(ativo === i ? null : i)}>
              <title>{`${nome}: ${formatar(v)} · ${Math.round(p)}%`}</title>
            </circle>
          )
        })}
        <text x="21" y="19.6" textAnchor="middle" className="pizza-centro-rotulo">{sel ? sel[0].slice(0, 22) : centro?.rotulo ?? 'Total'}</text>
        <text x="21" y="24.4" textAnchor="middle" className="pizza-centro-valor">{sel ? `${Math.round(pct(sel[1]))}%` : centro?.valor ?? formatar(total)}</text>
      </svg>
      <ul className="pizza-legenda">
        {fatias.map(([nome, v], i) => (
          <li key={nome} className={ativo === i ? 'ativo' : ''} onMouseEnter={() => setAtivo(i)} onMouseLeave={() => setAtivo(null)}>
            <span className="pizza-cor" style={{ background: cor(i) }} aria-hidden="true" />
            <span className="pizza-nome">{nome}</span>
            <span><strong>{formatar(v)}</strong> <span className="kpi-nota">· {Math.round(pct(v))}%</span></span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export interface Serie { nome: string; valores: number[]; cor: string; tracejada?: boolean }

export function Linha({ series, rotulos, formatar = (v) => String(v), destaque, onPonto }: {
  series: Serie[]; rotulos: string[]; formatar?: (v: number) => string; destaque?: number; onPonto?: (i: number) => void
}) {
  const [ponto, setPonto] = useState<{ s: number; i: number } | null>(null)
  const max = Math.max(1, ...series.flatMap((s) => s.valores))
  const W = 600, H = 200, E = 8, D = 8, T = 12, B = 12
  const x = (i: number) => E + (i * (W - E - D)) / Math.max(1, rotulos.length - 1)
  const y = (v: number) => T + (H - T - B) * (1 - v / max)
  const info = ponto ? `${rotulos[ponto.i]} · ${series[ponto.s].nome}: ${formatar(series[ponto.s].valores[ponto.i])}` : destaque != null ? `Mês marcado: ${rotulos[destaque]}` : 'Passe o mouse ou toque num ponto para ver o valor'
  return (
    <div className="linha-graf">
      <span className="kpi-nota" aria-live="polite">{info}</span>
      <div className="linha-area">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={series.map((s) => `${s.nome}: ${s.valores.map((v, i) => `${rotulos[i]} ${formatar(v)}`).join(', ')}`).join('; ')}>
        {[0, 0.5, 1].map((f) => <line key={f} x1={E} x2={W - D} y1={y(max * f)} y2={y(max * f)} stroke="var(--borda)" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {destaque != null && <rect x={x(destaque) - 14} y={T - 6} width="28" height={H - T - B + 12} rx="6" fill="var(--acento-suave)" />}
        {series.map((s, si) => (
          <polyline key={s.nome} fill="none" stroke={s.cor} strokeWidth={s.tracejada ? 2 : 3} strokeDasharray={s.tracejada ? '6 5' : undefined}
            strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(' ')} opacity={ponto && ponto.s !== si ? 0.35 : 1} />
        ))}
      </svg>
      {/* pontos em HTML, para ficarem redondos mesmo com o gráfico esticado */}
      <div className="linha-pontos">
        {series.map((s, si) => s.valores.map((v, i) => (
          <button key={`${si}-${i}`} type="button" className="linha-ponto" title={`${rotulos[i]} · ${s.nome}: ${formatar(v)}`} aria-label={`${rotulos[i]} · ${s.nome}: ${formatar(v)}`}
            style={{ left: `${(x(i) / W) * 100}%`, top: `${(y(v) / H) * 100}%`, background: s.cor, opacity: ponto && ponto.s !== si ? 0.35 : 1 }}
            onMouseEnter={() => setPonto({ s: si, i })} onMouseLeave={() => setPonto(null)} onFocus={() => setPonto({ s: si, i })} onBlur={() => setPonto(null)}
            onClick={() => onPonto?.(i)} />
        )))}
      </div>
      </div>
      <div className="linha-rotulos">
        {rotulos.map((r, i) => <span key={r} className={destaque === i ? 'ativo' : ''} style={{ left: `${(x(i) / W) * 100}%` }}>{r}</span>)}
      </div>
      {series.length > 1 && (
        <div className="linha-legenda">
          {series.map((s) => <span key={s.nome}><span className="pizza-cor" style={{ background: s.cor, opacity: s.tracejada ? 0.6 : 1 }} aria-hidden="true" />{s.nome}</span>)}
        </div>
      )}
    </div>
  )
}
