// Lê a escala semanal em PDF da versão antiga do sistema de Escalas ("Gestão de Escalas · Escala semanal · Todos os setores").
// Só lê o arquivo enviado pelo RH: não acessa o sistema nem o banco das Escalas.
// Nesse PDF as folgas aparecem só pela COR do dia (vermelho = folga, amarelo = domingo trabalhado,
// lilás = férias/atestado, verde = feriado/loja fechada); por isso a cor de fundo de cada dia é lida do desenho da página.
// Devolve uma tabela no mesmo formato da escala .html (1ª linha = títulos), para usar o mesmo importador.
import { descreverDias, type EscalaHtml } from './escalaHtml'

type Ponto = [number, number]
type Matriz = [number, number, number, number, number, number]
interface Desenho { x0: number; y0: number; x1: number; y1: number; cor: [number, number, number] }
interface Texto { s: string; x: number; y: number; w: number; tam: number }

const DIA: Record<string, string> = { dom: 'dom', seg: 'seg', ter: 'ter', qua: 'qua', qui: 'qui', sex: 'sex', sab: 'sab', 'sáb': 'sab' }
const RE_DIA = /^(Dom|Seg|Ter|Qua|Qui|Sex|S[áa]b)\b/i
const RE_HORA = /^\d{1,2}:\d{2}$/
const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const mult = (m: Matriz, n: number[]): Matriz => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
]
const aplica = (p: Ponto, m: Matriz): Ponto => [p[0] * m[0] + p[1] * m[2] + m[4], p[0] * m[1] + p[1] * m[3] + m[5]]

