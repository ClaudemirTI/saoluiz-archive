import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, type Usuario } from './supabase'
import { aplicarTema, type Tema } from './tema'

interface Ctx {
  sessao: Session | null
  usuario: Usuario | null
  carregando: boolean
  sair: () => Promise<void>
  trocarTema: (t: Tema) => Promise<void>
}

const AuthCtx = createContext<Ctx>({ sessao: null, usuario: null, carregando: true, sair: async () => {}, trocarTema: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null)
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [carregando, setCarregando] = useState(true)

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
      .select('id, nome_completo, cpf, data_nascimento, email, papel, status, tema, criado_em')
      .eq('id', sessao.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!ativo) return
        // Conta sem cadastro, pendente ou bloqueada não entra no portal
        if (!data || data.status !== 'ativo') {
          supabase.auth.signOut()
          setUsuario(null)
        } else {
          setUsuario(data as Usuario)
          aplicarTema((data as Usuario).tema)
        }
        setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [sessao?.user.id])

  const sair = async () => {
    await supabase.auth.signOut()
  }

  const trocarTema = async (t: Tema) => {
    aplicarTema(t)
    if (!usuario) return
    setUsuario({ ...usuario, tema: t })
    await supabase.rpc('definir_meu_tema', { p_tema: t })
  }

  return <AuthCtx.Provider value={{ sessao, usuario, carregando, sair, trocarTema }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
