import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import Janela from './Janela'

// Avisos ao entrar e saída por inatividade.
// - Ao fazer login: master vê todos os chamados em aberto; gerente de loja, os da(s) loja(s) dele;
//   equipe de TI, os que estão com ele (e os ainda sem responsável).
// - Sem mexer no portal por INATIVO_MIN minutos, a sessão é encerrada (vale também se o navegador ficou fechado),
//   assim quem deixa a senha salva precisa entrar de novo e vê os avisos.

export const INATIVO_MIN = 60
const CHAVE_AVISO = 'archive:avisos_login'
const CHAVE_ATIVIDADE = 'archive:ultima_atividade'
export const CHAVE_SAIU = 'archive:saiu_inatividade'
const ABERTOS = ['aberto', 'em_andamento', 'aguardando']
const STATUS: Record<string, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', aguardando: 'Aguardando' }
const PRIO: Record<string, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }

const ler = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const gravar = (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* sem armazenamento */ } }

/** Chamar logo depois do login dar certo. */
export function marcarLoginFeito() {
  gravar(CHAVE_AVISO, '1')
  gravar(CHAVE_ATIVIDADE, String(Date.now()))
  gravar(CHAVE_SAIU, null)
}

interface Ch { id: number; titulo: string; prioridade: string; status: string; filial_id: number | null; responsavel_id: string | null; atualizado_em: string; aprovacao: string | null }

