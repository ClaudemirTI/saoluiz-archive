import { useEffect, useState } from 'react'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'

export default function Escalas() {
  const { usuario, nivel } = useAuth()
  const master = usuario?.papel === 'master'
  const [link, setLink] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [editando, setEditando] = useState('')
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')

  async function carregar() {
    const { data } = await supabase.from('aplicacoes').select('link_externo').eq('id', 'escalas').maybeSingle()
    const l = (data as { link_externo: string | null } | null)?.link_externo ?? null
    setLink(l)
    setEditando(l ?? '')
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])

  async function salvar() {
    setErro(''); setOk('')
    const v = editando.trim()
    if (v && !/^https:\/\/\S+$/.test(v)) { setErro('O link precisa começar com https://'); return }
    const { error } = await supabase.rpc('definir_link_aplicacao', { p_aplicacao: 'escalas', p_link: v || null })
    if (error) { setErro('Não foi possível salvar o link.'); return }
    setOk('Link salvo.')
    carregar()
  }

  return (
    <>
      <header className="cabecalho">
        <span>Administrativo · seu acesso: {NOME_NIVEL[nivel('escalas')]}</span>
        <h1>Escalas</h1>
      </header>

      <div className="cartao" style={{ maxWidth: 720 }}>
        <span className="icone">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v16H4zM4 10h16M9 3v4M15 3v4" /></svg>
        </span>
        <div>
          <h3>Sistema de escalas</h3>
          <p>O sistema de escalas abre numa aba nova e tem o login próprio dele.</p>
        </div>
        {carregando ? (
          <p>Carregando…</p>
        ) : link ? (
          <div>
            <a className="botao" href={link} target="_blank" rel="noopener noreferrer">Abrir Escalas ↗</a>
          </div>
        ) : (
          <div className="aviso aviso-ok">O link do sistema de escalas ainda não foi configurado{master ? '. Preencha abaixo.' : '. Fale com o administrador.'}</div>
        )}
      </div>

      {master && (
        <div className="cartao form" style={{ maxWidth: 720 }}>
          <h3>Link do sistema de escalas</h3>
          <p>Só o master vê este campo. Quando o endereço mudar, é só trocar aqui.</p>
          <div className="campo">
            <label htmlFor="link-escalas">Endereço (https://…)</label>
            <input id="link-escalas" type="url" placeholder="https://" value={editando} onChange={(e) => setEditando(e.target.value)} />
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          {ok && <div className="aviso aviso-ok" role="status">{ok}</div>}
          <div><button className="botao" type="button" onClick={salvar}>Salvar link</button></div>
        </div>
      )}
    </>
  )
}
