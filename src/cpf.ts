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
