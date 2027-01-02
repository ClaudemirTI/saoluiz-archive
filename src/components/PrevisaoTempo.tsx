import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import Janela from './Janela'

// 🌤️ Previsão do tempo das cidades onde temos filiais (Open-Meteo: grátis, sem chave).
type Loja = { codigo: string; nome: string; cidade: string | null; latitude: number | null; longitude: number | null }
type Cidade = { nome: string; lat: number; lng: number; lojas: string[] }
type Dia = { data: string; ic: string; nome: string; max: number; min: number; chuva: number | null; mm: number }
type Tempo = { agora: number; ic: string; nome: string; dias: Dia[] }

const CACHE = 'archive:previsao2'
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

// céu sem chuva a partir da nebulosidade (%)
const ceu = (nuvens: number) => (nuvens < 20 ? 0 : nuvens < 50 ? 1 : nuvens < 85 ? 2 : 3)
const ehChuva = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95

// O código diário do Open-Meteo é o PIOR momento do dia: uma hora com chance de trovoada vira
// "Tempestade" no dia todo. Aqui o ícone do dia sai das horas e da quantidade de chuva (mm).
function resumoDia(codigos: number[], chuvaHora: number[], nuvens: number[], mm: number): [string, string] {
  const horasChuva = chuvaHora.filter((x) => x >= 0.3).length
  const trovoada = codigos.some((c) => c >= 95)
  const diurno = nuvens.slice(7, 19)
  const media = diurno.reduce((t, x) => t + x, 0) / Math.max(1, diurno.length)
  if (mm < 1) {
    if (codigos.slice(7, 19).filter((c) => c === 45 || c === 48).length >= 6) return clima(45)
    return clima(ceu(media))
  }
  if (horasChuva <= 4) return trovoada ? ['⛈️', 'Sol e trovoadas isoladas'] : ['🌦️', 'Sol e pancadas de chuva']
  if (trovoada) return mm >= 15 ? ['⛈️', 'Tempestade'] : ['⛈️', 'Chuva com trovoadas']
  return mm >= 15 ? ['🌧️', 'Chuva forte'] : ['🌧️', 'Chuva']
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
      current: 'temperature_2m,weather_code,is_day,precipitation,cloud_cover',
      hourly: 'weather_code,precipitation,cloud_cover',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum',
      timezone: 'America/Sao_Paulo',
      forecast_days: '7',
    })
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).then((j) => {
      const lista = (Array.isArray(j) ? j : [j]) as {
        current: { temperature_2m: number; weather_code: number; is_day: number; precipitation: number; cloud_cover: number }
        hourly: { weather_code: number[]; precipitation: number[]; cloud_cover: number[] }
        daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[]; precipitation_sum: number[] }
      }[]
      const dados: Tempo[] = lista.map((x) => {
        const c = x.current, dia = c.is_day === 1
        // "agora": só mostra chuva se está chovendo de fato; senão, o céu pela nebulosidade
        const [ic, nome] = ehChuva(c.weather_code) && !(c.precipitation > 0) ? clima(ceu(c.cloud_cover), dia) : clima(c.weather_code, dia)
        return {
          agora: Math.round(c.temperature_2m), ic, nome,
          dias: x.daily.time.map((d, i) => {
            const h = (v: number[]) => v.slice(i * 24, i * 24 + 24)
            const mm = x.daily.precipitation_sum[i] ?? 0
            const [icD, nomeD] = resumoDia(h(x.hourly.weather_code), h(x.hourly.precipitation), h(x.hourly.cloud_cover), mm)
            return {
              data: d, ic: icD, nome: nomeD, mm: Math.round(mm), max: Math.round(x.daily.temperature_2m_max[i]),
              min: Math.round(x.daily.temperature_2m_min[i]), chuva: x.daily.precipitation_probability_max[i],
            }
          }),
        }
      })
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
          const [ic, nome] = t ? [t.ic, t.nome] : ['…', 'Carregando']
          return (
            <button key={c.nome} type="button" className="tempo-cidade" onClick={() => setAberta(i)} title={`${c.nome}: ${nome} · ver 7 dias`}>
              <span className="tempo-ic" aria-hidden="true">{ic}</span>
              <span className="tempo-info">
                <strong className="tempo-nome">{c.nome}</strong>
                {t && hoje ? (
                  <span className="tempo-num">
                    <b>{t.agora}°</b>
                    <span className="kpi-nota tempo-maxmin">↑{hoje.max}° ↓{hoje.min}°</span>
                    {hoje.mm >= 1 && <span className="kpi-nota tempo-chuva">☔ {hoje.mm} mm</span>}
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
              <h3 style={{ margin: 0 }}>{tSel ? tSel.ic : '🌡️'} {sel.nome}</h3>
              <span className="kpi-nota">{sel.lojas.join(' · ')}</span>
            </div>
            {tSel ? (
              <>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                  <span className="kpi-valor">{tSel.agora}°C</span>
                  <span>{tSel.nome} agora</span>
                </div>
                <ol className="tempo-dias">
                  {tSel.dias.map((d, i) => {
                    return (
                      <li key={d.data}>
                        <span className="tempo-dia-nome">{diaSemana(d.data, i)}</span>
                        <span className="tempo-dia-ic" title={d.nome} aria-label={d.nome}>{d.ic}</span>
                        <span className="kpi-nota tempo-dia-desc">{d.nome}</span>
                        <span className="tempo-dia-chuva" title="Chance de chuva · quantidade prevista">{d.mm >= 1 ? `☔ ${d.chuva ?? '–'}% · ${d.mm} mm` : ''}</span>
                        <span className="tempo-dia-temp"><b>{d.max}°</b> <span className="kpi-nota">{d.min}°</span></span>
                      </li>
                    )
                  })}
                </ol>
                <span className="kpi-nota">Fonte: Open-Meteo · ☔ chance de chuva e milímetros previstos · atualiza a cada 30 min</span>
              </>
            ) : <span className="kpi-nota">Carregando…</span>}
          </div>
        </Janela>
      )}
    </section>
  )
}
