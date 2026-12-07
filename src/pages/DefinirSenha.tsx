import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Marca from '../components/Marca'
import { supabase } from '../supabase'

// Página aberta pelo link do convite: a pessoa cria a própria senha
export default function DefinirSenha() {
  const navigate = useNavigate()
  const [temSessao, setTemSessao] = useState<boolean | null>(null)
  const [senha, setSenha] = useState('')
  const [senha2, setSenha2] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    // o link do convite traz o acesso no endereço; o Supabase lê sozinho
    const t = setTimeout(async () => {
      const { data } = await supabase.auth.getSession()
      setTemSessao(Boolean(data.session))
    }, 400)
    return () => clearTimeout(t)
  }, [])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (senha.length < 8) { setErro('A senha precisa ter pelo menos 8 caracteres.'); return }
    if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) { setErro('Use letras e números na senha.'); return }
    if (senha !== senha2) { setErro('As senhas não são iguais.'); return }
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) { setErro('Não foi possível salvar a senha. Peça um novo convite ao administrador.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'definiu_senha' })
    navigate('/', { replace: true })
  }

  return (
    <main className="acesso">
      <div className="acesso-caixa">
        <Marca />
        {temSessao === null && <p className="rodape-acesso">Carregando…</p>}
        {temSessao === false && (
          <div className="titulo">
            <h1>Link expirado</h1>
            <p>Este convite não é mais válido. Peça ao administrador para enviar um novo.</p>
          </div>
        )}
        {temSessao && (
          <>
            <div className="titulo">
              <h1>Crie sua senha</h1>
              <p>Ela vai ser usada junto com o seu CPF para entrar no portal. Só você vai saber.</p>
            </div>
            <form className="form" onSubmit={salvar} noValidate>
              <div className="campo">
                <label htmlFor="nova">Nova senha</label>
                <input id="nova" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
                <small>Mínimo de 8 caracteres, com letras e números.</small>
              </div>
              <div className="campo">
                <label htmlFor="nova2">Confirme a senha</label>
                <input id="nova2" type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} />
              </div>
              {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
              <button className="botao" type="submit" disabled={enviando}>{enviando ? 'Salvando…' : 'Salvar e entrar'}</button>
            </form>
          </>
        )}
      </div>
    </main>
  )
}
