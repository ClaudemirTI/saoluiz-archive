import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

if (!url || !chave) {
  throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.')
}

export const supabase = createClient(url, chave, {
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
  criado_em: string
}

export const NOME_PAPEL: Record<Papel, string> = {
  master: 'Master',
  gestor: 'Gestor',
  comprador: 'Comprador',
  lider_hort: 'Líder de HORT',
  conferente: 'Conferente',
}
