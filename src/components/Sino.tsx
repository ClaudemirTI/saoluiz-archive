import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'

interface Notificacao {
  id: number
  titulo: string
  mensagem: string | null
  link: string | null
  lida: boolean
  criado_em: string
}

function haQuanto(data: string) {
  const min = Math.round((Date.now() - new Date(data).getTime()) / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `há ${h} h`
  return new Date(data).toLocaleDateString('pt-BR')
}

export default function Sino() {
  const { usuario } = useAuth()
  const navigate = useNavigate()
  const [lista, setLista] = useState<Notificacao[]>([])
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  async function carregar() {
    const { data } = await supabase
      .from('notificacoes')
      .select('id, titulo, mensagem, link, lida, criado_em')
      .order('criado_em', { ascending: false })
      .limit(20)
    setLista((data as Notificacao[]) ?? [])
  }

  useEffect(() => {
    if (!usuario) return
    carregar()
    // Aviso novo chega na hora
    const canal = supabase
      .channel(`notificacoes-${usuario.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notificacoes', filter: `usuario_id=eq.${usuario.id}` }, () => carregar())
      .subscribe()
    // Garantia: confere de novo ao voltar para a aba e a cada 2 minutos
    const aoVoltar = () => document.visibilityState === 'visible' && carregar()
    document.addEventListener('visibilitychange', aoVoltar)
    const t = setInterval(carregar, 120000)
    return () => {
      supabase.removeChannel(canal)
      document.removeEventListener('visibilitychange', aoVoltar)
      clearInterval(t)
    }
  }, [usuario?.id])

  // Fecha ao clicar fora
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])

  const naoLidas = lista.filter((n) => !n.lida).length

  // Mostra a contagem no título da aba do navegador
  useEffect(() => {
    document.title = naoLidas > 0 ? `(${naoLidas}) São Luiz Archive` : 'São Luiz Archive'
  }, [naoLidas])

  async function abrir(n: Notificacao) {
    setAberto(false)
    if (!n.lida) {
      setLista((l) => l.map((x) => (x.id === n.id ? { ...x, lida: true } : x)))
      await supabase.rpc('marcar_notificacao_lida', { p_id: n.id })
    }
    if (n.link) navigate(n.link)
  }

  async function lerTodas() {
    setLista((l) => l.map((x) => ({ ...x, lida: true })))
    await supabase.rpc('marcar_todas_lidas')
  }

  return (
    <div className="sino" ref={caixa}>
      <button
        type="button"
        className="sino-botao"
        aria-label={naoLidas > 0 ? `Notificações: ${naoLidas} não lidas` : 'Notificações'}
        aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10 21h4" />
        </svg>
        {naoLidas > 0 && <span className="sino-contador">{naoLidas > 9 ? '9+' : naoLidas}</span>}
      </button>
      {aberto && (
        <div className="sino-painel" role="dialog" aria-label="Notificações">
          <div className="sino-topo">
            <strong>Notificações</strong>
            {naoLidas > 0 && <button type="button" className="sino-link" onClick={lerTodas}>Marcar todas como lidas</button>}
          </div>
          {lista.length === 0 ? (
            <p className="sino-vazio">Nenhuma notificação por enquanto.</p>
          ) : (
            <ul>
              {lista.map((n) => (
                <li key={n.id}>
                  <button type="button" className={`sino-item${n.lida ? '' : ' nova'}`} onClick={() => abrir(n)}>
                    <span className="sino-ponto" aria-hidden="true" />
                    <span className="sino-texto">
                      <strong>{n.titulo}</strong>
                      {n.mensagem && <span>{n.mensagem}</span>}
                      <small>{haQuanto(n.criado_em)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
