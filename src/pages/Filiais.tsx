import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { cnpjValido, limparCnpj, mascaraCnpj } from '../cpf'

interface Filial { id: number; codigo: string; cnpj: string; razao_social: string; cidade: string; ativa: boolean }

export default function Filiais() {
  const [lista, setLista] = useState<Filial[]>([])
  const [carregando, setCarregando] = useState(true)
  const [codigo, setCodigo] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [razao, setRazao] = useState('')
  const [cidade, setCidade] = useState('')
  const [editando, setEditando] = useState<number | null>(null)
  const [razaoEdit, setRazaoEdit] = useState('')
  const [cidadeEdit, setCidadeEdit] = useState('')
  const [erro, setErro] = useState('')

  async function carregar() {
    const { data } = await supabase.from('filiais').select('id, codigo, cnpj, razao_social, cidade, ativa').order('codigo')
    setLista((data as Filial[]) ?? [])
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])

  async function adicionar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const nova = { codigo: codigo.trim(), cnpj: limparCnpj(cnpj), razao_social: razao.trim(), cidade: cidade.trim() }
    if (!nova.codigo || !nova.razao_social || !nova.cidade) { setErro('Preencha código, CNPJ, razão social e cidade.'); return }
    if (!cnpjValido(nova.cnpj)) { setErro('CNPJ inválido. Confira os números.'); return }
    const { error } = await supabase.from('filiais').insert(nova)
    if (error) {
      setErro(error.code === '23505' ? 'Já existe uma filial com esse código ou CNPJ.' : 'Não foi possível cadastrar a filial.')
      return
    }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'criou_filial', p_detalhes: { codigo: nova.codigo, cidade: nova.cidade } })
    setCodigo(''); setCnpj(''); setRazao(''); setCidade('')
    carregar()
  }

  async function salvar(f: Filial) {
    const r = razaoEdit.trim()
    const c = cidadeEdit.trim()
    if (!r || !c) { setErro('Razão social e cidade não podem ficar vazias.'); return }
    if (r === f.razao_social && c === f.cidade) { setEditando(null); return }
    const { error } = await supabase.from('filiais').update({ razao_social: r, cidade: c }).eq('id', f.id)
    if (error) { setErro('Não foi possível salvar.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'alterou_filial', p_filial_id: f.id, p_detalhes: { razao_social: r, cidade: c } })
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

      <form className="cartao form" onSubmit={adicionar} noValidate>
        <h3>Nova filial</h3>
        <div className="form-linha">
          <div className="campo curto">
            <label htmlFor="codigo">Código</label>
            <input id="codigo" placeholder="Ex.: 01" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="cnpj">CNPJ</label>
            <input id="cnpj" placeholder="00.000.000/0000-00" value={cnpj} onChange={(e) => setCnpj(mascaraCnpj(e.target.value))} />
          </div>
        </div>
        <div className="form-linha">
          <div className="campo" style={{ flex: '2 1 260px' }}>
            <label htmlFor="razao">Razão social</label>
            <input id="razao" value={razao} onChange={(e) => setRazao(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="cidade">Cidade</label>
            <input id="cidade" value={cidade} onChange={(e) => setCidade(e.target.value)} />
          </div>
        </div>
        {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
        <div><button className="botao" type="submit">Adicionar filial</button></div>
      </form>

      <div className="tabela-box">
        <table>
          <thead>
            <tr><th>Código</th><th>CNPJ</th><th>Razão social</th><th>Cidade</th><th>Situação</th><th></th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={6} className="vazio">Carregando…</td></tr>}
            {!carregando && lista.length === 0 && <tr><td colSpan={6} className="vazio">Nenhuma filial cadastrada. Adicione a primeira acima.</td></tr>}
            {lista.map((f) => {
              const ed = editando === f.id
              return (
                <tr key={f.id}>
                  <td><strong>{f.codigo}</strong></td>
                  <td>{mascaraCnpj(f.cnpj)}</td>
                  <td>
                    {ed ? <div className="campo"><input aria-label="Razão social" autoFocus value={razaoEdit} onChange={(e) => setRazaoEdit(e.target.value)} style={{ height: 40 }} /></div> : f.razao_social}
                  </td>
                  <td>
                    {ed ? <div className="campo"><input aria-label="Cidade" value={cidadeEdit} onChange={(e) => setCidadeEdit(e.target.value)} style={{ height: 40 }} /></div> : f.cidade}
                  </td>
                  <td><span className={`etiqueta ${f.ativa ? 'ativo' : 'inativa'}`}>{f.ativa ? 'ativa' : 'inativa'}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      {ed ? (
                        <>
                          <button className="botao-sec" type="button" onClick={() => salvar(f)}>Salvar</button>
                          <button className="botao-sec" type="button" onClick={() => setEditando(null)}>Cancelar</button>
                        </>
                      ) : (
                        <button className="botao-sec" type="button" onClick={() => { setEditando(f.id); setRazaoEdit(f.razao_social); setCidadeEdit(f.cidade) }}>Editar</button>
                      )}
                      <button className={`botao-sec${f.ativa ? ' botao-perigo' : ''}`} type="button" onClick={() => alternar(f)}>
                        {f.ativa ? 'Desativar' : 'Reativar'}
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
