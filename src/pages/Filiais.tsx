import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'

interface Filial { id: number; codigo: string; nome: string; ativa: boolean }

export default function Filiais() {
  const [lista, setLista] = useState<Filial[]>([])
  const [carregando, setCarregando] = useState(true)
  const [codigo, setCodigo] = useState('')
  const [nome, setNome] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const [nomeEdit, setNomeEdit] = useState('')
  const [erro, setErro] = useState('')

  async function carregar() {
    const { data } = await supabase.from('filiais').select('id, codigo, nome, ativa').order('codigo')
    setLista((data as Filial[]) ?? [])
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])

  async function adicionar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const c = codigo.trim()
    const n = nome.trim()
    if (!c || !n) { setErro('Preencha o código e o nome da filial.'); return }
    const { error } = await supabase.from('filiais').insert({ codigo: c, nome: n })
    if (error) {
      setErro(error.code === '23505' ? 'Já existe uma filial com esse código.' : 'Não foi possível cadastrar a filial.')
      return
    }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'criou_filial', p_detalhes: { codigo: c, nome: n } })
    setCodigo('')
    setNome('')
    carregar()
  }

  async function salvarNome(f: Filial) {
    const n = nomeEdit.trim()
    if (!n || n === f.nome) { setEditando(null); return }
    const { error } = await supabase.from('filiais').update({ nome: n }).eq('id', f.id)
    if (error) { setErro('Não foi possível salvar.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'alterou_filial', p_filial_id: f.id, p_detalhes: { nome_antigo: f.nome, nome_novo: n } })
    setEditando(null)
    carregar()
  }

  async function alternar(f: Filial) {
    const { error } = await supabase.from('filiais').update({ ativa: !f.ativa }).eq('id', f.id)
    if (error) { setErro('Não foi possível alterar a filial.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'alterou_filial', p_filial_id: f.id, p_detalhes: { ativa: !f.ativa } })
    carregar()
  }

  return (
    <>
      <header className="cabecalho">
        <span>{lista.filter((f) => f.ativa).length} filiais ativas</span>
        <h2>Filiais</h2>
      </header>

      <form className="form-linha" onSubmit={adicionar} noValidate>
        <div className="campo curto">
          <label htmlFor="codigo">Código</label>
          <input id="codigo" placeholder="Ex.: 01" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="nome-filial">Nome</label>
          <input id="nome-filial" placeholder="Ex.: Centro" value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
        <button className="botao" type="submit">Adicionar filial</button>
      </form>

      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}

      <div className="tabela-box">
        <table>
          <thead>
            <tr><th>Código</th><th>Nome</th><th>Situação</th><th></th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={4} className="vazio">Carregando…</td></tr>}
            {!carregando && lista.length === 0 && <tr><td colSpan={4} className="vazio">Nenhuma filial cadastrada. Adicione a primeira acima.</td></tr>}
            {lista.map((f) => (
              <tr key={f.id}>
                <td><strong>{f.codigo}</strong></td>
                <td>
                  {editando === f.id ? (
                    <div className="campo">
                      <input
                        aria-label="Nome da filial"
                        autoFocus
                        value={nomeEdit}
                        onChange={(e) => setNomeEdit(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') salvarNome(f); if (e.key === 'Escape') setEditando(null) }}
                        style={{ height: 40 }}
                      />
                    </div>
                  ) : f.nome}
                </td>
                <td><span className={`etiqueta ${f.ativa ? 'ativo' : 'inativa'}`}>{f.ativa ? 'ativa' : 'inativa'}</span></td>
                <td style={{ textAlign: 'right', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  {editando === f.id ? (
                    <button className="botao-sec" type="button" onClick={() => salvarNome(f)}>Salvar</button>
                  ) : (
                    <button className="botao-sec" type="button" onClick={() => { setEditando(f.id); setNomeEdit(f.nome) }}>Renomear</button>
                  )}
                  <button className={`botao-sec${f.ativa ? ' botao-perigo' : ''}`} type="button" onClick={() => alternar(f)}>
                    {f.ativa ? 'Desativar' : 'Reativar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
