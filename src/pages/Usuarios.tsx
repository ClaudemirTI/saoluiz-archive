import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { supabase, NOME_PAPEL, type Papel, type Usuario } from '../supabase'
import { cpfOculto, cpfValido, mascaraCpf, soDigitos } from '../cpf'
import { useAuth } from '../auth'

interface Filial { id: number; codigo: string; cidade: string }

const PAPEIS = Object.keys(NOME_PAPEL) as Papel[]

export default function Usuarios() {
  const { usuario: eu } = useAuth()
  const [lista, setLista] = useState<Usuario[]>([])
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [abertoId, setAbertoId] = useState<string | null>(null)
  const [papel, setPapel] = useState<Papel>('lider_hort')
  const [marcadas, setMarcadas] = useState<number[]>([])
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  const [novoAberto, setNovoAberto] = useState(false)
  const [nNome, setNNome] = useState('')
  const [nNasc, setNNasc] = useState('')
  const [nCpf, setNCpf] = useState('')
  const [nEmail, setNEmail] = useState('')
  const [nPapel, setNPapel] = useState<Papel>('lider_hort')
  const [nFiliais, setNFiliais] = useState<number[]>([])
  const [nErro, setNErro] = useState('')
  const [nOk, setNOk] = useState('')
  const [nEnviando, setNEnviando] = useState(false)

  async function carregar() {
    const [u, f] = await Promise.all([
      supabase.from('usuarios').select('id, nome_completo, cpf, data_nascimento, email, papel, status, criado_em').order('criado_em', { ascending: false }),
      supabase.from('filiais').select('id, codigo, cidade').eq('ativa', true).order('codigo'),
    ])
    setLista((u.data as Usuario[]) ?? [])
    setFiliais((f.data as Filial[]) ?? [])
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])

  function abrir(u: Usuario) {
    setAbertoId(abertoId === u.id ? null : u.id)
    setPapel(u.papel ?? 'lider_hort')
    setMarcadas([])
    setErro('')
  }

  async function aprovar(id: string) {
    setErro('')
    const { error } = await supabase.rpc('aprovar_usuario', { p_usuario_id: id, p_papel: papel, p_filiais: marcadas })
    if (error) { setErro('Não foi possível aprovar. Tente de novo.'); return }
    setAbertoId(null)
    carregar()
  }

  async function bloquear(u: Usuario) {
    if (u.id === eu?.id) return
    const novo = u.status === 'bloqueado' ? 'ativo' : 'bloqueado'
    const { error } = await supabase.from('usuarios').update({ status: novo }).eq('id', u.id)
    if (error) { setErro('Não foi possível alterar o acesso.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: novo === 'bloqueado' ? 'bloqueou_usuario' : 'desbloqueou_usuario', p_detalhes: { usuario_id: u.id } })
    carregar()
  }

  async function adicionar(e: FormEvent) {
    e.preventDefault()
    setNErro(''); setNOk('')
    if (nNome.trim().split(/\s+/).length < 2) { setNErro('Informe o nome completo.'); return }
    if (!nNasc) { setNErro('Informe a data de nascimento.'); return }
    if (!cpfValido(nCpf)) { setNErro('CPF inválido.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nEmail.trim())) { setNErro('Informe um e-mail válido.'); return }
    setNEnviando(true)
    const { data, error } = await supabase.functions.invoke('criar-usuario', {
      body: {
        nome_completo: nNome, data_nascimento: nNasc, cpf: soDigitos(nCpf), email: nEmail,
        papel: nPapel, filiais: nFiliais, redirect_to: `${window.location.origin}/definir-senha`,
      },
    })
    setNEnviando(false)
    if (error) {
      let msg = 'Não foi possível adicionar o usuário.'
      try { const corpo = await (error as { context?: Response }).context?.json(); if (corpo?.erro) msg = corpo.erro } catch { /* mantém a mensagem padrão */ }
      setNErro(msg)
      return
    }
    if (data?.ok) {
      setNOk(`Convite enviado para ${nEmail.trim().toLowerCase()}. A pessoa cria a própria senha pelo link do e-mail.`)
      setNNome(''); setNNasc(''); setNCpf(''); setNEmail(''); setNFiliais([])
      carregar()
    }
  }

  const pendentes = lista.filter((u) => u.status === 'pendente').length

  return (
    <>
      <header className="cabecalho">
        <span>{pendentes} aguardando aprovação</span>
        <h2>Usuários</h2>
      </header>
      <div>
        <button className="botao" type="button" onClick={() => { setNovoAberto(!novoAberto); setNErro(''); setNOk('') }}>
          {novoAberto ? 'Fechar' : '+ Adicionar usuário'}
        </button>
      </div>
      {novoAberto && (
        <form className="cartao form" onSubmit={adicionar} noValidate>
          <h3>Novo usuário</h3>
          <p>A pessoa recebe um convite por e-mail e cria a própria senha. O acesso já entra liberado com o perfil escolhido.</p>
          <div className="campo">
            <label htmlFor="n-nome">Nome completo</label>
            <input id="n-nome" value={nNome} onChange={(e) => setNNome(e.target.value)} />
          </div>
          <div className="form-linha">
            <div className="campo">
              <label htmlFor="n-nasc">Data de nascimento</label>
              <input id="n-nasc" type="date" value={nNasc} onChange={(e) => setNNasc(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="n-cpf">CPF</label>
              <input id="n-cpf" inputMode="numeric" placeholder="000.000.000-00" value={nCpf} onChange={(e) => setNCpf(mascaraCpf(e.target.value))} />
            </div>
          </div>
          <div className="form-linha">
            <div className="campo" style={{ flex: '2 1 240px' }}>
              <label htmlFor="n-email">E-mail</label>
              <input id="n-email" type="email" value={nEmail} onChange={(e) => setNEmail(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="n-papel">Perfil</label>
              <select id="n-papel" value={nPapel} onChange={(e) => setNPapel(e.target.value as Papel)}>
                {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
              </select>
            </div>
          </div>
          <div className="campo">
            <label>Filiais</label>
            {filiais.length === 0 ? (
              <small>Nenhuma filial cadastrada ainda. Cadastre na aba Filiais.</small>
            ) : (
              <div className="filiais-lista">
                {filiais.map((f) => (
                  <label key={f.id}>
                    <input type="checkbox" checked={nFiliais.includes(f.id)}
                      onChange={(e) => setNFiliais(e.target.checked ? [...nFiliais, f.id] : nFiliais.filter((x) => x !== f.id))} />
                    {f.codigo} · {f.cidade}
                  </label>
                ))}
              </div>
            )}
          </div>
          {nErro && <div className="aviso aviso-erro" role="alert">{nErro}</div>}
          {nOk && <div className="aviso aviso-ok" role="status">{nOk}</div>}
          <div><button className="botao" type="submit" disabled={nEnviando}>{nEnviando ? 'Enviando convite…' : 'Adicionar e enviar convite'}</button></div>
        </form>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div className="tabela-box">
        <table>
          <thead>
            <tr><th>Nome</th><th>CPF</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th></th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={6} className="vazio">Carregando…</td></tr>}
            {!carregando && lista.length === 0 && <tr><td colSpan={6} className="vazio">Nenhum usuário ainda.</td></tr>}
            {lista.map((u) => (
              <Fragment key={u.id}>
                <tr>
                  <td><strong>{u.nome_completo}</strong></td>
                  <td>{cpfOculto(u.cpf)}</td>
                  <td>{u.email}</td>
                  <td>{u.papel ? NOME_PAPEL[u.papel] : '—'}</td>
                  <td><span className={`etiqueta ${u.status}`}>{u.status}</span></td>
                  <td style={{ textAlign: 'right' }}>
                    {u.status === 'pendente' ? (
                      <button className="botao-sec" type="button" onClick={() => abrir(u)}>Aprovar</button>
                    ) : u.id !== eu?.id ? (
                      <button className={`botao-sec${u.status === 'ativo' ? ' botao-perigo' : ''}`} type="button" onClick={() => bloquear(u)}>
                        {u.status === 'ativo' ? 'Bloquear' : 'Desbloquear'}
                      </button>
                    ) : null}
                  </td>
                </tr>
                {abertoId === u.id && (
                  <tr>
                    <td colSpan={6} style={{ padding: 0, whiteSpace: 'normal' }}>
                      <div className="painel-aprovar">
                        <div className="campo">
                          <label htmlFor={`papel-${u.id}`}>Perfil</label>
                          <select id={`papel-${u.id}`} value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
                            {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
                          </select>
                        </div>
                        <div className="campo" style={{ flex: 1 }}>
                          <label>Filiais</label>
                          {filiais.length === 0 ? (
                            <small>Nenhuma filial cadastrada ainda.</small>
                          ) : (
                            <div className="filiais-lista">
                              {filiais.map((f) => (
                                <label key={f.id}>
                                  <input
                                    type="checkbox"
                                    checked={marcadas.includes(f.id)}
                                    onChange={(e) => setMarcadas(e.target.checked ? [...marcadas, f.id] : marcadas.filter((x) => x !== f.id))}
                                  />
                                  {f.codigo} · {f.cidade}
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                        <button className="botao" type="button" style={{ padding: '0 24px' }} onClick={() => aprovar(u.id)}>Liberar acesso</button>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
