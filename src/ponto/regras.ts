// Regras do ponto: o que era esperado no dia (pela escala do RH) e os alertas a partir das batidas.
// Tolerância da CLT (art. 58 §1º): até 5 min em cada batida, no máximo 10 min no dia.
// Intervalo de 1h a 2h (art. 71), 11h entre jornadas (art. 66), no máximo 2h extras no dia (art. 59).

export interface EscalaColab {
  dias_trabalho: string | null; dias_repouso: string | null
  entrada: string | null; intervalo_inicio: string | null; intervalo_fim: string | null; saida: string | null
  domingo_inicio: string | null; domingo_fim: string | null
}
export type Gravidade = 'erro' | 'aviso'
export interface Alerta { texto: string; gravidade: Gravidade }
export interface DiaPonto {
  esperado: 'trabalho' | 'folga' | 'sem_escala'
  previsto: string[]      // horários previstos (entrada, saída almoço, volta, saída)
  batidas: string[]       // HH:MM
  trabalhadoMin: number | null
  alertas: Alerta[]
}

const NOMES: [RegExp, number][] = [[/^dom/, 0], [/^seg/, 1], [/^ter/, 2], [/^qua/, 3], [/^qui/, 4], [/^sex/, 5], [/^s[aá]b/, 6]]
const diaDe = (p: string) => { const t = p.trim().toLowerCase(); for (const [re, d] of NOMES) if (re.test(t)) return d; return null }

/** "segunda a quarta, sexta e sábado" → {1,2,3,5,6}. Vazio/desconhecido → null. */
export function diasDaSemana(txt: string | null | undefined): Set<number> | null {
  if (!txt?.trim()) return null
  const out = new Set<number>()
  for (const parte of txt.toLowerCase().split(/,|\se\s/)) {
    const m = parte.split(/\s+a\s+/)
    if (m.length === 2) {
      const a = diaDe(m[0]), b = diaDe(m[1])
      if (a == null || b == null) continue
      // segunda a domingo: segue a semana de segunda (1) a domingo (0 = 7)
      const ini = a === 0 ? 7 : a, fim0 = b === 0 ? 7 : b, fim = fim0 < ini ? fim0 + 7 : fim0 // sábado a segunda: passa pelo domingo
      for (let d = ini; d <= fim; d++) out.add(d % 7)
    } else { const d = diaDe(parte); if (d != null) out.add(d) }
  }
  return out.size ? out : null
}

export const min = (hhmm: string | null | undefined) => { const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null }
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const duracao = (m: number) => { const h = Math.floor(Math.abs(m) / 60), r = Math.abs(m) % 60; return h ? `${h}h${r ? String(r).padStart(2, '0') : ''}` : `${r} min` }

/**
 * Avalia um dia. diaSemana: 0=domingo. batidas: HH:MM em ordem. ultimaAnterior: minutos desde a meia-noite de ONTEM da
 * última batida do dia anterior (para a interjornada), ou null. jaPassou: o dia já acabou (ou já passou do horário).
 * agoraMin: minutos de agora, quando o dia é hoje.
 */
