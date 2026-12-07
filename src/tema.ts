export type Tema = 'escuro' | 'claro' | 'sao-luiz'

export const TEMAS: { id: Tema; nome: string; descricao: string; cores: [string, string, string] }[] = [
  { id: 'escuro', nome: 'Escuro', descricao: 'Preto com destaque amarelo', cores: ['#000000', '#0f0f0f', '#ffcc00'] },
  { id: 'claro', nome: 'Claro', descricao: 'Fundo branco, bom para telas no sol', cores: ['#f5f5f3', '#ffffff', '#ffcc00'] },
  { id: 'sao-luiz', nome: 'Vermelho São Luiz', descricao: 'As cores da marca', cores: ['#170404', '#260a0a', '#ffcc00'] },
]

const CHAVE = 'saoluiz-archive:tema'

export function aplicarTema(tema: Tema) {
  document.documentElement.dataset.tema = tema
  const fundo = TEMAS.find((t) => t.id === tema)?.cores[0] ?? '#000000'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', fundo)
  try {
    localStorage.setItem(CHAVE, tema)
  } catch {
    /* navegador sem armazenamento: o tema vale só nesta visita */
  }
}

// Tema usado antes do login (lembrado neste aparelho)
export function temaSalvo(): Tema {
  try {
    const t = localStorage.getItem(CHAVE)
    if (t === 'escuro' || t === 'claro' || t === 'sao-luiz') return t
  } catch {
    /* ignora */
  }
  return 'escuro'
}
