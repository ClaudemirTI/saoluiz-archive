import { useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import Janela from './Janela'

// ↩ Desfazer: o banco guarda "como estava antes" de cada alteração nos cadastros (tabela desfazer_log).
// 1) Depois de salvar, aparece um aviso com "Desfazer" por alguns segundos.
// 2) No menu, "↩ Desfazer" lista o que a pessoa fez (master pode ver de todos) para ir voltando passo a passo.

interface Mudanca { campo: string; antes: string; depois: string }
interface Item { tabela: string; registro: string; operacao: 'INSERT' | 'UPDATE' | 'DELETE'; rotulo: string; mudancas: Mudanca[] }
interface Grupo { txid: number; feito_em: string; quem: string; meu: boolean; itens: Item[] }

const TABELA: Record<string, string> = {
  ti_equipamentos: 'Equipamento', ti_despesas: 'Despesa', ti_componentes: 'Peça', ti_tecnicos: 'Técnico', ti_classes: 'Grupo do estoque',
  ti_eventos: 'Agenda da TI', ti_fotos: 'Foto', ti_produtos: 'Produto do Estoque TI', filiais: 'Filial', setores: 'Setor',
  rh_colaboradores: 'Colaborador', rh_empresas: 'Empresa', frota_veiculos: 'Veículo', frota_motoristas: 'Motorista', frota_fornecedores: 'Fornecedor (frota)',
  frota_manutencoes: 'Manutenção (frota)', hort_produtos: 'Produto do Hortifrúti', hort_fornecedores: 'Fornecedor (hortifrúti)',
  corr_envios: 'Envio (correspondência)', corr_malotes: 'Malote', corr_notas: 'Nota (correspondência)', corr_cheques: 'Cheque',
  ponto_relogios: 'Relógio de ponto', ponto_pessoas: 'Pessoa do relógio',
}
const CAMPO: Record<string, string> = {
  filial_id: 'loja', setor_id: 'setor', ligado_a: 'ligado a', ligado_anterior: 'estava ligado a', situacao: 'situação', responsavel: 'responsável',
  numero_serie: 'nº de série', compra_valor: 'valor de compra', compra_data: 'data da compra', compra_nota: 'NF da compra', garantia_ate: 'garantia',
  observacao: 'observação', descricao: 'descrição', terceiro_id: 'terceiro', colaborador_id: 'colaborador', estoque_minimo: 'estoque mínimo',
  nome_completo: 'nome', data_admissao: 'admissão', salario: 'salário', valor: 'valor', tipo: 'tipo', nome: 'nome', marca: 'marca', modelo: 'modelo', plaqueta: 'plaqueta',
}
const OPER: Record<Item['operacao'], string> = { INSERT: 'Cadastrou', UPDATE: 'Alterou', DELETE: 'Excluiu' }
const quando = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function resumo(g: Grupo) {
  const i = g.itens[0]
  if (!i) return 'Alteração'
  const mais = g.itens.length > 1 ? ` (+${g.itens.length - 1})` : ''
  return `${OPER[i.operacao]} ${TABELA[i.tabela] ?? i.tabela} ${i.rotulo}${mais}`
}

function Detalhes({ g }: { g: Grupo }) {
  return (
    <ul className="desf-itens">
      {g.itens.map((i, n) => (
        <li key={n}>
          <strong>{OPER[i.operacao]} {TABELA[i.tabela] ?? i.tabela}</strong> {i.rotulo}
          {i.operacao === 'UPDATE' && i.mudancas.length > 0 && (
            <ul>{i.mudancas.slice(0, 8).map((m) => <li key={m.campo}><span className="kpi-nota">{CAMPO[m.campo] ?? m.campo.replace(/_/g, ' ')}:</span> {m.antes} → <strong>{m.depois}</strong></li>)}</ul>
          )}
        </li>
      ))}
    </ul>
  )
}

async function executar(txid: number): Promise<string> {
  const { error } = await supabase.rpc('desfazer', { p_txid: txid })
  return error ? (error.message || 'Não foi possível desfazer.') : ''
}

/** Aviso que aparece depois de salvar, com o botão Desfazer. */
export function AvisoDesfazer() {
  const { usuario, simulando } = useAuth()
  const [g, setG] = useState<Grupo | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const visto = useRef<number | null>(null)
  const timer = useRef<number>()
  const sumir = useRef<number>()

  useEffect(() => {
    if (!usuario || simulando) return
    let vivo = true
    const ultimo = async () => {
      const { data } = await supabase.rpc('desfazer_lista', { p_todos: false, p_limite: 1 })
      return ((data as Grupo[] | null) ?? [])[0] ?? null
    }
    ultimo().then((x) => { if (vivo) visto.current = x?.txid ?? 0 })
    const gravou = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(async () => {
        const x = await ultimo()
        if (!vivo || !x || x.txid === visto.current) return
        if (Date.now() - new Date(x.feito_em).getTime() > 30000) { visto.current = x.txid; return }
        visto.current = x.txid
        setErro(''); setG(x)
        window.clearTimeout(sumir.current)
        sumir.current = window.setTimeout(() => setG(null), 15000)
      }, 600)
    }
    window.addEventListener('archive:gravou', gravou)
    return () => { vivo = false; window.removeEventListener('archive:gravou', gravou); window.clearTimeout(timer.current); window.clearTimeout(sumir.current) }
  }, [usuario?.id, simulando]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!g) return null
  return (
    <div className="desf-aviso" role="status" aria-live="polite" onMouseEnter={() => window.clearTimeout(sumir.current)}>
      <span>✅ <strong>Salvo</strong> · {resumo(g)}</span>
      {erro && <span className="desf-erro">{erro}</span>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" className="botao" disabled={ocupado} onClick={async () => {
          setOcupado(true); const e = await executar(g.txid); setOcupado(false)
          if (e) { setErro(e); return }
          setG(null); window.location.reload()
        }}>{ocupado ? 'Desfazendo…' : '↩ Desfazer'}</button>
        <button type="button" className="botao-sec" onClick={() => setG(null)} aria-label="Fechar aviso">✕</button>
      </div>
    </div>
  )
}

