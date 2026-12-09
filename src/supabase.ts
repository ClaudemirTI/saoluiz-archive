import { createClient } from '@supabase/supabase-js'
import type { Tema } from './tema'

const url = import.meta.env.VITE_SUPABASE_URL as string
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

// Sem as variáveis, o app mostra um aviso em vez de uma tela preta
export const configurado = Boolean(url && chave)

export const supabase = createClient(url || 'https://configurar.supabase.co', chave || 'configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
})

export type Papel = 'master' | 'diretor' | 'gestor' | 'financeiro' | 'contabilidade' | 'controladoria' | 'gerente_loja' | 'rh' | 'dp' | 'ti' | 'comprador' | 'lider_hort' | 'lancador_nf' | 'conferente'
export type Nivel = 'sem_acesso' | 'ver' | 'lancar' | 'gerenciar'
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
  tela_inicial?: string | null
  criado_em: string
}

export const NOME_PAPEL: Record<Papel, string> = {
  master: 'Master',
  diretor: 'Diretor',
  gestor: 'Gestor',
  financeiro: 'Financeiro',
  contabilidade: 'Contabilidade',
  controladoria: 'Controladoria',
  gerente_loja: 'Gerente de loja',
  rh: 'Recursos Humanos',
  dp: 'Departamento Pessoal',
  ti: 'TI',
  comprador: 'Comprador',
  lider_hort: 'Líder de HORT',
  lancador_nf: 'Lançador de NF',
  conferente: 'Conferente',
}

export const NIVEIS: { id: Nivel; nome: string; ajuda: string }[] = [
  { id: 'sem_acesso', nome: 'Sem acesso', ajuda: 'Nem vê no menu' },
  { id: 'ver', nome: 'Ver', ajuda: 'Só consulta' },
  { id: 'lancar', nome: 'Lançar', ajuda: 'Registra dados' },
  { id: 'gerenciar', nome: 'Gerenciar', ajuda: 'Decide e aprova' },
]
export const NOME_NIVEL = Object.fromEntries(NIVEIS.map((n) => [n.id, n.nome])) as Record<Nivel, string>
