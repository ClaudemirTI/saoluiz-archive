// Lê a escala semanal exportada pelo sistema de Escalas (arquivo .html "Escala <setor> <datas>").
// Só lê o arquivo enviado pelo RH: não acessa o sistema das Escalas.
// Devolve uma tabela no mesmo formato da planilha (1ª linha = títulos), para usar o mesmo importador.

export interface EscalaHtml { titulo: string; periodo: string; linhas: string[][]; total: number }

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as const
const NOME_DIA: Record<string, string> = { seg: 'segunda', ter: 'terça', qua: 'quarta', qui: 'quinta', sex: 'sexta', sab: 'sábado', dom: 'domingo' }
const ORDEM = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom']

const sem = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

// "segunda a sexta", "sábado e domingo", "segunda, terça, quinta, sexta e sábado"
export function descreverDias(dias: string[]): string {
  const idx = ORDEM.filter((d) => dias.includes(d)).map((d) => ORDEM.indexOf(d))
  const partes: string[] = []
  for (let i = 0; i < idx.length;) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++
    if (j - i >= 2) partes.push(`${NOME_DIA[ORDEM[idx[i]]]} a ${NOME_DIA[ORDEM[idx[j]]]}`)
    else for (let k = i; k <= j; k++) partes.push(NOME_DIA[ORDEM[idx[k]]])
    i = j + 1
  }
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0] ?? ''
}

export function ehEscalaHtml(html: string) { return /escalas?/i.test(html) && /class="?grupo/.test(html) && /<table/i.test(html) }

export function lerEscalaHtml(html: string): EscalaHtml {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const titulo = doc.querySelector('.titulo h1')?.textContent?.trim() ?? doc.title
  const periodo = doc.querySelector('.titulo p')?.textContent?.split('·')[0].trim() ?? ''
  const linhas: string[][] = [['Nome', 'Setor', 'Turno', 'Dias de trabalho', 'Dias de repouso', 'Entrada', 'Almoço', 'Volta do almoço', 'Saída', 'Domingo entrada', 'Domingo saída']]
  for (const tabela of Array.from(doc.querySelectorAll('table'))) {
    const ths = Array.from(tabela.querySelectorAll('thead th')).map((th) => sem(th.childNodes[0]?.textContent ?? th.textContent ?? ''))
    const col = (re: RegExp) => ths.findIndex((t) => re.test(t))
    const cNome = col(/^nome/), cTurno = col(/^turno/), cEnt = col(/^entrada/), cAlm = col(/^almoco/), cVolta = col(/^volta/), cSai = col(/^saida/)
    const cDias = DIAS.map((d) => ths.findIndex((t) => t.startsWith(d)))
    if (cNome < 0) continue
    let setor = ''
    for (const tr of Array.from(tabela.querySelectorAll('tbody tr'))) {
      const tds = Array.from(tr.children) as HTMLElement[]
      if (tr.classList.contains('grupo')) { setor = tds[0]?.textContent?.trim() ?? ''; continue }
      const txt = (i: number) => (i >= 0 ? tds[i]?.textContent?.replace(/\s+/g, ' ').trim() ?? '' : '')
      const nome = txt(cNome)
      if (!nome) continue
      const trabalha: string[] = [], folga: string[] = []
      let afastado = false, dom = ['', '']
      DIAS.forEach((d, k) => {
        const td = tds[cDias[k]]
        if (!td) return
        const cls = td.className, t = sem(td.textContent ?? '')
        if (/afast/.test(cls) || /ferias|atestado|afast/.test(t)) { afastado = true; return }
        if (/folga|ffixa/.test(cls) || /folga/.test(t)) { folga.push(d); return }
        trabalha.push(d)
        if (d === 'dom') { const h = (td.textContent ?? '').match(/\d{1,2}[:h]\d{2}/g); if (h?.length) dom = [h[0], h[h.length - 1]] }
      })
      // com férias/atestado na semana os dias não dizem a escala normal: deixa em branco
      const turno = txt(cTurno).replace(/\s+/g, '')
      linhas.push([
        nome, setor, turno ? `${turno} turno` : '',
        afastado ? '' : descreverDias(trabalha), afastado ? '' : descreverDias(folga),
        ...[cEnt, cAlm, cVolta, cSai].map((i) => (/\d{1,2}[:h]\d{2}/.test(txt(i)) ? txt(i) : '')), dom[0], dom[1],
      ])
    }
  }
  return { titulo, periodo, linhas, total: linhas.length - 1 }
}