function corDe(args: unknown): [number, number, number] | null {
  const a = args as unknown[]
  if (!a) return null
  if (typeof a[0] === 'string' && /^#[0-9a-f]{6}$/i.test(a[0])) { const h = a[0] as string; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] }
  const v = (a.length === 1 && a[0] && typeof a[0] === 'object' ? Array.from(a[0] as ArrayLike<number>) : (a as number[])).map(Number)
  if (v.length >= 3 && v.every((n) => Number.isFinite(n))) return (v[0] <= 1 && v[1] <= 1 && v[2] <= 1 ? v.slice(0, 3).map((n) => Math.round(n * 255)) : v.slice(0, 3)) as [number, number, number]
  if (v.length === 1 && Number.isFinite(v[0])) { const g = v[0] <= 1 ? Math.round(v[0] * 255) : v[0]; return [g, g, g] }
  return null
}

// cor do dia → situação
function situacao(c: [number, number, number] | undefined): 'trabalho' | 'folga' | 'domingo' | 'afastado' | 'feriado' {
  if (!c) return 'trabalho'
  const paleta: [typeof situacao extends (...a: never[]) => infer R ? R : never, number[]][] = [
    ['folga', [186, 32, 37]], ['domingo', [247, 200, 44]], ['afastado', [243, 232, 255]], ['feriado', [31, 138, 76]], ['trabalho', [255, 255, 255]],
  ]
  let melhor = paleta[0], dist = Infinity
  for (const p of paleta) { const d = (p[1][0] - c[0]) ** 2 + (p[1][1] - c[1]) ** 2 + (p[1][2] - c[2]) ** 2; if (d < dist) { dist = d; melhor = p } }
  return melhor[0]
}

export function ehEscalaPdf(linhas: string[]) {
  const t = linhas.slice(0, 12).join(' ').toUpperCase()
  return /GEST[ÃA]O DE ESCALAS/.test(t) && /FOLGAS/.test(t)
}

export async function lerEscalaPdf(dados: ArrayBuffer): Promise<EscalaHtml> {
  const pdfjs = await import('pdfjs-dist')
  if (typeof window !== 'undefined') {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  }
  const OPS = pdfjs.OPS as Record<string, number>
  const doc = await pdfjs.getDocument({ data: new Uint8Array(dados) }).promise
  const linhas: string[][] = [['Nome', 'Setor', 'Turno', 'Dias de trabalho', 'Dias de repouso', 'Entrada', 'Almoço', 'Volta do almoço', 'Saída', 'Domingo entrada', 'Domingo saída']]
  let titulo = 'Escala semanal (PDF)', periodo = ''
  let cols: Record<string, number> | null = null

  for (let p = 1; p <= doc.numPages; p++) {
    const pag = await doc.getPage(p)
    // 1) desenhos preenchidos (fundo de cada dia)
    const ol = await pag.getOperatorList()
    const desenhos: Desenho[] = []
    let ctm: Matriz = [1, 0, 0, 1, 0, 0], cor: [number, number, number] = [0, 0, 0]
    const pilha: { ctm: Matriz; cor: [number, number, number] }[] = []
    let caixa: { x0: number; y0: number; x1: number; y1: number } | null = null
    for (let i = 0; i < ol.fnArray.length; i++) {
      const fn = ol.fnArray[i], a = ol.argsArray[i] as unknown[]
      if (fn === OPS.save) pilha.push({ ctm, cor })
      else if (fn === OPS.restore) { const s = pilha.pop(); if (s) { ctm = s.ctm; cor = s.cor } }
      else if (fn === OPS.transform) ctm = mult(ctm, a as number[])
      else if (fn === OPS.setFillRGBColor || fn === OPS.setFillColor || fn === OPS.setFillColorN || fn === OPS.setFillGray) { const c = corDe(a); if (c) cor = c }
      else if (fn === OPS.constructPath) {
        const mm = (a?.[2] as ArrayLike<number> | undefined)
        if (mm && mm.length >= 4 && Number.isFinite(mm[0])) {
          const pts = [aplica([mm[0], mm[1]], ctm), aplica([mm[2], mm[3]], ctm), aplica([mm[0], mm[3]], ctm), aplica([mm[2], mm[1]], ctm)]
          caixa = { x0: Math.min(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), x1: Math.max(...pts.map((q) => q[0])), y1: Math.max(...pts.map((q) => q[1])) }
        } else caixa = null
      } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.fillStroke || fn === OPS.eoFillStroke) {
        if (caixa) desenhos.push({ ...caixa, cor })
        caixa = null
      }
    }
    // só os "chips" (retângulos pequenos)
    const chips = desenhos.filter((d) => d.x1 - d.x0 > 12 && d.x1 - d.x0 < 90 && d.y1 - d.y0 > 5 && d.y1 - d.y0 < 25)

    // 2) textos com posição
    const tc = await pag.getTextContent()
    const textos: Texto[] = (tc.items as { str: string; transform: number[]; width: number; height: number }[])
      .filter((t) => t.str.trim()).map((t) => ({ s: t.str, x: t.transform[4], y: t.transform[5], w: t.width, tam: Math.hypot(t.transform[0], t.transform[1]) || t.height || 8 }))
    const grupos: { y: number; itens: Texto[] }[] = []
    for (const t of textos) {
      let g = grupos.find((gr) => Math.abs(gr.y - t.y) < 2.5)
      if (!g) { g = { y: t.y, itens: [] }; grupos.push(g) }
      g.itens.push(t)
    }
    grupos.sort((a, b) => b.y - a.y)
    for (const g of grupos) g.itens.sort((a, b) => a.x - b.x)
    const juntar = (its: Texto[]) => { let s = '', fim = -1; for (const t of its) { s += (fim >= 0 && t.x - fim > 1.2 ? ' ' : '') + t.s; fim = t.x + t.w } return s.replace(/\s+/g, ' ').trim() }

    let setor = ''
    for (const g of grupos) {
      const txt = juntar(g.itens)
      const up = txt.toUpperCase()
      if (/^ESCALA SEMANAL/.test(up)) { titulo = txt; continue }
      if (/^\d{2}\/\d{2}\/\d{2,4} A \d{2}\/\d{2}\/\d{2,4}$/.test(up)) { periodo = txt; continue }
      if (/^COLABORADOR/.test(up) && /POSTO/.test(up) && /ENTRADA/.test(up)) {
        cols = {}
        for (const t of g.itens) { const k = sem(t.s); for (const nome of ['colaborador', 'posto', 'entrada', 'almoco', 'saida', 'folgas']) if (k.startsWith(nome)) cols[nome] = t.x }
        continue
      }
      const sec = up.match(/^(.+?)\s*·\s*\d+\s+PESSOAS?$/)
      if (sec) { setor = sec[1].trim(); continue }
      if (!cols || cols.posto == null || cols.entrada == null) continue
      const dias = g.itens.filter((t) => RE_DIA.test(t.s.trim()))
      if (!dias.length) continue
      const antes = (x: number | undefined) => (x ?? Infinity) - 3
      const nome = juntar(g.itens.filter((t) => t.x < antes(cols!.posto)))
      const posto = juntar(g.itens.filter((t) => t.x >= antes(cols!.posto) && t.x < antes(cols!.entrada)))
      const resto = g.itens.filter((t) => t.x >= antes(cols!.entrada) && t.x < antes(cols!.folgas ?? dias[0].x))
      const horas = juntar(resto).match(/\d{1,2}:\d{2}/g) ?? []
      // entrada, almoço início–fim, saída
      const [entrada, almIni, almFim, saida] = horas.length >= 4 ? horas : [horas[0], '', '', horas[horas.length - 1]]
      if (!nome || !entrada || !RE_HORA.test(entrada)) continue
      if (/^colaborador[ao]? nov[ao]$/.test(sem(nome))) continue // vaga ainda sem pessoa
      const trabalha: string[] = [], folga: string[] = []
      let afastado = false
      for (const t of dias) {
        const k = DIA[sem(t.s).slice(0, 3)] ?? DIA[t.s.trim().slice(0, 3).toLowerCase()]
        if (!k) continue
        const px = t.x + Math.min(2, t.w / 4), py = t.y + t.tam * 0.3
        const chip = chips.filter((c) => px >= c.x0 - 0.5 && px <= c.x1 + 0.5 && py >= c.y0 - 0.5 && py <= c.y1 + 0.5)
          .sort((a, b) => (a.x1 - a.x0) * (a.y1 - a.y0) - (b.x1 - b.x0) * (b.y1 - b.y0))[0]
        const sit = situacao(chip?.cor)
        if (sit === 'afastado') { afastado = true; continue }
        if (sit === 'folga') folga.push(k)
        else trabalha.push(k) // trabalho, domingo trabalhado e feriado contam como dia de escala
      }
      linhas.push([
        nome.toUpperCase(), (posto || setor).toUpperCase(), '',
        afastado ? '' : descreverDias(trabalha), afastado ? '' : descreverDias(folga),
        entrada, almIni ?? '', almFim ?? '', saida && saida !== entrada ? saida : '', '', '',
      ])
    }
  }
  return { titulo, periodo, linhas, total: linhas.length - 1 }
}
