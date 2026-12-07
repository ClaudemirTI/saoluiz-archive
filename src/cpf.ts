export const soDigitos = (v: string) => v.replace(/\D/g, '')

export function mascaraCpf(v: string) {
  const d = soDigitos(v).slice(0, 11)
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2')
}

export function cpfValido(v: string) {
  const c = soDigitos(v)
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false
  const d = c.split('').map(Number)
  const dv = (n: number) => {
    let s = 0
    for (let i = 0; i < n; i++) s += d[i] * (n + 1 - i)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === d[9] && dv(10) === d[10]
}

// Mostra o CPF com o meio escondido: 079.***.***-43
export const cpfOculto = (v: string) => {
  const d = soDigitos(v)
  return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9)}` : '—'
}

// ---------- CNPJ (numérico e o novo formato alfanumérico) ----------
export const limparCnpj = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14)

export function mascaraCnpj(v: string) {
  const c = limparCnpj(v)
  return c
    .replace(/^(\w{2})(\w)/, '$1.$2')
    .replace(/^(\w{2})\.(\w{3})(\w)/, '$1.$2.$3')
    .replace(/\.(\w{3})(\w)/, '.$1/$2')
    .replace(/(\w{4})(\w)/, '$1-$2')
}

export function cnpjValido(v: string) {
  const c = limparCnpj(v)
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false
  const val = (ch: string) => ch.charCodeAt(0) - 48
  const dv = (base: string, pesos: number[]) => {
    const s = base.split('').reduce((t, ch, i) => t + val(ch) * pesos[i], 0)
    const r = s % 11
    return r < 2 ? 0 : 11 - r
  }
  const d1 = dv(c.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const d2 = dv(c.slice(0, 12) + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return d1 === val(c[12]) && d2 === val(c[13])
}
