import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import Marca from '../components/Marca'
import { supabase } from '../supabase'
import { mascaraCpf, soDigitos } from '../cpf'
import { useAuth } from '../auth'
import { marcarLoginFeito, CHAVE_SAIU, INATIVO_MIN } from '../components/AvisosLogin'

const ERRO_PADRAO = 'CPF ou senha incorretos, ou cadastro ainda não aprovado.'

export default function Login() {
  const { usuario } = useAuth()
  const local = useLocation()
  const pedido = (local.state as { destino?: string } | null)?.destino
  // só caminhos internos do portal
  const inicial = usuario?.tela_inicial ? `/area/${usuario.tela_inicial}` : usuario?.papel === 'chamados' ? '/area/chamados' : '/'
  const destino = pedido && pedido !== '/' && /^\/(?![\/\\])[^\s]*$/.test(pedido) && !pedido.startsWith('/login') ? pedido : inicial
  const [cpf, setCpf] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [saiuInativo] = useState(() => { try { return localStorage.getItem(CHAVE_SAIU) === '1' } catch { return false } })

  if (usuario) return <Navigate to={destino} replace />

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (soDigitos(cpf).length !== 11 || !senha) {
      setErro('Preencha o CPF e a senha.')
      return
    }
    setEnviando(true)
    const { data, error } = await supabase.functions.invoke('login-cpf', {
      body: { cpf: soDigitos(cpf), senha },
    })
    if (error || !data?.access_token) {
      // 429 = muitas tentativas erradas: mostra a mensagem do servidor
      let msg = ERRO_PADRAO
      try {
        const ctx = (error as { context?: Response } | null)?.context
        if (ctx?.status === 429) msg = ((await ctx.json()) as { erro?: string }).erro ?? msg
      } catch { /* mantém a mensagem padrão */ }
      setErro(msg)
      setEnviando(false)
      return
    }
    const { error: erroSessao } = await supabase.auth.setSession({
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    })
    if (erroSessao) setErro(ERRO_PADRAO)
    else marcarLoginFeito()
    setEnviando(false)
  }

  return (
    <main className="acesso">
      <div className="acesso-caixa">
        <Marca />
        <div className="titulo">
          <h1>Bom dia!</h1>
          <p>Entre com seu CPF e senha para acessar as aplicações da São Luiz.</p>
        </div>
        <form className="form" onSubmit={entrar} noValidate>
          <div className="campo">
            <label htmlFor="cpf">CPF</label>
            <input
              id="cpf"
              inputMode="numeric"
              autoComplete="username"
              placeholder="000.000.000-00"
              value={cpf}
              onChange={(e) => setCpf(mascaraCpf(e.target.value))}
            />
          </div>
          <div className="campo">
            <label htmlFor="senha">Senha</label>
            <input
              id="senha"
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          </div>
          {saiuInativo && !erro && <div className="aviso" role="status">⏳ Você saiu porque ficou {INATIVO_MIN} minutos sem usar o portal. Entre de novo para continuar.</div>}
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <button className="botao" type="submit" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <p className="rodape-acesso">
          Primeiro acesso? <Link to="/cadastro">Faça seu cadastro</Link>
        </p>
      </div>
    </main>
  )
}
