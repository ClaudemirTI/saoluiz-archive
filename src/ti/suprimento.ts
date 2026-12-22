/** Suprimento = o que o equipamento consome (toner, cartucho, tinta, papel, bobina, ribbon, etiqueta, cilindro).
 *  Não é manutenção: na ficha do equipamento fica em "Gasto com suprimentos". */
export function ehSuprimento(p: { nome?: string | null; categoria?: string | null } | null | undefined): boolean {
  const t = `${p?.categoria ?? ''} ${p?.nome ?? ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  return /toner|cartucho|tinta|suprimento|bobina|ribbon|papel|etiqueta|cilindro|fotocondutor/.test(t)
}

export type TipoGasto = 'servico' | 'peca' | 'suprimento'
export const NOME_TIPO_GASTO: Record<TipoGasto, string> = { servico: 'Serviço (conserto, mão de obra)', peca: 'Peça (manutenção)', suprimento: 'Suprimento (toner, cartucho…)' }
