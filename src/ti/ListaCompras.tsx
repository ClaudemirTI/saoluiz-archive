import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { textoMarcaModelo, type ProdutoTI } from './EstoqueProdutos'

// Lista de compras do Estoque TI: todos os produtos no mínimo ou abaixo, prontos para imprimir/PDF.
// Sugestão de compra = completar até 2× o estoque mínimo.
const brl = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (n: number) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 3 })

export function BotaoListaCompras({ produtos, nomeClasse }: { produtos: ProdutoTI[]; nomeClasse: (id: number | null) => string | undefined }) {
  const [aberta, setAberta] = useState(false)
  const itens = produtos
    .filter((p) => p.ativo && p.estoque_minimo > 0 && Number(p.quantidade) <= Number(p.estoque_minimo))
    .map((p) => {
      const comprar = Math.max(1, Math.ceil(Number(p.estoque_minimo) * 2 - Number(p.quantidade)))
      return { p, comprar, total: comprar * Number(p.custo_medio || 0), grupo: [nomeClasse(p.grupo_id), nomeClasse(p.subgrupo_id)].filter(Boolean).join(' › ') || p.categoria || '—' }
    })
    .sort((a, b) => a.grupo.localeCompare(b.grupo, 'pt-BR') || a.p.nome.localeCompare(b.p.nome, 'pt-BR'))
  const total = itens.reduce((t, i) => t + i.total, 0)
  const semValor = itens.filter((i) => !Number(i.p.custo_medio)).length

  useEffect(() => {
    if (!aberta) return
    document.body.classList.add('com-compras')
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberta(false) }
    window.addEventListener('keydown', esc)
    return () => { document.body.classList.remove('com-compras'); window.removeEventListener('keydown', esc) }
  }, [aberta])

  const hoje = new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return (
    <>
      <button type="button" className="botao-sec" onClick={() => setAberta(true)} disabled={!itens.length} title={itens.length ? '' : 'Nenhum produto no mínimo'}>
        🛒 Lista de compras{itens.length ? ` (${itens.length})` : ''}
      </button>
      {aberta && createPortal(
        <div className="compras-fundo" role="dialog" aria-label="Lista de compras do Estoque TI">
          <div className="os-barra">
            <strong style={{ flex: 1 }}>🛒 Lista de compras · {itens.length} produto(s)</strong>
            <button type="button" className="botao" onClick={() => window.print()}>🖨️ Imprimir / salvar PDF</button>
            <button type="button" className="botao-sec" onClick={() => setAberta(false)}>Fechar</button>
          </div>
          <article className="compras-folha">
            <header className="compras-topo">
              <img src="/logo-saoluiz.png" alt="São Luiz" />
              <div><strong>Lista de compras · Estoque TI</strong><span>Produtos no estoque mínimo ou abaixo · emitida em {hoje}</span></div>
            </header>
            <table className="compras-tabela">
              <colgroup>
                <col style={{ width: '25%' }} /><col style={{ width: '17%' }} /><col style={{ width: '13%' }} /><col style={{ width: '7%' }} /><col style={{ width: '6%' }} />
                <col style={{ width: '9%' }} /><col style={{ width: '10%' }} /><col style={{ width: '10%' }} /><col style={{ width: '3%' }} />
              </colgroup>
              <thead>
                <tr><th>Produto</th><th>Marca · modelo</th><th>Código de barras</th><th className="n">Tem</th><th className="n">Mín.</th><th className="n">Comprar</th><th className="n">Valor un.</th><th className="n">Total</th><th>✔</th></tr>
              </thead>
              <tbody>
                {itens.map(({ p, comprar, total: t, grupo }) => (
                  <tr key={p.id}>
                    <td><strong>{p.nome}</strong><br /><small>{grupo}</small></td>
                    <td><strong>{textoMarcaModelo(p) || '—'}</strong></td>
                    <td className="mono">{p.ean ?? '—'}</td>
                    <td className="n">{num(p.quantidade)} {p.unidade}</td>
                    <td className="n">{num(p.estoque_minimo)}</td>
                    <td className="n"><strong>{num(comprar)} {p.unidade}</strong></td>
                    <td className="n">{Number(p.custo_medio) ? brl(p.custo_medio) : '—'}</td>
                    <td className="n">{t ? brl(t) : '—'}</td>
                    <td className="caixa"><span /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td colSpan={7} className="n">Total estimado{semValor ? ` (${semValor} produto(s) sem valor unitário)` : ''}</td><td className="n"><strong>{brl(total)}</strong></td><td /></tr>
              </tfoot>
            </table>
            <p className="compras-nota">“Comprar” sugere completar até 2× o estoque mínimo. Valores pelo valor unitário cadastrado no Estoque TI.</p>
          </article>
        </div>,
        document.body,
      )}
    </>
  )
}
