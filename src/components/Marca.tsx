import { useEffect, useState } from 'react'

// Logo da marca nas cores de cada tema (Claro e Vermelho São Luiz usam a original)
const LOGO: Record<string, string> = {
  escuro: '/logo-saoluiz-escuro.png',
  prata: '/logo-saoluiz-prata.png',
  'azul-dourado': '/logo-saoluiz-azul-dourado.png',
  executivo: '/logo-saoluiz-executivo.png',
}

function useTemaAtual() {
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema ?? 'escuro')
  useEffect(() => {
    const obs = new MutationObserver(() => setTema(document.documentElement.dataset.tema ?? 'escuro'))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] })
    return () => obs.disconnect()
  }, [])
  return tema
}

export default function Marca() {
  const tema = useTemaAtual()
  return (
    <div className="marca">
      <img src={LOGO[tema] ?? '/logo-saoluiz.png'} alt="São Luiz Supermercados" />
      <div className="marca-nome">
        <strong>São Luiz</strong>
        <span>Archive</span>
      </div>
    </div>
  )
}
