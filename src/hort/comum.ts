// Tipos e funções comuns do Estoque HORT
// ---------- Tipos ----------
export interface Filial { id: number; codigo: string; nome: string; cidade: string }
export interface Saldo { filial_id: number; kg: number; valor: number; ultimo_fechamento: string | null }
export interface Produto { id: number; codigo_interno: string | null; codigos_extra: string[]; nome: string; tipo: string | null; unidade: string; peso_medio_kg: number | null; custo_medio: number; preco_venda: number | null; preco_venda_em: string | null; foto_url: string | null; ativo: boolean }
export interface Estoque { produto_id: number; quantidade: number; kg: number; valor: number; data_contagem: string }
export interface LinhaPainel { produto_id: number; perda_qtd: number; perda_kg: number; perda_valor: number; venda_qtd: number; venda_kg: number; venda_valor: number }
export interface Perda { id: number; data: string; produto_id: number; quantidade: number; motivo: string; observacao: string | null; custo_unit: number | null; lancado_por: string; lancado_em: string }

export const UNIDADE: Record<string, string> = { kg: 'kg', un: 'un', pe: 'pé', cx: 'cx' }
export const NOME_UNIDADE: Record<string, string> = { kg: 'Quilo (kg)', un: 'Unidade', pe: 'Pé', cx: 'Caixa' }
export const MOTIVO: Record<string, string> = { estragado: 'Estragado', amassado: 'Amassado', maduro_demais: 'Maduro demais', murcho: 'Murcho', vencido: 'Vencido', furto: 'Furto', outro: 'Outro' }

export const kg = (n: number) => `${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`
export const brl = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const qtd = (n: number, u: string) => `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${UNIDADE[u] ?? u}`
export const dataBR = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR') : '—')
export const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
export const diasAtras = (n: number) => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
export const nomeProduto = (p?: Produto) => (p ? (p.tipo ? `${p.nome} ${p.tipo}` : p.nome) : '—')
// busca por nome, código interno ou outro código (PLU/EAN)
export const casa = (p: Produto, termo: string) => {
  const t = termo.trim().toLowerCase()
  if (!t) return true
  return nomeProduto(p).toLowerCase().includes(t) || p.codigo_interno === t || (p.codigos_extra ?? []).includes(t)
}
export const numero = (s: string) => { const v = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) ? v : NaN }


// Reduz a foto no próprio aparelho (até 480 px, WebP) antes de enviar
export async function reduzirFoto(arquivo: File, maximo = 480): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo)
  const escala = Math.min(1, maximo / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * escala)
  canvas.height = Math.round(bmp.height * escala)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('foto'))), 'image/webp', 0.82))
}

