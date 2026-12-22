import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { brl } from '../hort/comum'
import { enviarFotoTI } from './Fotos'
import { ehSuprimento, NOME_TIPO_GASTO, type TipoGasto } from './suprimento'

// Finalizar chamado: o que foi feito, valor do conserto e NF (foto ou PDF). O valor vira despesa do equipamento.
const numeroBR = (s: string) => { const v = Number(String(s).replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(v) ? v : NaN }

export function FinalizarChamado({ chamado, equipe, onMudou }: {
  chamado: { id: number; status: string; tecnico_id: number | null; solucao?: string | null; custo?: number | null; custo_tipo?: string | null; nf_numero?: string | null; nf_fornecedor?: string | null; nf_path?: string | null }
  equipe: boolean; onMudou: () => void
}) {
  const { simulando } = useAuth()
  const [aberto, setAberto] = useState(false)
  const [solucao, setSolucao] = useState('')
  const [valor, setValor] = useState('')
  const [tipo, setTipo] = useState<TipoGasto>('servico')
  const [fornecedor, setFornecedor] = useState('')
  const [nota, setNota] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [linkNF, setLinkNF] = useState('')
  const encerrado = ['resolvido', 'cancelado'].includes(chamado.status)

  // empresa do técnico já vem preenchida
  useEffect(() => {
    if (!aberto || fornecedor || !chamado.tecnico_id) return
    supabase.from('ti_tecnicos').select('nome, empresa').eq('id', chamado.tecnico_id).maybeSingle()
      .then(({ data }) => { const t = data as { nome: string; empresa: string | null } | null; if (t) setFornecedor(t.empresa || t.nome) })
  }, [aberto])
  // se o chamado usou toner/cartucho do Estoque TI, o gasto já vem marcado como suprimento
  useEffect(() => {
    if (!aberto) return
    supabase.from('ti_produto_movs').select('ti_produtos(nome, categoria)').eq('chamado_id', chamado.id).eq('tipo', 'saida')
      .then(({ data }) => {
        const itens = ((data ?? []) as unknown as { ti_produtos: { nome: string; categoria: string | null } | null }[]).map((x) => x.ti_produtos)
        if (itens.length && itens.every((p) => ehSuprimento(p))) setTipo('suprimento')
      })
  }, [aberto])
  useEffect(() => {
    setLinkNF('')
    if (chamado.nf_path) supabase.storage.from('ti-fotos').createSignedUrl(chamado.nf_path, 3600).then(({ data }) => setLinkNF(data?.signedUrl ?? ''))
  }, [chamado.nf_path])

  async function finalizar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (solucao.trim().length < 3) { setErro('Conte o que foi feito para resolver.'); return }
    const v = valor.trim() ? numeroBR(valor) : null
    if (v != null && (Number.isNaN(v) || v < 0)) { setErro('Valor inválido. Ex.: 450,00'); return }
    if (arquivo && arquivo.size > 5 * 1024 * 1024) { setErro('Arquivo da NF muito grande (máx. 5 MB).'); return }
    setSalvando(true); setErro('')
    try {
      let anexo: string | null = null
      if (arquivo) {
        if (arquivo.type === 'application/pdf') {
          anexo = `chamados/${chamado.id}/nf-${crypto.randomUUID()}.pdf`
          const { error } = await supabase.storage.from('ti-fotos').upload(anexo, arquivo, { contentType: 'application/pdf' })
          if (error) throw error
        } else anexo = await enviarFotoTI(arquivo, `chamados/${chamado.id}`)
      }
      const { error } = await supabase.rpc('finalizar_chamado', { p_id: chamado.id, p_solucao: solucao, p_valor: v, p_fornecedor: fornecedor || null, p_nota: nota || null, p_anexo: anexo, p_tipo: tipo })
      if (error) throw error
      setAberto(false); onMudou()
    } catch { setErro('Não foi possível finalizar. Confira os dados e tente de novo.') }
    setSalvando(false)
  }

  // já finalizado: mostra o resumo
  if (chamado.solucao && encerrado) return (
    <div className="linha-tom tom-ok" style={{ display: 'grid', gap: 4 }}>
      <strong>✅ Solução</strong>
      <span style={{ whiteSpace: 'pre-wrap' }}>{chamado.solucao}</span>
      {(chamado.custo != null || chamado.nf_numero || chamado.nf_fornecedor) && (
        <span className="kpi-nota">
          {chamado.custo != null ? <>{chamado.custo_tipo === 'suprimento' ? 'Valor do suprimento' : chamado.custo_tipo === 'peca' ? 'Valor da peça' : 'Valor do conserto'}: <strong>{brl(Number(chamado.custo))}</strong></> : 'Sem custo'}
          {chamado.nf_numero ? ` · NF ${chamado.nf_numero}` : ''}{chamado.nf_fornecedor ? ` · ${chamado.nf_fornecedor}` : ''}
        </span>
      )}
      {linkNF && <a href={linkNF} target="_blank" rel="noreferrer" className="botao-sec" style={{ justifySelf: 'start' }}>📎 Ver NF anexada</a>}
    </div>
  )
  if (!equipe || encerrado) return null
  if (!aberto) return <button type="button" className="botao" style={{ justifySelf: 'start' }} onClick={() => { if (!solucao && chamado.solucao) setSolucao(chamado.solucao); setAberto(true) }}>✅ Finalizar chamado</button>

  return (
    <form className="cartao form" onSubmit={finalizar} noValidate style={{ border: '2px solid var(--acento)' }}>
      <h3>✅ Finalizar chamado #{chamado.id}</h3>
      <div className="campo"><label htmlFor={`fin-sol-${chamado.id}`}>O que foi feito?</label>
        <textarea id={`fin-sol-${chamado.id}`} rows={3} value={solucao} onChange={(e) => setSolucao(e.target.value)} placeholder="Ex.: trocada a placa da fonte e feita a limpeza do carrinho de impressão" /></div>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor={`fin-val-${chamado.id}`}>Valor (R$)</label>
          <input id={`fin-val-${chamado.id}`} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00 (deixe vazio se não teve custo)" /></div>
        <div className="campo curto"><label htmlFor={`fin-tipo-${chamado.id}`}>Tipo do gasto</label>
          <select id={`fin-tipo-${chamado.id}`} value={tipo} onChange={(e) => setTipo(e.target.value as TipoGasto)}>
            {(Object.keys(NOME_TIPO_GASTO) as TipoGasto[]).map((k) => <option key={k} value={k}>{NOME_TIPO_GASTO[k]}</option>)}
          </select></div>
        <div className="campo"><label htmlFor={`fin-forn-${chamado.id}`}>Empresa / fornecedor</label>
          <input id={`fin-forn-${chamado.id}`} value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} placeholder="Ex.: Pesar Maringá" /></div>
        <div className="campo curto"><label htmlFor={`fin-nf-${chamado.id}`}>Nº da NF</label>
          <input id={`fin-nf-${chamado.id}`} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Se tiver" /></div>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <label className="botao-sec" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', minHeight: 48 }}>
          📎 {arquivo ? 'Trocar NF' : 'Anexar NF (foto ou PDF)'}
          <input type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); e.target.value = '' }} />
        </label>
        {arquivo && <span className="kpi-nota">{arquivo.type === 'application/pdf' ? '📄' : '🖼️'} {arquivo.name} <button type="button" className="link-linha" onClick={() => setArquivo(null)}>remover</button></span>}
      </div>
      <p className="kpi-nota">O valor entra na ficha do equipamento: serviço e peça contam como <strong>manutenção</strong>; toner, cartucho e afins como <strong>suprimento</strong>. O chamado vai para <strong>Resolvido</strong> e segue para a aprovação do master.</p>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="submit" className="botao" disabled={salvando}>{salvando ? 'Finalizando…' : '✅ Finalizar'}</button>
        <button type="button" className="botao-sec" onClick={() => setAberto(false)} disabled={salvando}>Cancelar</button>
      </div>
    </form>
  )
}
