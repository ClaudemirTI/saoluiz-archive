// Leitura do XML da NF-e (layout 4.00) no próprio navegador.
export interface ItemNota { n: number; codigo: string; ean: string | null; descricao: string; unidade: string; quantidade: number; valorTotal: number }
export interface NotaLida {
  chave: string; numero: string; serie: string; emissao: string
  emitente: { documento: string; nome: string; inscricao: string | null }
  destDocumento: string | null; valorTotal: number; itens: ItemNota[]
}

const txt = (el: Element | null | undefined, tag: string) => el?.getElementsByTagName(tag)[0]?.textContent?.trim() ?? ''
const num = (s: string) => (s ? Number(s) : 0)
const ean = (s: string) => (s && /^\d{8,14}$/.test(s) ? s.replace(/^0+(?=\d{8})/, '') : null)

export function lerNFe(xml: string): NotaLida {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Arquivo não é um XML válido.')
  const inf = doc.getElementsByTagName('infNFe')[0]
  if (!inf) throw new Error('Este XML não é de uma NF-e.')
  const chave = (inf.getAttribute('Id') ?? '').replace(/^NFe/, '') || txt(doc.documentElement, 'chNFe')
  const ide = inf.getElementsByTagName('ide')[0]
  const emit = inf.getElementsByTagName('emit')[0]
  const dest = inf.getElementsByTagName('dest')[0]
  const tot = inf.getElementsByTagName('ICMSTot')[0]
  const itens: ItemNota[] = Array.from(inf.getElementsByTagName('det')).map((det, i) => {
    const prod = det.getElementsByTagName('prod')[0]
    const vProd = num(txt(prod, 'vProd'))
    const vDesc = num(txt(prod, 'vDesc'))
    return {
      n: Number(det.getAttribute('nItem') ?? i + 1),
      codigo: txt(prod, 'cProd'),
      ean: ean(txt(prod, 'cEAN')) ?? ean(txt(prod, 'cEANTrib')),
      descricao: txt(prod, 'xProd'),
      unidade: txt(prod, 'uCom').toUpperCase(),
      quantidade: num(txt(prod, 'qCom')),
      valorTotal: Math.round((vProd - vDesc) * 100) / 100,
    }
  })
  return {
    chave: /^\d{44}$/.test(chave) ? chave : '',
    numero: txt(ide, 'nNF'),
    serie: txt(ide, 'serie'),
    emissao: (txt(ide, 'dhEmi') || txt(ide, 'dEmi')).slice(0, 10),
    emitente: { documento: txt(emit, 'CNPJ') || txt(emit, 'CPF'), nome: txt(emit, 'xNome'), inscricao: txt(emit, 'IE') || null },
    destDocumento: txt(dest, 'CNPJ') || txt(dest, 'CPF') || null,
    valorTotal: num(txt(tot, 'vNF')),
    itens,
  }
}

// Unidade da nota que já é a mesma medida do produto (não precisa de fator)
export function mesmaMedida(unidadeNota: string, unidadeProduto: string) {
  const u = unidadeNota.toUpperCase()
  if (unidadeProduto === 'kg') return ['KG', 'KGS', 'QUILO'].includes(u)
  if (unidadeProduto === 'un') return ['UN', 'UND', 'UNID', 'UNIDADE', 'PC', 'PÇ', 'PCT', 'BDJ', 'BJ'].includes(u)
  if (unidadeProduto === 'pe') return ['PE', 'PÉ', 'UN', 'UND'].includes(u)
  if (unidadeProduto === 'cx') return ['CX', 'CAIXA'].includes(u)
  return false
}
