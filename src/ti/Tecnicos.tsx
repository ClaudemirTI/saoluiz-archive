import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import Janela from '../components/Janela'

export interface Tecnico {
  id: number; tipo: 'interno' | 'terceiro'; nome: string; empresa: string | null; documento: string | null
  telefone: string | null; email: string | null; especialidade: string | null; observacao: string | null; ativo: boolean
}
export const nomeTecnico = (t?: Pick<Tecnico, 'nome' | 'empresa'> | null) => (t ? (t.empresa ? `${t.empresa} · ${t.nome}` : t.nome) : '—')

export function useTecnicos() {
  const [lista, setLista] = useState<Tecnico[]>([])
  async function carregar() {
    const { data } = await supabase.from('ti_tecnicos').select('*').order('tipo').order('nome')
    setLista((data as Tecnico[]) ?? [])
  }
  useEffect(() => { carregar() }, [])
  return { tecnicos: lista, recarregar: carregar }
}

// ---------- Aba "Técnicos e terceiros" (Patrimônio) ----------
type Form = { id?: number; tipo: 'interno' | 'terceiro'; nome: string; empresa: string; documento: string; telefone: string; email: string; especialidade: string; observacao: string; ativo: boolean }
const VAZIO: Form = { tipo: 'terceiro', nome: '', empresa: '', documento: '', telefone: '', email: '', especialidade: '', observacao: '', ativo: true }

export function Tecnicos() {
  const { simulando } = useAuth()
  const { tecnicos, recarregar } = useTecnicos()
  const [f, setF] = useState<Form | null>(null)
  const [erro, setErro] = useState('')

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!f) return
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (f.nome.trim().length < 2) { setErro('Preencha o nome.'); return }
    const dados = {
      tipo: f.tipo, nome: f.nome.trim(), empresa: f.empresa.trim() || null, documento: f.documento.trim() || null, telefone: f.telefone.trim() || null,
      email: f.email.trim() || null, especialidade: f.especialidade.trim() || null, observacao: f.observacao.trim() || null, ativo: f.ativo,
    }
    const { error } = f.id ? await supabase.from('ti_tecnicos').update(dados).eq('id', f.id) : await supabase.from('ti_tecnicos').insert(dados)
    if (error) { setErro('Não foi possível salvar.'); return }
    setF(null); setErro(''); recarregar()
  }
  const campo = (k: keyof Form, rot: string, ph = '') => (
    <div className="campo"><label htmlFor={`tc-${k}`}>{rot}</label><input id={`tc-${k}`} placeholder={ph} value={String(f?.[k] ?? '')} onChange={(e) => f && setF({ ...f, [k]: e.target.value })} /></div>
  )

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <p className="acessos-nota" style={{ margin: 0 }}>Quem atende os chamados: a equipe interna e os terceiros (empresas credenciadas, autônomos).</p>
        {!f && <button type="button" className="botao" onClick={() => { setF({ ...VAZIO }); setErro('') }}>+ Técnico ou terceiro</button>}
      </div>

      {f && (
        <Janela fechar={() => setF(null)} rotulo="Técnico" largura={760}>
        <form className="cartao form" onSubmit={salvar} noValidate>
          <h3>{f.id ? 'Editar' : 'Novo'} técnico</h3>
          <div style={{ display: 'flex', gap: 8 }} role="group" aria-label="Tipo">
            {(['terceiro', 'interno'] as const).map((t) => (
              <button key={t} type="button" className={`nivel-btn${f.tipo === t ? ' ativo' : ''}`} onClick={() => setF({ ...f, tipo: t })}>{t === 'terceiro' ? 'Terceiro (empresa / autônomo)' : 'Interno (equipe)'}</button>
            ))}
          </div>
          <div className="form-linha">{campo('nome', 'Nome do técnico', 'Ex.: João')}{f.tipo === 'terceiro' && campo('empresa', 'Empresa', 'Ex.: A Pesar')}</div>
          <div className="form-linha">{campo('especialidade', 'Especialidade / credenciamento', 'Ex.: credenciada em balanças (INMETRO)')}{f.tipo === 'terceiro' && campo('documento', 'CNPJ / CPF')}</div>
          <div className="form-linha">{campo('telefone', 'Telefone / WhatsApp')}{campo('email', 'E-mail')}</div>
          {campo('observacao', 'Observação')}
          {f.id && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo</label>}
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit">Salvar</button><button type="button" className="botao-sec" style={{ height: 52 }} onClick={() => setF(null)}>Cancelar</button></div>
        </form>
              </Janela>
      )}

      {tecnicos.length === 0 ? <p className="acessos-nota">Nenhum técnico cadastrado ainda.</p> : (
        <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          {tecnicos.map((t) => (
            <button key={t.id} type="button" className={`cartao cartao-link${t.ativo ? '' : ' apagado'}`} style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', opacity: t.ativo ? 1 : 0.6 }}
              onClick={() => setF({ id: t.id, tipo: t.tipo, nome: t.nome, empresa: t.empresa ?? '', documento: t.documento ?? '', telefone: t.telefone ?? '', email: t.email ?? '', especialidade: t.especialidade ?? '', observacao: t.observacao ?? '', ativo: t.ativo })}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <h3>{t.empresa ?? t.nome}</h3>
                <span className="etiqueta ativo">{t.tipo === 'interno' ? 'Interno' : 'Terceiro'}</span>
              </div>
              <p>{t.empresa ? `${t.nome} · ` : ''}{t.especialidade ?? 'sem especialidade'}</p>
              <span className="kpi-nota">{[t.telefone, t.email].filter(Boolean).join(' · ') || '—'}{t.ativo ? '' : ' · inativo'}</span>
            </button>
          ))}
        </section>
      )}
    </>
  )
}

