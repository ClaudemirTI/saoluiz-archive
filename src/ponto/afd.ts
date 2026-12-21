// Leitura do AFD (Arquivo Fonte de Dados) dos relógios de ponto.
// Dois formatos:
//  • Portaria 1510 (relógios antigos): data ddmmaaaa + hhmm e o empregado pelo PIS (12 dígitos, com zero na frente).
//    Alguns modelos acrescentam um CRC de 4 caracteres no fim de cada linha.
//  • Portaria 671 (REP-C novo, arquivos "AUX…"): data/hora ISO (2026-10-22T06:29:00-0300) e o empregado pelo CPF.
// Este arquivo não importa nada: é usado igual no navegador e na função de servidor (ponto-receber).

export type Formato = '1510' | '671'
export interface CabecalhoAFD { formato: Formato; cnpj: string; razao_social: string; numero_serie: string; gerado_em: string | null }
export interface BatidaAFD { nsr: number; momento: string; tipo: 'pis' | 'cpf'; numero: string }
export interface PessoaAFD { tipo: 'pis' | 'cpf'; numero: string; nome: string; operacao: string }
export interface AFDLido { cabecalho: CabecalhoAFD; batidas: BatidaAFD[]; pessoas: PessoaAFD[]; ultimoNsr: number }

const so = (s: string) => s.replace(/\D/g, '')
// 1510: ddmmaaaa + hhmm, hora do Brasil (−03:00)
const data1510 = (d: string, h: string) => `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}T${h.slice(0, 2)}:${h.slice(2, 4)}:00-03:00`
// 671: 2026-10-22T06:29:00-0300 → 2026-10-22T06:29:00-03:00
const data671 = (s: string) => `${s.slice(0, 19)}${s.slice(19, 22)}:${s.slice(22, 24)}`

export function lerCabecalho(linha: string): CabecalhoAFD | null {
  if (!linha || linha.slice(0, 10) !== '0000000001') return null
  const cnpj = linha.slice(11, 25)
  // 671: depois do CNPJ vem CNO/CAEPF (14) e a data de início sai como aaaa-mm-dd
  if (/^\d{4}-\d{2}-\d{2}$/.test(linha.slice(206, 216))) {
    return { formato: '671', cnpj, razao_social: linha.slice(39, 189).trim(), numero_serie: linha.slice(189, 206), gerado_em: /^\d{4}-\d{2}-\d{2}T/.test(linha.slice(226, 250)) ? data671(linha.slice(226, 250)) : null }
  }
  const dg = linha.slice(220, 228), hg = linha.slice(228, 232)
  return { formato: '1510', cnpj, razao_social: linha.slice(37, 187).trim(), numero_serie: linha.slice(187, 204), gerado_em: /^\d{8}$/.test(dg) && /^\d{4}$/.test(hg) ? data1510(dg, hg) : null }
}

/** Lê as linhas de um AFD. desdeNsr: só as marcações com NSR maior (as já gravadas ficam de fora). desdeData: aaaa-mm-dd. */
export function lerAFD(texto: string, desdeNsr = 0, desdeData?: string): AFDLido {
  const linhas = texto.split(/\r?\n/)
  const cab = lerCabecalho(linhas[0] ?? '')
  if (!cab) throw new Error('Não parece um arquivo AFD de relógio de ponto (cabeçalho não reconhecido).')
  const batidas: BatidaAFD[] = []
  const pessoas = new Map<string, PessoaAFD>()
  let ultimoNsr = 0
  for (let i = 1; i < linhas.length; i++) {
    const l = linhas[i]
    if (l.length < 10 || l.startsWith('999999999')) continue
    const nsr = Number(l.slice(0, 9)), tipo = l[9]
    if (!Number.isFinite(nsr)) continue
    if (nsr > ultimoNsr) ultimoNsr = nsr
    if (tipo === '3') {
      let b: BatidaAFD | null = null
      if (cab.formato === '671') {
        const cpf = so(l.slice(34, 46)).slice(-11)
        if (cpf.length === 11) b = { nsr, momento: data671(l.slice(10, 34)), tipo: 'cpf', numero: cpf }
      } else {
        const pis = so(l.slice(22, 34)).slice(-11)
        if (pis.length === 11 && /^\d{8}$/.test(l.slice(10, 18))) b = { nsr, momento: data1510(l.slice(10, 18), l.slice(18, 22)), tipo: 'pis', numero: pis }
      }
      if (b && nsr > desdeNsr && (!desdeData || b.momento.slice(0, 10) >= desdeData)) batidas.push(b)
    } else if (tipo === '5') {
      // inclusão/alteração/exclusão de empregado no relógio: traz o nome
      const p: PessoaAFD | null = cab.formato === '671'
        ? { operacao: l[34], tipo: 'cpf', numero: so(l.slice(35, 47)).slice(-11), nome: l.slice(47, 99).trim() }
        : { operacao: l[22], tipo: 'pis', numero: so(l.slice(23, 35)).slice(-11), nome: l.slice(35, 87).trim() }
      if (p && p.numero.length === 11 && p.nome && p.operacao !== 'E') pessoas.set(`${p.tipo}${p.numero}`, p)
    }
  }
  return { cabecalho: cab, batidas, pessoas: [...pessoas.values()], ultimoNsr }
}
