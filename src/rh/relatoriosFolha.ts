// Leitura dos relatórios da folha em PDF (sistema da contabilidade): Admissão, Cargos e salários, CPF, CTPS e Relação cadastral.
// Todos trazem a matrícula (7 dígitos) e o nome; o cabeçalho traz a empresa (código, razão social) e o CNPJ.
export type TipoRelatorio = 'cargos' | 'cpf' | 'ctps' | 'admissao' | 'relacao' | 'setor'
export interface EmpresaLida { codigo: string | null; razao_social: string | null; cnpj: string | null }
export interface ItemLido { matricula: string; nome: string; cargo?: string; salario?: number; cpf?: string; ctps?: string; admissao?: string; setor?: string; erro?: string }

// junta os pedaços de texto do PDF em linhas (mesma altura na página)
// colunas=true: onde há um vão grande (2+ espaços) entre os pedaços, põe " | " (separa nome e função)
export async function linhasDoPdf(dados: ArrayBuffer, colunas = false): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist')
  if (typeof window !== 'undefined') {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(dados) }).promise
  const linhas: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const pag = await doc.getPage(p)
    const tc = await pag.getTextContent()
    const itens = (tc.items as { str: string; transform: number[]; width: number }[]).filter((i) => i.str.trim())
    const grupos: { y: number; itens: { x: number; fim: number; s: string }[] }[] = []
    for (const it of itens) {
      const y = it.transform[5], x = it.transform[4]
      let g = grupos.find((gr) => Math.abs(gr.y - y) < 2.5)
      if (!g) { g = { y, itens: [] }; grupos.push(g) }
      g.itens.push({ x, fim: x + it.width, s: it.str })
    }
    grupos.sort((a, b) => b.y - a.y)
    for (const g of grupos) {
      g.itens.sort((a, b) => a.x - b.x)
      let txt = '', fimAnt = -1
      for (const it of g.itens) { const vao = fimAnt >= 0 ? it.x - fimAnt : 0; txt += (colunas && vao > 8 ? ' | ' : vao > 1.5 ? ' ' : '') + it.s; fimAnt = it.fim }
      linhas.push(txt.replace(/\s+/g, ' ').trim())
    }
  }
  return linhas
}

