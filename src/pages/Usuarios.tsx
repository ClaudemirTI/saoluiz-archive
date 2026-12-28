import { Fragment, useEffect, useState, type FormEvent } from 'react'
import { supabase, NOME_PAPEL, type Papel, type Usuario } from '../supabase'
import { cpfOculto, cpfValido, mascaraCpf, soDigitos } from '../cpf'
import { useAuth } from '../auth'
import AcessosEditor, { type Filial } from '../components/AcessosEditor'
import { AREAS } from '../areas'
import Janela from '../components/Janela'

const PAPEIS = Object.keys(NOME_PAPEL) as Papel[]

export default function Usuarios() {
  const { usuario: eu } = useAuth()
  const [linkAcesso, setLinkAcesso] = useState<{ nome: string; link: string } | null>(null)
  const [lista, setLista] = useState<Usuario[]>([])
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [aberto, setAberto] = useState<{ id: string; modo: 'aprovar' | 'editar' } | null>(null)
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
      supabase.from('usuarios').select('id, nome_completo, cpf, data_nascimento, email, papel, status, tela_inicial, criado_em').order('criado_em', { ascending: false }),
      supabase.from('filiais').select('id, codigo, nome, cidade').eq('ativa', true).order('codigo'),
    ])
    setLista((u.data as Usuario[]) ?? [])
    setFiliais((f.data as Filial[]) ?? [])
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])

  function abrir(u: Usuario, modo: 'aprovar' | 'editar') {
    setAberto(aberto?.id === u.id ? null : { id: u.id, modo })
    setErro('')
  }

  async function definirInicial(u: Usuario, tela: string) {
    const { error } = await supabase.from('usuarios').update({ tela_inicial: tela || null }).eq('id', u.id)
    if (error) { window.alert('Não foi possível salvar a tela inicial.'); return }
    setLista((l) => l.map((x) => (x.id === u.id ? { ...x, tela_inicial: tela || null } : x)))
  }

  async function bloquear(u: Usuario) {
    if (u.id === eu?.id) return
    const novo = u.status === 'bloqueado' ? 'ativo' : 'bloqueado'
    const { error } = await supabase.from('usuarios').update({ status: novo }).eq('id', u.id)
    if (error) { setErro('Não foi possível alterar o acesso.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: novo === 'bloqueado' ? 'bloqueou_usuario' : 'desbloqueou_usuario', p_detalhes: { usuario_id: u.id } })
    carregar()
  }

  // Reenvia o e-mail para a pessoa criar/trocar a própria senha
  const [aviso, setAviso] = useState('')
  async function reenviar(u: Usuario) {
    if (!window.confirm(`Enviar para ${u.email} um link para ${u.nome_completo.split(' ')[0]} criar uma nova senha?`)) return
    setErro(''); setAviso('')
    const { data, error } = await supabase.functions.invoke('reenviar-acesso', {
      body: { usuario_id: u.id, redirect_to: `${window.location.origin}/definir-senha` },
    })
    const msg = (data as { erro?: string } | null)?.erro
    if (error || msg) { setErro(msg ?? 'Não foi possível enviar o link.'); return }
    const lk = (data as { link?: string | null } | null)?.link
    if (lk) { setLinkAcesso({ nome: u.nome_completo, link: lk }); setAviso('O e-mail está bloqueado agora (limite de envios). Mande o link abaixo para a pessoa.'); return }
    setAviso(`Link enviado para ${u.email}. Ela abre o e-mail, cria a senha e entra com o CPF.`)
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
      if (data.link) setLinkAcesso({ nome: nNome.trim(), link: data.link as string })
      setNOk(data.link ? 'Usuário criado. O e-mail está bloqueado agora (limite de envios), então mande o link abaixo para a pessoa.' : `Convite enviado para ${nEmail.trim().toLowerCase()}. A pessoa cria a própria senha pelo link do e-mail.`)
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
        <Janela fechar={() => setNovoAberto(false)} rotulo="Novo usuário" largura={760}>
        <form className="cartao form" onSubmit={adicionar} noValidate>
          <h3>Novo usuário</h3>
          <p>A pessoa recebe um convite por e-mail e cria a própria senha. O acesso já entra liberado com o modelo do perfil escolhido; depois você ajusta em <strong>Acessos</strong>.</p>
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
                    {f.codigo} · {f.nome}
                  </label>
                ))}
              </div>
            )}
          </div>
          {nErro && <div className="aviso aviso-erro" role="alert">{nErro}</div>}
          {nOk && <div className="aviso aviso-ok" role="status">{nOk}</div>}
          <div><button className="botao" type="submit" disabled={nEnviando}>{nEnviando ? 'Enviando convite…' : 'Adicionar e enviar convite'}</button></div>
        </form>
              </Janela>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      {aviso && <div className="aviso aviso-ok" role="status">{aviso}</div>}
      {linkAcesso && <LinkAcesso {...linkAcesso} fechar={() => setLinkAcesso(null)} />}
      <div className="tabela-box">
        <table>
          <thead>
            <tr><th>Nome</th><th>CPF</th><th>E-mail</th><th>Perfil</th><th>Situação</th><th>Tela inicial</th><th></th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={7} className="vazio">Carregando…</td></tr>}
            {!carregando && lista.length === 0 && <tr><td colSpan={7} className="vazio">Nenhum usuário ainda.</td></tr>}
            {lista.map((u) => (
              <Fragment key={u.id}>
                <tr>
                  <td><strong>{u.nome_completo}</strong></td>
                  <td>{cpfOculto(u.cpf)}</td>
                  <td>{u.email}</td>
                  <td>{u.papel ? NOME_PAPEL[u.papel] : '—'}</td>
                  <td><span className={`etiqueta ${u.status}`}>{u.status}</span></td>
                  <td>
                    <select aria-label={`Tela inicial de ${u.nome_completo}`} value={u.tela_inicial ?? ''} onChange={(e) => definirInicial(u, e.target.value)} style={{ minWidth: 150 }}>
                      <option value="">Início</option>
                      {AREAS.filter((a) => a.pronta).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                    </select>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      {u.status === 'pendente' ? (
                        <button className="botao-sec" type="button" onClick={() => abrir(u, 'aprovar')}>Aprovar</button>
                      ) : (
                        <button className="botao-sec" type="button" onClick={() => abrir(u, 'editar')}>Acessos</button>
                      )}
                      {u.status === 'ativo' && u.id !== eu?.id && (
                        <button className="botao-sec" type="button" onClick={() => reenviar(u)}>Enviar link de senha</button>
                      )}
                      {u.status !== 'pendente' && u.id !== eu?.id && (
                        <button className={`botao-sec${u.status === 'ativo' ? ' botao-perigo' : ''}`} type="button" onClick={() => bloquear(u)}>
                          {u.status === 'ativo' ? 'Bloquear' : 'Desbloquear'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                {aberto?.id === u.id && (
                  <tr>
                    <td colSpan={7} style={{ padding: 0, whiteSpace: 'normal' }}>
                      <div className="painel-aprovar">
                        <AcessosEditor
                          usuario={u}
                          filiais={filiais}
                          modo={aberto.modo}
                          souEu={u.id === eu?.id}
                          onSalvo={() => { setAberto(null); carregar() }}
                          onCancelar={() => setAberto(null)}
                        />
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

// Link de acesso quando o e-mail não pode ser enviado: o master manda pelo WhatsApp (vale uma vez)
function LinkAcesso({ nome, link, fechar }: { nome: string; link: string; fechar: () => void }) {
  const [copiado, setCopiado] = useState(false)
  const texto = `Olá, ${nome.split(' ')[0]}! Este é o seu acesso ao São Luiz Archive. Abra o link, crie a sua senha e depois entre com o seu CPF: ${link}`
  return (
    <div className="aviso aviso-ok" role="status" style={{ display: 'grid', gap: 8 }}>
      <strong>🔗 Link de acesso de {nome}</strong>
      <span className="kpi-nota">Mande só para a própria pessoa: com ele, ela cria a senha. O link vale uma vez e expira em algumas horas.</span>
      <input readOnly value={link} onFocus={(e) => e.target.select()} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 6, border: '1px solid var(--borda-2)', font: 'inherit', fontSize: 13 }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="botao" onClick={async () => { try { await navigator.clipboard.writeText(texto); setCopiado(true) } catch { /* copie pelo campo */ } }}>{copiado ? '✔ Copiado' : '📋 Copiar mensagem'}</button>
        <a className="botao-sec" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">💬 Enviar pelo WhatsApp</a>
        <button type="button" className="botao-sec" onClick={fechar}>Fechar</button>
      </div>
    </div>
  )
}
