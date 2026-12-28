import { createClient } from '@supabase/supabase-js'
import type { Tema } from './tema'

const url = import.meta.env.VITE_SUPABASE_URL as string
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

// Sem as variáveis, o app mostra um aviso em vez de uma tela preta
export const configurado = Boolean(url && chave)

// Modo "Ver como" (master vendo o portal como outra pessoa): nenhuma tela grava nada.
// Bloqueia aqui, em um lugar só, toda requisição que altera dados; leituras continuam.
export const modoVerComo = { ativo: false }
const RPC_LEITURA = new Set(['backup_dados', 'backup_esquema_sql', 'frota_painel', 'hort_alertas_transferencia', 'hort_estoque_atual', 'hort_painel',
  'hort_saldos', 'listar_equipe_ti', 'minhas_filiais', 'minhas_permissoes', 'nomes_chamado', 'permissoes_padrao', 'equipamentos_da_filial', 'corr_motoristas'])
let ultimoAviso = 0
const fetchProtegido: typeof fetch = (entrada, init) => {
  const metodo = (init?.method ?? (entrada instanceof Request ? entrada.method : 'GET')).toUpperCase()
  if (modoVerComo.ativo && metodo !== 'GET' && metodo !== 'HEAD') {
    const caminho = new URL(entrada instanceof Request ? entrada.url : String(entrada)).pathname
    const rpc = caminho.match(/\/rest\/v1\/rpc\/([a-z_]+)/)?.[1]
    const liberado = caminho.startsWith('/auth/') || caminho.startsWith('/storage/v1/object/sign') || caminho.endsWith('/functions/v1/ficha-publica') || (rpc && RPC_LEITURA.has(rpc))
    if (!liberado) {
      if (rpc === 'registrar_atividade') return Promise.resolve(new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } }))
      if (Date.now() - ultimoAviso > 3000) { ultimoAviso = Date.now(); window.alert('Modo "Ver como": nada é gravado. Volte a ser você para alterar.') }
      return Promise.resolve(new Response(JSON.stringify({ message: 'Modo "Ver como": nada é gravado.', code: 'VER_COMO' }), { status: 403, headers: { 'Content-Type': 'application/json' } }))
    }
  }
  const resp = fetch(entrada, init)
  // avisa a tela de "Desfazer" que algo foi gravado (só escritas bem-sucedidas no banco)
  if (metodo !== 'GET' && metodo !== 'HEAD') {
    resp.then((r) => {
      if (!r.ok) return
      const caminho = new URL(entrada instanceof Request ? entrada.url : String(entrada)).pathname
      if (!caminho.startsWith('/rest/v1/')) return
      const rpc = caminho.match(/\/rest\/v1\/rpc\/([a-z_]+)/)?.[1]
      if (rpc && (RPC_LEITURA.has(rpc) || rpc.startsWith('desfazer') || rpc === 'registrar_atividade' || rpc.startsWith('ti_gastos') || rpc.startsWith('minhas_') || rpc.startsWith('meu_'))) return
      window.dispatchEvent(new Event('archive:gravou'))
    }).catch(() => {})
  }
  return resp
}

export const supabase = createClient(url || 'https://configurar.supabase.co', chave || 'configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
  global: { fetch: fetchProtegido },
})

export type Papel = 'master' | 'diretor' | 'gestor' | 'financeiro' | 'contabilidade' | 'controladoria' | 'gerente_loja' | 'rh' | 'dp' | 'ti' | 'comprador' | 'lider_hort' | 'lancador_nf' | 'conferente' | 'chamados'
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
  chamados: 'Só chamados',
}

export const NIVEIS: { id: Nivel; nome: string; ajuda: string }[] = [
  { id: 'sem_acesso', nome: 'Sem acesso', ajuda: 'Nem vê no menu' },
  { id: 'ver', nome: 'Ver', ajuda: 'Só consulta' },
  { id: 'lancar', nome: 'Lançar', ajuda: 'Registra dados' },
  { id: 'gerenciar', nome: 'Gerenciar', ajuda: 'Decide e aprova' },
]
export const NOME_NIVEL = Object.fromEntries(NIVEIS.map((n) => [n.id, n.nome])) as Record<Nivel, string>
