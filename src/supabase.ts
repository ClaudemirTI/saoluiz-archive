import { createClient } from '@supabase/supabase-js'
import type { Tema } from './tema'

const url = import.meta.env.VITE_SUPABASE_URL as string
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

// Sem as variáveis, o app mostra um aviso em vez de uma tela preta
export const configurado = Boolean(url && chave)

export const supabase = createClient(url || 'https://configurar.supabase.co', chave || 'configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
})

export type Papel = 'master' | 'gestor' | 'comprador' | 'lider_hort' | 'conferente'
export type Status = 'pendente' | 'ativo' | 'bloqueado'

export interface Usuario {
  id: string
  nome_completo: string
  cpf: string
  data_nascimento: string
  email: string
  papel: Papel | null
  status: Status
  tema: Tema
  criado_em: string
}

export const NOME_PAPEL: Record<Papel, string> = {
  master: 'Master',
  gestor: 'Gestor',
  comprador: 'Comprador',
  lider_hort: 'Líder de HORT',
  conferente: 'Conferente',
}