// ---------- No chamado: técnico que atendeu + aprovação do master ----------
export function AtendimentoChamado({ chamado, equipe, onMudou }: {
  chamado: { id: number; status: string; tecnico_id: number | null; aprovacao: string | null; aprovacao_motivo: string | null }
  equipe: boolean; onMudou: () => void
}) {
  const { usuario, simulando } = useAuth()
  const { tecnicos } = useTecnicos()
  const [motivo, setMotivo] = useState('')
  const [reprovando, setReprovando] = useState(false)
  const [erro, setErro] = useState('')
  const master = usuario?.papel === 'master'
  const tec = tecnicos.find((t) => t.id === chamado.tecnico_id)

  async function definir(id: string) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const { error } = await supabase.rpc('definir_tecnico_chamado', { p_id: chamado.id, p_tecnico: id ? Number(id) : null })
    if (error) { setErro('Não foi possível salvar o técnico.'); return }
    setErro(''); onMudou()
  }
  async function decidir(aprovar: boolean) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!aprovar && motivo.trim().length < 3) { setErro('Escreva o motivo da reprovação.'); return }
    const { error } = await supabase.rpc('aprovar_atendimento', { p_id: chamado.id, p_aprovar: aprovar, p_motivo: motivo || null })
    if (error) { setErro('Não foi possível registrar.'); return }
    setErro(''); setMotivo(''); setReprovando(false); onMudou()
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {equipe ? (
        <div className="campo" style={{ maxWidth: 420 }}>
          <label htmlFor={`tec-${chamado.id}`}>Técnico responsável que atendeu</label>
          <select id={`tec-${chamado.id}`} value={chamado.tecnico_id ?? ''} onChange={(e) => definir(e.target.value)}>
            <option value="">{tecnicos.length ? 'Escolha…' : 'Cadastre em Patrimônio → Técnicos'}</option>
            {tecnicos.filter((t) => t.ativo || t.id === chamado.tecnico_id).map((t) => (
              <option key={t.id} value={t.id}>{t.tipo === 'interno' ? '👤 ' : '🏢 '}{nomeTecnico(t)}{t.especialidade ? ` (${t.especialidade})` : ''}</option>
            ))}
          </select>
        </div>
      ) : tec && <span className="kpi-nota">Atendido por: <strong>{nomeTecnico(tec)}</strong></span>}

      {chamado.aprovacao === 'pendente' && (
        <div className="linha-tom tom-espera" style={{ display: 'grid', gap: 8 }}>
          <span>⏳ <strong>Atendimento aguardando aprovação do master</strong>{tec ? ` · ${nomeTecnico(tec)}` : ''}</span>
          {master && (reprovando ? (
            <div className="form-linha" style={{ alignItems: 'flex-end' }}>
              <div className="campo" style={{ flex: 1, minWidth: 200 }}><label htmlFor={`rep-${chamado.id}`}>Motivo da reprovação</label><input id={`rep-${chamado.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: faltou laudo; problema voltou" /></div>
              <button type="button" className="botao botao-perigo" onClick={() => decidir(false)}>Reprovar</button>
              <button type="button" className="botao-sec" onClick={() => setReprovando(false)}>Cancelar</button>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="botao" onClick={() => decidir(true)}>✔ Aprovar atendimento</button>
              <button type="button" className="botao-sec botao-perigo" onClick={() => setReprovando(true)}>✖ Reprovar</button>
            </div>
          ))}
        </div>
      )}
      {chamado.aprovacao === 'aprovado' && <span className="linha-tom tom-ok">✔ Atendimento aprovado</span>}
      {chamado.aprovacao === 'reprovado' && chamado.status !== 'resolvido' && <span className="linha-tom tom-recusa">✖ Reprovado pelo master: {chamado.aprovacao_motivo}</span>}
      {erro && <span className="kpi-nota" style={{ color: 'var(--alerta)' }}>{erro}</span>}
    </div>
  )
}
