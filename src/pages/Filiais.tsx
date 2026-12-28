import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { cnpjValido, limparCnpj, mascaraCnpj } from '../cpf'
import Janela from '../components/Janela'

interface Filial { id: number; codigo: string; nome: string; cnpj: string | null; razao_social: string | null; cidade: string; ativa: boolean; participa_hort: boolean; logo: string }
type Form = { id?: number; codigo: string; nome: string; cnpj: string; razao_social: string; cidade: string; participa_hort: boolean; logo: string }
const VAZIO: Form = { codigo: '', nome: '', cnpj: '', razao_social: '', cidade: '', participa_hort: true, logo: 'bomdia' }

export default function Filiais() {
  const [lista, setLista] = useState<Filial[]>([])
  const [carregando, setCarregando] = useState(true)
  const [form, setForm] = useState<Form | null>(null)
  const [erro, setErro] = useState('')

  async function carregar() {
    const { data } = await supabase.from('filiais').select('id, codigo, nome, cnpj, razao_social, cidade, ativa, participa_hort, logo').order('codigo')
    setLista((data as Filial[]) ?? [])
    setCarregando(false)
  }

  useEffect(() => { carregar() }, [])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setErro('')
    const cnpj = limparCnpj(form.cnpj)
    const dados = {
      codigo: form.codigo.trim(),
      nome: form.nome.trim(),
      cidade: form.cidade.trim(),
      cnpj: cnpj || null,
      razao_social: form.razao_social.trim() || null,
      participa_hort: form.participa_hort,
      logo: form.logo,
    }
    if (!dados.codigo || dados.nome.length < 2 || dados.cidade.length < 2) { setErro('Preencha código, nome e cidade.'); return }
    if (cnpj && !cnpjValido(cnpj)) { setErro('CNPJ inválido. Confira os números (ou deixe em branco).'); return }
    if (dados.razao_social && dados.razao_social.length < 3) { setErro('Razão social muito curta.'); return }
    const { error } = form.id
      ? await supabase.from('filiais').update(dados).eq('id', form.id)
      : await supabase.from('filiais').insert(dados)
    if (error) {
      setErro(error.code === '23505' ? 'Já existe uma filial com esse código ou CNPJ.' : 'Não foi possível salvar a filial.')
      return
    }
    await supabase.rpc('registrar_atividade', {
      p_aplicacao: 'portal', p_acao: form.id ? 'alterou_filial' : 'criou_filial',
      p_filial_id: form.id ?? null, p_detalhes: { codigo: dados.codigo, nome: dados.nome },
    })
    setForm(null)
    carregar()
  }

  async function alternar(f: Filial) {
    const { error } = await supabase.from('filiais').update({ ativa: !f.ativa }).eq('id', f.id)
    if (error) { setErro('Não foi possível alterar a filial.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'portal', p_acao: 'alterou_filial', p_filial_id: f.id, p_detalhes: { ativa: !f.ativa } })
    carregar()
  }

  const semCnpj = lista.filter((f) => !f.cnpj).length

  return (
    <>
      <header className="cabecalho">
        <span>{lista.filter((f) => f.ativa).length} filiais ativas{semCnpj > 0 ? ` · ${semCnpj} sem CNPJ` : ''}</span>
        <h2>Filiais</h2>
      </header>

      {!form && <div><button className="botao" type="button" onClick={() => { setForm({ ...VAZIO }); setErro('') }}>+ Nova filial</button></div>}

      {form && (
        <Janela fechar={() => setForm(null)} rotulo="Filial" largura={900}>
        <form className="cartao form" onSubmit={salvar} noValidate>
          <h3>{form.id ? 'Editar filial' : 'Nova filial'}</h3>
          <div className="form-linha">
            <div className="campo curto">
              <label htmlFor="f-codigo">Código</label>
              <input id="f-codigo" placeholder="Ex.: 18" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} />
            </div>
            <div className="campo">
              <label htmlFor="f-nome">Nome</label>
              <input id="f-nome" placeholder="Ex.: Engenheiro Beltrão" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            <div className="campo">
              <label htmlFor="f-cidade">Cidade</label>
              <input id="f-cidade" value={form.cidade} onChange={(e) => setForm({ ...form, cidade: e.target.value })} />
            </div>
          </div>
          <div className="form-linha">
            <div className="campo">
              <label htmlFor="f-cnpj">CNPJ (opcional)</label>
              <input id="f-cnpj" placeholder="00.000.000/0000-00" value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: mascaraCnpj(e.target.value) })} />
            </div>
            <div className="campo" style={{ flex: '2 1 260px' }}>
              <label htmlFor="f-razao">Razão social (opcional)</label>
              <input id="f-razao" value={form.razao_social} onChange={(e) => setForm({ ...form, razao_social: e.target.value })} />
            </div>
            <div className="campo"><label htmlFor="fl-logo">Logo no mapa</label>
              <select id="fl-logo" value={form.logo} onChange={(e) => setForm({ ...form, logo: e.target.value })}>
                <option value="bomdia">Bom Dia Supermercados</option><option value="atacadista">São Luiz Atacadista</option>
                <option value="utilidades">São Luiz Utilidades</option><option value="cd">📦 CD (sem logo)</option><option value="nenhuma">Sem logo</option>
              </select></div>
            <label className="checkbox"><input type="checkbox" checked={form.participa_hort} onChange={(e) => setForm({ ...form, participa_hort: e.target.checked })} /> Participa do HORT</label>
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="botao" type="submit">Salvar</button>
            <button className="botao-sec" type="button" style={{ height: 52 }} onClick={() => setForm(null)}>Cancelar</button>
          </div>
        </form>
              </Janela>
      )}
      {!form && erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}

      <div className="tabela-box">
        <table>
          <thead>
            <tr><th>Código</th><th>Nome</th><th>Cidade</th><th>CNPJ</th><th>Razão social</th><th>HORT</th><th>Situação</th><th></th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={8} className="vazio">Carregando…</td></tr>}
            {!carregando && lista.length === 0 && <tr><td colSpan={8} className="vazio">Nenhuma filial cadastrada.</td></tr>}
            {lista.map((f) => (
              <tr key={f.id} style={{ opacity: f.ativa ? 1 : 0.55 }}>
                <td><strong>{f.codigo}</strong></td>
                <td><strong>{f.nome}</strong></td>
                <td>{f.cidade}</td>
                <td>{f.cnpj ? mascaraCnpj(f.cnpj) : <span className="etiqueta pendente">completar</span>}</td>
                <td>{f.razao_social ?? '—'}</td>
                <td>{f.participa_hort ? 'Sim' : 'Não'}</td>
                <td><span className={`etiqueta ${f.ativa ? 'ativo' : 'inativa'}`}>{f.ativa ? 'ativa' : 'inativa'}</span></td>
                <td>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button className="botao-sec" type="button" onClick={() => {
                      setForm({ id: f.id, codigo: f.codigo, nome: f.nome, cidade: f.cidade, cnpj: f.cnpj ? mascaraCnpj(f.cnpj) : '', razao_social: f.razao_social ?? '', participa_hort: f.participa_hort, logo: f.logo ?? 'bomdia' })
                      setErro('')
                    }}>Editar</button>
                    <button className={`botao-sec${f.ativa ? ' botao-perigo' : ''}`} type="button" onClick={() => alternar(f)}>
                      {f.ativa ? 'Desativar' : 'Reativar'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
