import { useEffect, useState } from 'react'
import { supabase, NIVEIS, NOME_PAPEL, type Nivel, type Papel, type Usuario } from '../supabase'
import { AREAS } from '../areas'

export interface Filial { id: number; codigo: string; nome: string; cidade: string }

const PAPEIS = Object.keys(NOME_PAPEL) as Papel[]
type Niveis = Record<string, Nivel>

const vazio = (): Niveis => Object.fromEntries(AREAS.map((a) => [a.id, 'sem_acesso' as Nivel]))

async function modelo(papel: Papel): Promise<Niveis> {
  const { data } = await supabase.rpc('permissoes_padrao', { p_papel: papel })
  return { ...vazio(), ...((data as Niveis) ?? {}) }
}

interface Props {
  usuario: Usuario
  filiais: Filial[]
  modo: 'aprovar' | 'editar'
  souEu: boolean
  onSalvo: () => void
  onCancelar: () => void
}

export default function AcessosEditor({ usuario, filiais, modo, souEu, onSalvo, onCancelar }: Props) {
  const [papel, setPapel] = useState<Papel>(usuario.papel ?? 'lider_hort')
  const [niveis, setNiveis] = useState<Niveis>(vazio())
  const [marcadas, setMarcadas] = useState<number[]>([])
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [pronto, setPronto] = useState(false)

  useEffect(() => {
    let ativo = true
    ;(async () => {
      if (modo === 'aprovar') {
        const m = await modelo(papel)
        if (ativo) setNiveis(m)
      } else {
        const [p, f] = await Promise.all([
          supabase.from('permissoes').select('aplicacao_id, nivel').eq('usuario_id', usuario.id),
          supabase.from('usuario_filiais').select('filial_id').eq('usuario_id', usuario.id),
        ])
        if (!ativo) return
        const atuais = vazio()
        for (const x of (p.data as { aplicacao_id: string; nivel: Nivel }[]) ?? []) atuais[x.aplicacao_id] = x.nivel
        setNiveis(atuais)
        setMarcadas(((f.data as { filial_id: number }[]) ?? []).map((x) => x.filial_id))
      }
      if (ativo) setPronto(true)
    })()
    return () => { ativo = false }
  }, [usuario.id])

  async function trocarPapel(p: Papel) {
    setPapel(p)
    setNiveis(await modelo(p))
    setAviso(`Acessos preenchidos com o modelo de ${NOME_PAPEL[p]}. Ajuste se precisar.`)
  }

  async function salvar() {
    setErro('')
    setSalvando(true)
    const permissoes = Object.fromEntries(Object.entries(niveis).filter(([, n]) => n !== 'sem_acesso'))
    const { error } = modo === 'aprovar'
      ? await supabase.rpc('aprovar_usuario', { p_usuario_id: usuario.id, p_papel: papel, p_filiais: marcadas, p_permissoes: permissoes })
      : await supabase.rpc('definir_acessos', { p_usuario: usuario.id, p_papel: papel, p_permissoes: permissoes, p_filiais: marcadas })
    setSalvando(false)
    if (error) {
      setErro(error.message.includes('próprio') ? 'Você não pode tirar o seu próprio acesso de master.' : 'Não foi possível salvar. Tente de novo.')
      return
    }
    onSalvo()
  }

  const ehMaster = papel === 'master'

  return (
    <div className="acessos">
      <div className="form-linha">
        <div className="campo" style={{ flex: '0 1 240px' }}>
          <label htmlFor={`papel-${usuario.id}`}>Perfil</label>
          <select id={`papel-${usuario.id}`} value={papel} disabled={souEu} onChange={(e) => trocarPapel(e.target.value as Papel)}>
            {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}
          </select>
          {souEu && <small>Você é master e não pode mudar o próprio perfil.</small>}
        </div>
        {!ehMaster && (
          <button className="botao-sec" type="button" onClick={() => trocarPapel(papel)}>Aplicar modelo do perfil</button>
        )}
      </div>

      {aviso && <div className="aviso aviso-ok" role="status">{aviso}</div>}

      {ehMaster ? (
        <p className="acessos-nota">O master tem acesso total a todas as aplicações e filiais.</p>
      ) : !pronto ? (
        <p className="acessos-nota">Carregando…</p>
      ) : (
        <div className="acessos-tabela" role="group" aria-label="Acesso por aplicação">
          {AREAS.map((a) => (
            <div key={a.id} className="acessos-linha">
              <span className={`acessos-app${a.pais ? ' sub' : ''}`}>{a.pais ? '↳ ' : ''}{a.nome}<small>{a.pais ? `dentro de ${a.pais.map((pid) => AREAS.find((p) => p.id === pid)?.nome).join(' e ')}` : a.grupo}</small></span>
              <div className="nivel-opcoes" role="radiogroup" aria-label={`Acesso a ${a.nome}`}>
                {NIVEIS.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    role="radio"
                    aria-checked={niveis[a.id] === n.id}
                    title={n.ajuda}
                    className={`nivel-btn${niveis[a.id] === n.id ? ' ativo' : ''}${n.id === 'sem_acesso' ? ' nenhum' : ''}`}
                    onClick={() => { setNiveis({ ...niveis, [a.id]: n.id }); setAviso('') }}
                  >
                    {n.nome}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {!ehMaster && (
        <div className="campo">
          <label>Filiais</label>
          {filiais.length === 0 ? (
            <small>Nenhuma filial cadastrada ainda. Cadastre na aba Filiais.</small>
          ) : (
            <div className="filiais-lista">
              {filiais.map((f) => (
                <label key={f.id}>
                  <input type="checkbox" checked={marcadas.includes(f.id)}
                    onChange={(e) => setMarcadas(e.target.checked ? [...marcadas, f.id] : marcadas.filter((x) => x !== f.id))} />
                  {f.codigo} · {f.nome}
                </label>
              ))}
            </div>
          )}
          <small>Diretor, gestor, comprador, financeiro, contabilidade e controladoria enxergam todas as filiais.</small>
        </div>
      )}

      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="botao" type="button" disabled={salvando || souEu} onClick={salvar}>
          {salvando ? 'Salvando…' : modo === 'aprovar' ? 'Liberar acesso' : 'Salvar acessos'}
        </button>
        <button className="botao-sec" type="button" onClick={onCancelar} style={{ height: 52 }}>Cancelar</button>
      </div>
    </div>
  )
}
