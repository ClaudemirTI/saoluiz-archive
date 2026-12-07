import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import Marca from '../components/Marca'
import { supabase } from '../supabase'
import { cpfValido, mascaraCpf, soDigitos } from '../cpf'

export default function Cadastro() {
  const [nome, setNome] = useState('')
  const [nascimento, setNascimento] = useState('')
  const [cpf, setCpf] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [senha2, setSenha2] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [pronto, setPronto] = useState(false)

  function validar(): string {
    if (nome.trim().split(/\s+/).length < 2) return 'Informe o nome completo.'
    if (!nascimento) return 'Informe a data de nascimento.'
    const idade = (Date.now() - new Date(nascimento).getTime()) / (365.25 * 24 * 3600 * 1000)
    if (idade < 14 || idade > 100) return 'Confira a data de nascimento.'
    if (!cpfValido(cpf)) return 'CPF inválido. Confira os números.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Informe um e-mail válido.'
    if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.'
    if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return 'Use letras e números na senha.'
    if (senha !== senha2) return 'As senhas não são iguais.'
    return ''
  }

  async function cadastrar(e: FormEvent) {
    e.preventDefault()
    const problema = validar()
    setErro(problema)
    if (problema) return
    setEnviando(true)
    const { error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password: senha,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          nome_completo: nome.trim().replace(/\s+/g, ' '),
          cpf: soDigitos(cpf),
          data_nascimento: nascimento,
        },
      },
    })
    setEnviando(false)
    if (error) {
      setErro('Não foi possível concluir o cadastro. Confira se o CPF ou o e-mail já não estão cadastrados.')
      return
    }
    setPronto(true)
  }

  if (pronto) {
    return (
      <main className="acesso">
        <div className="acesso-caixa">
          <Marca />
          <div className="titulo">
            <h1>Cadastro enviado!</h1>
            <p>
              Enviamos um e-mail para <strong>{email.trim().toLowerCase()}</strong>. Clique no link para confirmar
              seu endereço. Depois disso, seu acesso será liberado assim que o administrador aprovar.
            </p>
          </div>
          <Link className="botao" to="/login" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            Voltar para o login
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="acesso">
      <div className="acesso-caixa">
        <Marca />
        <div className="titulo">
          <h1>Cadastro</h1>
          <p>Preencha seus dados. O acesso é liberado depois da aprovação do administrador.</p>
        </div>
        <form className="form" onSubmit={cadastrar} noValidate>
          <div className="campo">
            <label htmlFor="nome">Nome completo</label>
            <input id="nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="linha-2">
            <div className="campo">
              <label htmlFor="nascimento">Data de nascimento</label>
              <input id="nascimento" type="date" autoComplete="bday" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="cpf">CPF</label>
              <input
                id="cpf"
                inputMode="numeric"
                placeholder="000.000.000-00"
                value={cpf}
                onChange={(e) => setCpf(mascaraCpf(e.target.value))}
              />
            </div>
          </div>
          <div className="campo">
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="senha">Senha</label>
            <input id="senha" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            <small>Mínimo de 8 caracteres, com letras e números.</small>
          </div>
          <div className="campo">
            <label htmlFor="senha2">Confirme a senha</label>
            <input id="senha2" type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} />
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <button className="botao" type="submit" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Criar cadastro'}
          </button>
        </form>
        <p className="rodape-acesso">
          Já tem cadastro? <Link to="/login">Entrar</Link>
        </p>
      </div>
    </main>
  )
}