export function avaliarDia(e: EscalaColab | null, diaSemana: number, batidas: string[], ultimaAnterior: number | null, agoraMin: number | null): DiaPonto {
  const alertas: Alerta[] = []
  const bm = batidas.map((b) => min(b)!).filter((x) => x != null)
  const trab = diasDaSemana(e?.dias_trabalho)
  const domingo = diaSemana === 0 && min(e?.domingo_inicio) != null && min(e?.domingo_fim) != null
  let esperado: DiaPonto['esperado'] = 'sem_escala'
  if (e && (trab || domingo)) esperado = domingo || trab?.has(diaSemana) ? 'trabalho' : 'folga'
  const ent = domingo ? min(e!.domingo_inicio) : min(e?.entrada)
  const sai = domingo ? min(e!.domingo_fim) : min(e?.saida)
  const ii = domingo ? null : min(e?.intervalo_inicio), fi = domingo ? null : min(e?.intervalo_fim)
  const previsto = [ent, ii, fi, sai].filter((x): x is number => x != null).map(hhmm)
  const nPrev = previsto.length >= 4 ? 4 : 2

  // tempo trabalhado: pares (entrada-saída)
  let trabalhadoMin: number | null = null
  if (bm.length >= 2) { trabalhadoMin = 0; for (let i = 0; i + 1 < bm.length; i += 2) trabalhadoMin += bm[i + 1] - bm[i] }

  if (esperado === 'folga' && bm.length) alertas.push({ texto: 'Bateu ponto no dia de folga', gravidade: 'erro' })
  if (esperado === 'trabalho') {
    const comecou = agoraMin == null || (ent != null && agoraMin > ent + 30)
    if (!bm.length) { if (comecou) alertas.push({ texto: 'Sem batida', gravidade: 'erro' }) }
    else {
      let variacao = 0
      if (ent != null) {
        const d = bm[0] - ent
        if (d > 5) alertas.push({ texto: `Atraso de ${duracao(d)} (entrada ${hhmm(bm[0])}, previsto ${hhmm(ent)})`, gravidade: 'erro' })
        else if (d < -5) alertas.push({ texto: `Chegou ${duracao(-d)} antes (entrada ${hhmm(bm[0])}, previsto ${hhmm(ent)})`, gravidade: 'aviso' })
        variacao += Math.abs(d)
      }
      const terminou = agoraMin == null || (sai != null && agoraMin > sai + 30)
      if (sai != null && bm.length >= nPrev) {
        const d = bm[bm.length - 1] - sai
        if (d > 5) alertas.push({ texto: `Saiu ${duracao(d)} depois (saída ${hhmm(bm[bm.length - 1])}, previsto ${hhmm(sai)})`, gravidade: 'aviso' })
        else if (d < -5) alertas.push({ texto: `Saiu ${duracao(-d)} antes (saída ${hhmm(bm[bm.length - 1])}, previsto ${hhmm(sai)})`, gravidade: 'erro' })
        variacao += Math.abs(d)
      }
      if (variacao > 10 && !alertas.some((a) => /Atraso|antes|depois/.test(a.texto) && a.gravidade === 'erro')) alertas.push({ texto: `Passou da tolerância do dia (${variacao} min no total; máximo 10)`, gravidade: 'aviso' })
      if (terminou && bm.length < nPrev) alertas.push({ texto: `Faltou batida (${bm.length} de ${nPrev})`, gravidade: 'erro' })
      else if (bm.length % 2 === 1 && terminou) alertas.push({ texto: 'Número de batidas ímpar', gravidade: 'erro' })
    }
  }
  // intervalo (quando tem 4 batidas ou mais), em qualquer dia
  if (bm.length >= 4 && (trabalhadoMin ?? 0) > 360) {
    const iv = bm[2] - bm[1]
    if (iv < 60) alertas.push({ texto: `Intervalo de ${duracao(iv)} (mínimo 1h)`, gravidade: 'erro' })
    else if (iv > 120) alertas.push({ texto: `Intervalo de ${duracao(iv)} (máximo 2h)`, gravidade: 'aviso' })
  } else if (bm.length === 2 && trabalhadoMin != null && trabalhadoMin > 360 && !(agoraMin != null && bm.length < nPrev)) {
    alertas.push({ texto: `Jornada de ${duracao(trabalhadoMin)} sem intervalo`, gravidade: 'erro' })
  }
  if (trabalhadoMin != null && trabalhadoMin > 600) alertas.push({ texto: `Jornada de ${duracao(trabalhadoMin)} (passou de 10h no dia)`, gravidade: 'erro' })
  // interjornada: da última batida de ontem até a primeira de hoje
  if (ultimaAnterior != null && bm.length) {
    const desc = 1440 - ultimaAnterior + bm[0]
    if (desc < 660) alertas.push({ texto: `Descanso entre jornadas de ${duracao(desc)} (mínimo 11h)`, gravidade: 'erro' })
  }
  return { esperado, previsto, batidas, trabalhadoMin, alertas }
}
