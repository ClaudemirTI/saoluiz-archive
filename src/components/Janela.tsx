import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

// Janela por cima da tela (modal). Usada para ver/editar sem precisar descer até o rodapé.
// O conteúdo normalmente já é um cartão/formulário com título e botão Cancelar; a janela só põe o fundo, o ✕ e o Esc.
let abertas = 0

export default function Janela({ children, fechar, largura = 760, rotulo = 'Janela', semX = false }: { children: ReactNode; fechar: () => void; largura?: number; rotulo?: string; semX?: boolean }) {
  const caixa = useRef<HTMLDivElement>(null)
  const fecharRef = useRef(fechar)
  fecharRef.current = fechar

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    abertas += 1
    document.body.classList.add('com-janela')
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // só a janela de cima fecha
      const todas = document.querySelectorAll('.janela-fundo')
      if (todas[todas.length - 1] === caixa.current?.parentElement) { e.stopPropagation(); fecharRef.current() }
    }
    document.addEventListener('keydown', tecla)
    setTimeout(() => {
      const alvo = caixa.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select, textarea, button:not(.janela-x)')
      ;(alvo ?? caixa.current)?.focus()
    }, 30)
    return () => {
      document.removeEventListener('keydown', tecla)
      abertas -= 1
      if (abertas <= 0) { abertas = 0; document.body.classList.remove('com-janela') }
      antes?.focus?.()
    }
  }, [])

  return createPortal(
    <div className="janela-fundo">
      <div ref={caixa} className="janela" role="dialog" aria-modal="true" aria-label={rotulo} tabIndex={-1} style={{ maxWidth: largura }}>
        {!semX && <button type="button" className="janela-x" aria-label="Fechar" title="Fechar (Esc)" onClick={fechar}>✕</button>}
        {children}
      </div>
    </div>,
    document.body,
  )
}