/** Item do menu: lista o que dá para desfazer e volta passo a passo. */
export function MenuDesfazer() {
  const { usuario, simulando } = useAuth()
  const master = usuario?.papel === 'master'
  const [aberto, setAberto] = useState(false)
  const [todos, setTodos] = useState(false)
  const [lista, setLista] = useState<Grupo[] | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState<number | null>(null)
  const [desfez, setDesfez] = useState(false)

  const carregar = async (t = todos) => {
    setLista(null)
    const { data, error } = await supabase.rpc('desfazer_lista', { p_todos: t, p_limite: 60 })
    if (error) { setErro('Não foi possível carregar.'); setLista([]); return }
    setLista((data as Grupo[]) ?? [])
  }
  useEffect(() => { if (aberto) { setErro(''); carregar() } }, [aberto]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!usuario || simulando) return null
  return (
    <>
      <button type="button" className="menu-item" onClick={() => setAberto(true)} style={{ background: 'none', border: 0, width: '100%', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}>
        <span aria-hidden="true" style={{ width: 20, display: 'inline-grid', placeItems: 'center', fontSize: 18 }}>↩</span>Desfazer
      </button>
      {aberto && (
        <Janela fechar={() => { setAberto(false); if (desfez) window.location.reload() }} rotulo="Desfazer" largura={760}>
          <section className="cartao" style={{ gap: 12 }}>
            <h3 style={{ margin: 0 }}>↩ Desfazer</h3>
            <p className="kpi-nota" style={{ margin: 0 }}>
              O mais recente fica em cima. Desfaça um por vez, de cima para baixo. Vale para o que foi feito nos últimos {master ? '30' : '7'} dias.
              Entradas e saídas de estoque, balanço e chamados finalizados têm lançamento de correção próprio.
            </p>
            {master && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={todos} onChange={(e) => { setTodos(e.target.checked); carregar(e.target.checked) }} /> Mostrar o que todos fizeram</label>}
            {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
            {lista === null ? <span className="kpi-nota">Carregando…</span> : lista.length === 0 ? <span className="kpi-nota">Nada para desfazer.</span> : (
              <ul className="desf-lista">
                {lista.map((g) => (
                  <li key={g.txid} className="desf-grupo">
                    <div className="cartao-topo">
                      <span><strong>{quando(g.feito_em)}</strong>{!g.meu || todos ? <span className="kpi-nota"> · {g.quem}</span> : null}</span>
                      <button type="button" className="botao-sec" disabled={ocupado !== null} onClick={async () => {
                        if (!window.confirm(`Desfazer: ${resumo(g)}?`)) return
                        setOcupado(g.txid); setErro('')
                        const e = await executar(g.txid)
                        setOcupado(null)
                        if (e) { setErro(e); return }
                        setDesfez(true); carregar()
                      }}>{ocupado === g.txid ? 'Desfazendo…' : '↩ Desfazer'}</button>
                    </div>
                    <Detalhes g={g} />
                  </li>
                ))}
              </ul>
            )}
            {desfez && <div className="aviso" role="status">Desfeito. Ao fechar esta janela a tela é atualizada.</div>}
          </section>
        </Janela>
      )}
    </>
  )
}
