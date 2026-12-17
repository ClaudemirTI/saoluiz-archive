// Valor em reais por extenso: 1850.5 → "mil, oitocentos e cinquenta reais e cinquenta centavos"
const UN = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZ = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CEM = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

function ate999(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'cem'
  const c = Math.floor(n / 100), r = n % 100
  const partes: string[] = []
  if (c) partes.push(CEM[c])
  if (r) partes.push(r < 20 ? UN[r] : DEZ[Math.floor(r / 10)] + (r % 10 ? ' e ' + UN[r % 10] : ''))
  return partes.join(' e ')
}

function inteiro(n: number): string {
  if (n === 0) return 'zero'
  const grupos: [number, string, string][] = [[1e9, 'bilhão', 'bilhões'], [1e6, 'milhão', 'milhões'], [1e3, 'mil', 'mil'], [1, '', '']]
  const partes: { txt: string; valor: number }[] = []
  let resto = n
  for (const [div, sing, plur] of grupos) {
    const q = Math.floor(resto / div); resto %= div
    if (!q) continue
    if (div === 1e3) partes.push({ txt: q === 1 ? 'mil' : `${ate999(q)} mil`, valor: q })
    else if (div === 1) partes.push({ txt: ate999(q), valor: q })
    else partes.push({ txt: `${ate999(q)} ${q === 1 ? sing : plur}`, valor: q })
  }
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: mil e cem, mil e cinquenta)
  return partes.map((p, i) => {
    if (i === 0) return p.txt
    const ultimo = i === partes.length - 1
    return (ultimo && (p.valor < 100 || p.valor % 100 === 0) ? ' e ' : ' ') + p.txt
  }).join('')
}

export function reaisPorExtenso(valor: number): string {
  const total = Math.round(valor * 100)
  const r = Math.floor(total / 100), c = total % 100
  const milhaoRedondo = r >= 1e6 && r % 1e6 === 0
  const reais = r ? `${inteiro(r)}${milhaoRedondo ? ' de' : ''} ${r === 1 ? 'real' : 'reais'}` : ''
  const cent = c ? `${inteiro(c)} ${c === 1 ? 'centavo' : 'centavos'}` : ''
  return [reais, cent].filter(Boolean).join(' e ') || 'zero reais'
}
