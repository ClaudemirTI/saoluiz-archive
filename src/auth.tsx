import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, type Nivel, type Usuario, modoVerComo } from './supabase'
import { aplicarTema, type Tema } from './tema'

interface Ctx {
  sessao: Session | null
  usuario: Usuario | null
  carregando: boolean
  sair: () => Promise<void>
  trocarTema: (t: Tema) => Promise<void>
  nivel: (aplicacao: string) => Nivel
  // "Ver como": o master enxerga o portal com o perfil, os acessos e as filiais de outra pessoa. Nada é gravado nesse modo.
  real: Usuario | null
  simulando: boolean
  verComo: (id: string | null) => Promise<void>
  minhasFiliais: () => Promise<number[]>
}

const AuthCtx = createContext<Ctx>({
  sessao: null, usuario: null, carregando: true, sair: async () => {}, trocarTema: async () => {}, nivel: () => 'sem_acesso',
  real: null, simulando: false, verComo: async () => {}, minhasFiliais: async () => [],
})

const TODAS_FILIAIS = ['master', 'diretor', 'gestor', 'comprador', 'financeiro', 'contabilidade', 'controladoria']
interface Simulacao { usuario: Usuario; permissoes: Record<string, Nivel>; filiais: number[] }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null)
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [permissoes, setPermissoes] = useState<Record<string, Nivel>>({})
  const [sim, setSim] = useState<Simulacao | null>(null)
  modoVerComo.ativo = !!sim

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSessao(data.session)
      if (!data.session) setCarregando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSessao(s)
      if (!s) {
        setUsuario(null)
        setCarregando(false)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!sessao) return
    let ativo = true
    setCarregando(true)
    supabase
      .from('usuarios')
      .select('id, nome_completo, cpf, data_nascimento, email, papel, status, tema, tela_inicial, criado_em')
      .eq('id', sessao.user.id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!ativo) return
        // Conta sem cadastro, pendente ou bloqueada não entra no portal
        if (!data || data.status !== 'ativo') {
          supabase.auth.signOut()
          setUsuario(null)
        } else {
          setUsuario(data as Usuario)
          aplicarTema((data as Usuario).tema)
          const { data: p } = await supabase.rpc('minhas_permissoes')
          if (!ativo) return
          setPermissoes(Object.fromEntries(((p as { aplicacao_id: string; nivel: Nivel }[]) ?? []).map((x) => [x.aplicacao_id, x.nivel])))
        }
        setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [sessao?.user.id])

  const sair = async () => {
    setSim(null)
    await supabase.auth.signOut()
  }

  async function verComo(id: string | null) {
    if (!id || usuario?.papel !== 'master') { setSim(null); return }
    const [u, p, f] = await Promise.all([
      supabase.from('usuarios').select('id, nome_completo, cpf, data_nascimento, email, papel, status, tema, tela_inicial, criado_em').eq('id', id).maybeSingle(),
      supabase.from('permissoes').select('aplicacao_id, nivel').eq('usuario_id', id),
      supabase.from('usuario_filiais').select('filial_id').eq('usuario_id', id),
    ])
    if (!u.data) return
    setSim({
      usuario: u.data as Usuario,
      permissoes: Object.fromEntries(((p.data as { aplicacao_id: string; nivel: Nivel }[]) ?? []).map((x) => [x.aplicacao_id, x.nivel])),
      filiais: ((f.data as { filial_id: number }[]) ?? []).map((x) => Number(x.filial_id)),
    })
  }

  async function minhasFiliais(): Promise<number[]> {
    if (sim && !TODAS_FILIAIS.includes(sim.usuario.papel ?? '')) return sim.filiais
    const { data } = await supabase.rpc('minhas_filiais')
    return ((data as number[] | null) ?? []).map(Number)
  }

  const trocarTema = async (t: Tema) => {
    aplicarTema(t)
    if (!usuario) return
    setUsuario({ ...usuario, tema: t })
    await supabase.rpc('definir_meu_tema', { p_tema: t })
  }

  // "Chamados" usa o mesmo acesso da TI
  const nivel = (aplicacao: string): Nivel => (sim ? sim.permissoes : permissoes)[aplicacao === 'chamados' ? 'ti' : aplicacao] ?? 'sem_acesso'

  return (
    <AuthCtx.Provider value={{
      sessao, usuario: sim?.usuario ?? usuario, carregando, sair, trocarTema, nivel,
      real: usuario, simulando: !!sim, verComo, minhasFiliais,
    }}>{children}</AuthCtx.Provider>
  )
}

export const useAuth = () => useContext(AuthCtx)
