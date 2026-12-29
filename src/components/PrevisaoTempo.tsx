import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import Janela from './Janela'

// 🌤️ Previsão do tempo das cidades onde temos filiais (Open-Meteo: grátis, sem chave).
type Loja = { codigo: string; nome: string; cidade: string | null; latitude: number | null; longitude: number | null }
type Cidade = { nome: string; lat: number; lng: number; lojas: string[] }
type Dia = { data: string; codigo: number; max: number; min: number; chuva: number | null }
type Tempo = { agora: number; codigo: number; dia: boolean; dias: Dia[] }

const CACHE = 'archive:previsao'
const VALIDADE = 30 * 60 * 1000

// códigos WMO → ícone e nome
function clima(c: number, dia = true): [string, string] {
  if (c === 0) return [dia ? '☀️' : '🌙', 'Céu limpo']
  if (c === 1) return [dia ? '🌤️' : '🌙', 'Poucas nuvens']
  if (c === 2) return ['⛅', 'Parcialmente nublado']
  if (c === 3) return ['☁️', 'Nublado']
  if (c === 45 || c === 48) return ['🌫️', 'Neblina']
  if (c >= 51 && c <= 57) return ['🌦️', 'Garoa']
  if (c >= 61 && c <= 67) return ['🌧️', c >= 65 ? 'Chuva forte' : 'Chuva']
  if (c >= 71 && c <= 77) return ['🌨️', 'Neve']
  if (c >= 80 && c <= 82) return ['🌦️', c === 82 ? 'Pancadas fortes' : 'Pancadas de chuva']
  if (c >= 95) return ['⛈️', 'Tempestade']
  return ['🌡️', '—']
}

const diaSemana = (iso: string, i: number) =>
  i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' }).replace('.', '')

function lerCache(chave: string): Tempo[] | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
    return c && c.chave === chave && Date.now() - c.em < VALIDADE ? c.dados : null
  } catch { return null }
}

export default function PrevisaoTempo() {
  const [cidades, setCidades] = useState<Cidade[]>([])
  const [tempo, setTempo] = useState<Tempo[] | null>(null)
  const [erro, setErro] = useState(false)
  const [aberta, setAberta] = useState<number | null>(null)

  useEffect(() => {
    supabase.from('filiais').select('codigo, nome, cidade, latitude, longitude').eq('ativa', true).order('codigo').then(({ data }) => {
      const g: Record<string, Cidade & { n: number }> = {}
      for (const l of (data as Loja[]) ?? []) {
        if (l.latitude == null || l.longitude == null || !l.cidade) continue
        const c = (g[l.cidade] ??= { nome: l.cidade, lat: 0, lng: 0, lojas: [], n: 0 })
        c.lat += l.latitude; c.lng += l.longitude; c.n++; c.lojas.push(`${l.codigo} · ${l.nome}`)
      }
      setCidades(Object.values(g).map(({ n, ...c }) => ({ ...c, lat: +(c.lat / n).toFixed(3), lng: +(c.lng / n).toFixed(3) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')))
    })
  }, [])

  const chave = useMemo(() => cidades.map((c) => `${c.lat},${c.lng}`).join('|'), [cidades])

  useEffect(() => {
    if (!cidades.length) return
    const guardado = lerCache(chave)
    if (guardado) { setTempo(guardado); return }
    const url = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
      latitude: cidades.map((c) => c.lat).join(','),
      longitude: cidades.map((c) => c.lng).join(','),
      current: 'temperature_2m,weather_code,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      timezone: 'America/Sao_Paulo',
      forecast_days: '7',
    })
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => {
      const lista = (Array.isArray(j) ? j : [j]) as {
        current: { temperature_2m: number; weather_code: number; is_day: number }
        daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[] }
      }[]
      const dados: Tempo[] = lista.map((x) => ({
        agora: Math.round(x.current.temperature_2m), codigo: x.current.weather_code, dia: x.current.is_day === 1,
        dias: x.daily.time.map((d, i) => ({
          data: d, codigo: x.daily.weather_code[i], max: Math.round(x.daily.temperature_2m_max[i]),
          min: Math.round(x.daily.temperature_2m_min[i]), chuva: x.daily.precipitation_probability_max[i],
        })),
      }))
      setTempo(dados)
      try { localStorage.setItem(CACHE, JSON.stringify({ chave, em: Date.now(), dados })) } catch { /* sem espaço */ }
    }).catch(() => setErro(true))
  }, [chave]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!cidades.length || erro) return null
  const sel = aberta != null ? cidades[aberta] : null
  const tSel = aberta != null ? tempo?.[aberta] : null

  return (
    <section className="tempo" aria-label="Previsão do tempo nas cidades das lojas">
      <span className="tempo-titulo">🌤️ Tempo nas nossas cidades</span>
      <div className="tempo-grade">
        {cidades.map((c, i) => {
          const t = tempo?.[i]
          const hoje = t?.dias[0]
          const [ic, nome] = t ? clima(t.codigo, t.dia) : ['…', 'Carregando']
          return (
            <button key={c.nome} type="button" className="tempo-cidade" onClick={() => setAberta(i)} title={`${c.nome}: ${nome} · ver 7 dias`}>
              <span className="tempo-ic" aria-hidden="true">{ic}</span>
              <span className="tempo-info">
                <strong className="tempo-nome">{c.nome}</strong>
                {t && hoje ? (
                  <span className="tempo-num">
                    <b>{t.agora}°</b> <span className="kpi-nota">{hoje.max}° / {hoje.min}°{hoje.chuva != null && hoje.chuva >= 20 ? ` · ☔ ${hoje.chuva}%` : ''}</span>
                  </span>
                ) : <span className="kpi-nota">carregando…</span>}
              </span>
            </button>
          )
        })}
      </div>

      {sel && (
        <Janela fechar={() => setAberta(null)} largura={620} rotulo={`Previsão em ${sel.nome}`}>
          <div className="cartao" style={{ gap: 12 }}>
            <div>
              <h3 style={{ margin: 0 }}>{tSel ? clima(tSel.codigo, tSel.dia)[0] : '🌡️'} {sel.nome}</h3>
              <span className="kpi-nota">{sel.lojas.join(' · ')}</span>
            </div>
            {tSel ? (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <span className="kpi-valor">{tSel.agora}°C</span>
                  <span>{clima(tSel.codigo, tSel.dia)[1]} agora</span>
                </div>
                <ol className="tempo-dias">
                  {tSel.dias.map((d, i) => {
                    const [ic, nome] = clima(d.codigo)
                    return (
                      <li key={d.data}>
                        <span className="tempo-dia-nome">{diaSemana(d.data, i)}</span>
                        <span className="tempo-dia-ic" title={nome} aria-label={nome}>{ic}</span>
                        <span className="kpi-nota tempo-dia-desc">{nome}</span>
                        <span className="tempo-dia-chuva">{d.chuva != null ? `☔ ${d.chuva}%` : ''}</span>
                        <span className="tempo-dia-temp"><b>{d.max}°</b> <span className="kpi-nota">{d.min}°</span></span>
                      </li>
                    )
                  })}
                </ol>
                <span className="kpi-nota">Fonte: Open-Meteo · atualiza a cada 30 min</span>
              </>
            ) : <span className="kpi-nota">Carregando…</span>}
          </div>
        </Janela>
      )}
    </section>
  )
}