export function AvisosLogin() {
  const { usuario, nivel, simulando, minhasFiliais } = useAuth()
  const nav = useNavigate()
  const [lista, setLista] = useState<{ titulo: string; itens: Ch[] }[] | null>(null)
  const [lojas, setLojas] = useState<Record<number, string>>({})

  useEffect(() => {
    if (!usuario || simulando || ler(CHAVE_AVISO) !== '1') return
    gravar(CHAVE_AVISO, null)
    const master = usuario.papel === 'master'
    const ti = !master && nivel('ti') === 'gerenciar'
    const gerente = usuario.papel === 'gerente_loja'
    if (!master && !ti && !gerente) return
    ;(async () => {
      const [{ data }, f] = await Promise.all([
        supabase.from('chamados').select('id, titulo, prioridade, status, filial_id, responsavel_id, atualizado_em, aprovacao').in('status', ABERTOS).order('atualizado_em'),
        supabase.from('filiais').select('id, codigo, nome'),
      ])
      setLojas(Object.fromEntries(((f.data as { id: number; codigo: string; nome: string }[]) ?? []).map((x) => [x.id, `${x.codigo} · ${x.nome}`])))
      let todos = (data as Ch[]) ?? []
      const grupos: { titulo: string; itens: Ch[] }[] = []
      if (master) grupos.push({ titulo: 'Todos os chamados em aberto', itens: todos })
      else if (ti) {
        grupos.push({ titulo: 'Com você', itens: todos.filter((c) => c.responsavel_id === usuario.id) })
        grupos.push({ titulo: 'Sem responsável', itens: todos.filter((c) => !c.responsavel_id) })
      } else {
        const minhas = await minhasFiliais()
        todos = todos.filter((c) => c.filial_id != null && minhas.includes(c.filial_id))
        grupos.push({ titulo: minhas.length > 1 ? 'Chamados das suas lojas' : 'Chamados da sua loja', itens: todos })
      }
      const comItens = grupos.filter((g) => g.itens.length > 0)
      if (comItens.length) setLista(comItens)
    })()
  }, [usuario?.id, simulando]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!lista) return null
  const total = lista.reduce((t, g) => t + g.itens.length, 0)
  const dias = (s: string) => { const d = Math.floor((Date.now() - new Date(s).getTime()) / 86400000); return d <= 0 ? 'hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias` }
  const abrir = (id?: number) => { setLista(null); nav(id ? `/area/chamados?chamado=${id}` : '/area/chamados') }
  return (
    <Janela fechar={() => setLista(null)} rotulo="Avisos" largura={760}>
      <section className="cartao" style={{ gap: 12 }}>
        <h3 style={{ margin: 0 }}>👋 Olá, {usuario?.nome_completo.split(' ')[0]}! Você tem {total} chamado{total > 1 ? 's' : ''} para acompanhar</h3>
        {lista.map((g) => (
          <div key={g.titulo} style={{ display: 'grid', gap: 6 }}>
            <strong className="kpi-rotulo">{g.titulo} · {g.itens.length}</strong>
            <ul className="avisos-lista">
              {g.itens.slice(0, 30).map((c) => {
                const parado = Date.now() - new Date(c.atualizado_em).getTime() > 48 * 3600000
                const tom = c.prioridade === 'urgente' || c.prioridade === 'alta' || parado ? 'tom-recusa' : c.status === 'aguardando' ? 'tom-espera' : 'tom-ok'
                return (
                  <li key={c.id}>
                    <button type="button" className={`linha-tom ${tom}`} onClick={() => abrir(c.id)} style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'var(--texto)', cursor: 'pointer', flexWrap: 'nowrap' }}>
                      <strong style={{ minWidth: 42 }}>#{c.id}</strong>
                      <span style={{ display: 'grid', gap: 2, minWidth: 0, flex: 1 }}>
                        <span><strong>{c.titulo}</strong></span>
                        <span className="kpi-nota">{c.filial_id ? lojas[c.filial_id] ?? '' : 'sem loja'} · {STATUS[c.status] ?? c.status} · prioridade {PRIO[c.prioridade] ?? c.prioridade}</span>
                      </span>
                      <span className="tom-texto" style={{ whiteSpace: 'nowrap' }}>{parado ? '⏰ ' : ''}{dias(c.atualizado_em)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {g.itens.length > 30 && <span className="kpi-nota">E mais {g.itens.length - 30}…</span>}
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="botao" onClick={() => abrir()}>Ver todos os chamados</button>
          <button type="button" className="botao-sec" style={{ height: 52 }} onClick={() => setLista(null)}>Fechar</button>
        </div>
      </section>
    </Janela>
  )
}

/** Encerra a sessão depois de INATIVO_MIN minutos sem uso (com aviso 1 minuto antes). */
export function SaidaPorInatividade() {
  const { usuario, sair, simulando } = useAuth()
  const [restam, setRestam] = useState<number | null>(null)
  const ultimoGravado = useRef(0)

  useEffect(() => {
    if (!usuario) return
    const limite = INATIVO_MIN * 60000
    const ultima = () => Number(ler(CHAVE_ATIVIDADE) ?? 0)
    const encerrar = () => { gravar(CHAVE_SAIU, '1'); gravar(CHAVE_ATIVIDADE, null); setRestam(null); sair() }
    // navegador ficou fechado (ou a aba parada) mais que o limite com a senha salva
    const u0 = ultima()
    if (u0 && Date.now() - u0 > limite && !simulando) { encerrar(); return }
    if (!u0) gravar(CHAVE_ATIVIDADE, String(Date.now()))
    const mexeu = () => {
      const agora = Date.now()
      if (agora - ultimoGravado.current < 15000) return
      ultimoGravado.current = agora
      gravar(CHAVE_ATIVIDADE, String(agora)); setRestam(null)
    }
    const eventos = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'wheel'] as const
    eventos.forEach((ev) => window.addEventListener(ev, mexeu, { passive: true }))
    const t = window.setInterval(() => {
      const parado = Date.now() - ultima()
      if (parado >= limite) encerrar()
      else if (parado >= limite - 60000) setRestam(Math.ceil((limite - parado) / 1000))
      else setRestam(null)
    }, 5000)
    return () => { eventos.forEach((ev) => window.removeEventListener(ev, mexeu)); window.clearInterval(t) }
  }, [usuario?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (restam == null) return null
  return (
    <div className="desf-aviso" role="alert" style={{ borderColor: 'var(--alerta)' }}>
      <span>⏳ <strong>Você vai sair por inatividade</strong> em {restam}s.</span>
      <button type="button" className="botao" onClick={() => { ultimoGravado.current = 0; gravar(CHAVE_ATIVIDADE, String(Date.now())); setRestam(null) }}>Continuar conectado</button>
    </div>
  )
}
