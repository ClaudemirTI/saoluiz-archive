export type Tema = 'escuro' | 'claro' | 'sao-luiz' | 'prata' | 'azul-dourado' | 'executivo' | 'vice'

export const TEMAS: { id: Tema; nome: string; descricao: string; cores: [string, string, string] }[] = [
  { id: 'escuro', nome: 'Escuro', descricao: 'Preto com destaque amarelo', cores: ['#000000', '#0f0f0f', '#ffcc00'] },
  { id: 'claro', nome: 'Claro', descricao: 'Fundo branco, bom para telas no sol', cores: ['#f5f5f3', '#ffffff', '#ffcc00'] },
  { id: 'sao-luiz', nome: 'Vermelho São Luiz', descricao: 'As cores da marca', cores: ['#170404', '#260a0a', '#ffcc00'] },
  { id: 'prata', nome: 'Prata e preto', descricao: 'Sóbrio, estilo plataforma de investimentos', cores: ['#000000', '#0e0e10', '#c7cbd1'] },
  { id: 'azul-dourado', nome: 'Azul e dourado', descricao: 'Azul-marinho com detalhes em ouro', cores: ['#06122b', '#0d1d40', '#d4af37'] },
  { id: 'executivo', nome: 'Executivo', descricao: 'Claro e elegante: marfim, marinho e bronze', cores: ['#f4f1ea', '#ffffff', '#1b2a4a'] },
  { id: 'vice', nome: 'Vice', descricao: 'Fundo branco com letras e gráficos em neon rosa e roxo', cores: ['#ffffff', '#fdf1f9', '#e6007e'] },
]

const CHAVE = 'saoluiz-archive:tema'

export function aplicarTema(tema: Tema) {
  document.documentElement.dataset.tema = tema
  const fundo = TEMAS.find((t) => t.id === tema)?.cores[0] ?? '#000000'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', fundo)
  // ícone da aba do navegador na cor do tema (Claro e Vermelho São Luiz usam a logo original)
  const icone = ['escuro', 'prata', 'azul-dourado', 'executivo'].includes(tema) ? `/logo-saoluiz-${tema}.png` : '/logo-saoluiz.png'
  document.querySelector('link[rel="icon"]')?.setAttribute('href', icone)
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', icone)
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
    if (t && TEMAS.some((x) => x.id === t)) return t as Tema
  } catch {
    /* ignora */
  }
  return 'claro'
}
