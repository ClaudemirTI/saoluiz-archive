import { Fragment, useEffect, useState } from 'react'
import { supabase, NOME_PAPEL, type Papel, type Usuario } from '../supabase'
import { cpfOculto } from '../cpf'
import { useAuth } from '../auth'

interface Filial { id: number; codigo: string; nome: string }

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

  async function carregar() {
    const [u, f] = await Promise.all([
      supabase.from('usuarios').select('id, nome_completo, cpf, data_nascimento, email, papel, status, criado_em').order('criado_em', { ascending: false }),
      supabase.from('filiais').select('id, codigo, nome').eq('ativa', true).order('codigo'),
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

  const pendentes = lista.filter((u) => u.status === 'pendente').length

  return (
    <>
      <header className="cabecalho">
        <span>{pendentes} aguardando aprovação</span>
        <h1>Usuários</h1>
      </header>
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
                                  {f.codigo} · {f.nome}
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