const RE_CNPJ = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/
const RE_MATRIC = /^(\d{7})\s+([A-ZÀ-Ý][A-ZÀ-Ý' .-]+?)(?:\s+(.*))?$/
const RE_CPF = /\b(\d{3}\.\d{3}\.\d{3}-\d{2})\b/

export function empresaDoRelatorio(linhas: string[]): EmpresaLida {
  const cnpj = linhas.join(' ').match(RE_CNPJ)?.[0] ?? null
  const l = linhas.find((x) => /^\d{4}\s+\D/.test(x) && /LTDA|EPP|S\/A|EIRELI|\bME\b/.test(x))
  const m = l?.match(/^(\d{4})\s+(.+?)(?:\s+\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})?$/)
  return { codigo: m?.[1] ?? null, razao_social: m?.[2]?.replace(/\s+Funcionarios\b.*$/i, '').trim() ?? null, cnpj: cnpj ? cnpj.replace(/\D/g, '') : null }
}

export function detectarTipo(linhas: string[]): TipoRelatorio | null {
  const t = linhas.slice(0, 15).join(' ').toUpperCase()
  // Relação de funcionários por setor (vem antes: o título também diz "Relação cadastral")
  if (/FUNCION[ÁA]RIOS POR SETOR/.test(t)) return 'setor'
  // Relação cadastral: admissão, CPF e função na mesma linha
  if (/RELA[ÇC][ÃA]O CADASTRAL|ADMISSAO \/ CPF \/ FUNCAO/.test(t) || /ADMISS[ÃA]O\s+CPF\s+FUN[ÇC][ÃA]O/.test(t)) return 'relacao'
  if (/CTPS/.test(t) && !/CPF/.test(t)) return 'ctps'
  if (/NUM CPF|DOCUMENTACAO/.test(t)) return 'cpf'
  if (/ADMISS/.test(t)) return 'admissao'
  if (/SALARIO|SAL 1|FUNCAO E SALARIO/.test(t)) return 'cargos'
  return null
}

// nome = palavras até o primeiro pedaço com número (o PDF põe PIS, RG ou código na mesma linha)
const soNome = (t: string) => { const p: string[] = []; for (const w of t.split(' ')) { if (/\d/.test(w)) break; p.push(w) } return p.join(' ').trim() }

export function lerRelatorio(tipo: TipoRelatorio, linhas: string[]): ItemLido[] {
  const fim = linhas.findIndex((l) => /^Total\b/i.test(l))
  const ls = fim >= 0 ? linhas.slice(0, fim) : linhas
  const idx = ls.map((l, i) => (RE_MATRIC.test(l) ? i : -1)).filter((i) => i >= 0)
  // o dado de cada pessoa está nas linhas entre a dela e a próxima (ou, conforme o leitor de PDF, entre a anterior e a dela)
  const achar = (k: number, re: RegExp) => {
    const ini = idx[k], prox = idx[k + 1] ?? ls.length, ant = idx[k - 1] ?? -1
    for (let i = ini + 1; i < prox; i++) { const m = ls[i].match(re); if (m) return m }
    for (let i = ini - 1; i > ant; i--) { const m = ls[i].match(re); if (m) return m }
    return null
  }
  const out: ItemLido[] = []
  idx.forEach((li, k) => {
    const [, matricula, nomeBruto, resto = ''] = ls[li].match(RE_MATRIC)!
    const linha = `${nomeBruto} ${resto}`.trim()
    if (tipo === 'relacao') {
      const a = linha.match(/^(.+?)\s+(\d{2})\/(\d{2})\/(\d{4})\s+(\d{3}\.\d{3}\.\d{3}-\d{2})\s*(.*)$/)
      out.push(a ? { matricula, nome: a[1].trim(), admissao: `${a[4]}-${a[3]}-${a[2]}`, cpf: a[5].replace(/\D/g, ''), cargo: a[6].trim().toUpperCase() || undefined }
        : { matricula, nome: soNome(linha), erro: 'admissão/CPF não encontrados' })
    } else if (tipo === 'admissao') {
      const a = linha.match(/^(.+?)\s+(\d{2})\/(\d{2})\/(\d{4})\s*(.*)$/)
      out.push(a ? { matricula, nome: a[1].trim(), admissao: `${a[4]}-${a[3]}-${a[2]}`, cargo: a[5].trim() || undefined } : { matricula, nome: soNome(linha), erro: 'data de admissão não encontrada' })
    } else if (tipo === 'ctps') {
      const c = linha.match(/^(.+?)\s+(\d*)\/(\d*)-(\d*)\/([A-Z]{0,2})$/)
      if (!c) out.push({ matricula, nome: soNome(linha), erro: 'CTPS não encontrada' })
      else { const [, nome, num, serie, , uf] = c; out.push(num ? { matricula, nome: nome.trim(), ctps: `${num} / série ${serie}${uf ? `-${uf}` : ''}` } : { matricula, nome: nome.trim(), erro: 'sem CTPS no relatório' }) }
    } else if (tipo === 'cpf') {
      const c = linha.match(RE_CPF) ?? achar(k, RE_CPF)
      out.push(c ? { matricula, nome: soNome(linha), cpf: c[1].replace(/\D/g, '') } : { matricula, nome: soNome(linha), erro: 'CPF não encontrado' })
    } else {
      const v = achar(k, /^(.*?[A-Za-zÀ-ÿ)].*?)\s*(\d{1,3}(?:\.\d{3})*,\d{2})$/)
      out.push(v ? { matricula, nome: soNome(linha), cargo: v[1].trim(), salario: Number(v[2].replace(/\./g, '').replace(',', '.')) } : { matricula, nome: soNome(linha), erro: 'cargo/salário não encontrado' })
    }
  })
  return out
}

// "Relação funcionários por setor": linha "SETOR 0002 FRENTE DE CAIXA" e, abaixo, "matrícula nome | função".
// Ler as linhas com linhasDoPdf(dados, true) para separar o nome da função.
export function lerSetores(linhas: string[]): ItemLido[] {
  const out: ItemLido[] = []
  let setor = ''
  for (const bruta of linhas) {
    const plana = bruta.replace(/\s*\|\s*/g, ' ').trim()
    const st = plana.match(/^SETOR\s+\d{2,5}\s+(.+)$/i)
    if (st) { setor = st[1].trim(); continue }
    const m = bruta.match(/^(\d{7})\s+(.+)$/)
    if (!m) continue
    const partes = m[2].split(/\s*\|\s*/).filter(Boolean)
    const nome = partes[0]?.trim() ?? ''
    const cargo = partes.slice(1).join(' ').trim()
    out.push(!setor ? { matricula: m[1], nome, erro: 'setor não encontrado' } : { matricula: m[1], nome, setor, cargo: cargo ? cargo.toUpperCase() : undefined })
  }
  return out
}
