import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { readSheet } from 'read-excel-file/browser'
import { supabase, NOME_NIVEL, NOME_PAPEL, type Papel } from '../supabase'
import { useAuth } from '../auth'
import { hojeISO } from '../hort/comum'
import { lerNFe, type NotaLida } from '../hort/nfe'
import { CoberturaFicha } from '../ti/Mobilizacao'
import { Tecnicos, useTecnicos, nomeTecnico } from '../ti/Tecnicos'
import { ProdutosTI } from '../ti/EstoqueProdutos'
import { Relatorios } from '../ti/Relatorios'
import { PecasFicha } from '../ti/Componentes'
import { LixoEletronico } from '../ti/LixoEletronico'
import { GaleriaFotos, BotaoFoto, enviarFotoTI } from '../ti/Fotos'
import { ehSuprimento } from '../ti/suprimento'
import Janela from '../components/Janela'

// Patrimônio São Luiz · Fase 1: equipamentos com plaqueta e QR, histórico, despesas e chamados ligados.
interface Filial { id: number; codigo: string; nome: string }
interface Setor { id: number; nome: string; ativo: boolean }
interface Equip {
  id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null; numero_serie: string | null; descricao: string | null
  ip: string | null; mac: string | null; inmetro_selo: string | null; inmetro_validade: string | null
  filial_id: number; setor_id: number | null; responsavel: string | null; compra_data: string | null; compra_valor: number | null; compra_nota: string | null
  fornecedor: string | null; garantia_ate: string | null; situacao: string; observacao: string | null; criado_em: string; atualizado_em: string
  mobilizado_chamado_id: number | null; mobilizado_em: string | null; origem_filial_id: number | null; origem_setor_id: number | null
  terceiro_id: number | null; terceiro_desde: string | null; codigo_publico: string
  ligado_a: number | null; ligado_anterior: number | null; ordem: number | null
}
interface Mov { id: number; tipo: string; de_filial: number | null; de_setor: number | null; para_filial: number | null; para_setor: number | null; situacao: string | null; motivo: string | null; feito_nome: string | null; feito_em: string }
interface Despesa { id: number; chamado_id: number | null; data: string; tipo: string; descricao: string; valor: number; fornecedor: string | null; nota: string | null; lancado_nome: string | null }
interface ChamadoEq { id: number; titulo: string; status: string; prioridade: string; criado_em: string }

export const TIPOS: Record<string, { nome: string; icone: string }> = {
  computador: { nome: 'Computador', icone: '🖥️' }, notebook: { nome: 'Notebook', icone: '💻' }, monitor: { nome: 'Monitor', icone: '🖥️' },
  impressora: { nome: 'Impressora', icone: '🖨️' }, impressora_etiqueta: { nome: 'Impressora de etiqueta', icone: '🏷️' },
  pdv: { nome: 'PDV / caixa', icone: '🧾' }, balanca: { nome: 'Balança', icone: '⚖️' }, coletor: { nome: 'Coletor', icone: '📟' },
  celular: { nome: 'Celular', icone: '📱' }, tablet: { nome: 'Tablet', icone: '📱' }, camera: { nome: 'Câmera', icone: '📷' },
  dvr: { nome: 'DVR / NVR', icone: '📼' }, roteador: { nome: 'Roteador / Wi-Fi', icone: '📶' }, switch: { nome: 'Switch', icone: '🔀' }, rack: { nome: 'Rack de rede', icone: '🗃️' },
  nobreak: { nome: 'Nobreak', icone: '🔋' }, mikrotik: { nome: 'MikroTik', icone: '🛜' }, filtro_linha: { nome: 'Filtro de linha', icone: '🔌' }, servidor: { nome: 'Servidor', icone: '🗄️' }, leitor: { nome: 'Leitor de código', icone: '🔦' },
  relogio_ponto: { nome: 'Relógio ponto', icone: '⏰' }, outro: { nome: 'Outro', icone: '📦' },
}
const SITUACAO: Record<string, { nome: string; tom: string }> = {
  em_uso: { nome: 'Em uso', tom: 'tom-ok' }, reserva: { nome: 'Reserva', tom: '' }, manutencao: { nome: 'Em manutenção', tom: 'tom-espera' }, baixado: { nome: 'Baixado', tom: 'tom-recusa' }, mobilizado: { nome: 'Mobilizado', tom: 'tom-espera' },
}
const STATUS_CH: Record<string, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', aguardando: 'Aguardando', resolvido: 'Resolvido', cancelado: 'Cancelado' }
const rotuloEq = (x: Equip) => `${TIPOS[x.tipo]?.icone ?? '📦'} ${x.plaqueta} · ${[x.marca, x.modelo].filter(Boolean).join(' ') || TIPOS[x.tipo]?.nome}`
const brl = (n: number) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataBR = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—')
const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
// QR da etiqueta: ficha pública pelo código aleatório do equipamento (abre sem login)
const urlEquip = (codigo: string) => `${window.location.origin}/e/${codigo}`
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const numeroBR = (s: string) => { const v = Number(String(s).replace(/[R$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(v) ? v : NaN }

export default function Patrimonio() {
  const { nivel, minhasFiliais, simulando } = useAuth()
  const [busca, setBusca] = useSearchParams()
  const gerenciar = nivel('patrimonio') === 'gerenciar'
  const [aba, setAba] = useState<'lista' | 'estoque' | 'lixo' | 'relatorios' | 'importar' | 'etiquetas' | 'setores' | 'tecnicos'>(busca.get('aba') === 'estoque' ? 'estoque' : busca.get('aba') === 'relatorios' ? 'relatorios' : busca.get('aba') === 'lixo' ? 'lixo' : 'lista')
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [setores, setSetores] = useState<Setor[]>([])
  const [equips, setEquips] = useState<Equip[]>([])
  const [carregando, setCarregando] = useState(true)
  const plaquetaAberta = busca.get('eq')

  async function carregar() {
    const [f, s, e, minhas] = await Promise.all([
      supabase.from('filiais').select('id, codigo, nome').eq('ativa', true).order('codigo'),
      supabase.from('setores').select('*').order('nome'),
      supabase.from('ti_equipamentos').select('*').order('plaqueta'),
      minhasFiliais(),
    ])
    const ok = new Set(minhas)
    setFiliais(((f.data as Filial[]) ?? []).filter((x) => ok.has(x.id)))
    setSetores((s.data as Setor[]) ?? [])
    setEquips((e.data as Equip[]) ?? [])
    setCarregando(false)
  }
  useEffect(() => { carregar() }, [simulando])

  const nomeFilial = useMemo(() => Object.fromEntries(filiais.map((f) => [f.id, `${f.codigo} · ${f.nome}`])), [filiais])
  const nomeSetor = useMemo(() => Object.fromEntries(setores.map((s) => [s.id, s.nome])), [setores])
  const aberto = plaquetaAberta ? equips.find((e) => e.plaqueta === plaquetaAberta) : undefined

  function abrir(p: string | null) {
    const q = new URLSearchParams(busca)
    if (p) q.set('eq', p); else q.delete('eq')
    setBusca(q)
  }

  if (plaquetaAberta) {
    if (carregando) return <p className="kpi-nota">Carregando…</p>
    if (!aberto) return (
      <>
        <header className="cabecalho"><span>TI › Patrimônio</span><h1>Plaqueta {plaquetaAberta}</h1></header>
        <div className="aviso aviso-erro">Equipamento não encontrado, ou você não tem acesso a ele.</div>
        <div><button type="button" className="botao-sec" onClick={() => abrir(null)}>Voltar à lista</button></div>
      </>
    )
    return <Ficha e={aberto} equips={equips} abrir={abrir} filiais={filiais} setores={setores} nomeFilial={nomeFilial} nomeSetor={nomeSetor} gerenciar={gerenciar} voltar={() => abrir(null)} recarregar={carregar} />
  }

  const ABAS = gerenciar
    ? [['lista', 'Acervo por filial'], ['estoque', 'Estoque TI'], ['lixo', '♻️ Lixo eletrônico'], ['relatorios', 'Relatórios'], ['importar', 'Importar planilha'], ['etiquetas', 'Etiquetas QR'], ['setores', 'Setores e pessoas'], ['tecnicos', 'Técnicos e terceiros']] as const
    : [['lista', 'Acervo por filial'], ['estoque', 'Estoque TI'], ['lixo', '♻️ Lixo eletrônico'], ['relatorios', 'Relatórios']] as const

  return (
    <>
      <header className="cabecalho">
        <span>TI › seu acesso: {NOME_NIVEL[nivel('patrimonio')]}</span>
        <h1>Patrimônio <em>São Luiz</em></h1>
      </header>
      <nav className="abas" aria-label="Patrimônio">
        {ABAS.map(([id, nome]) => (
          <button key={id} type="button" className={`aba${aba === id ? ' ativo' : ''}`}
            onClick={() => setAba(id)}>{nome}</button>
        ))}
      </nav>
      {aba === 'lista' && <Lista equips={equips} filiais={filiais} setores={setores} nomeFilial={nomeFilial} nomeSetor={nomeSetor} gerenciar={gerenciar} carregando={carregando} abrir={abrir} recarregar={carregar} />}
      {aba === 'lixo' && <LixoEletronico filiais={filiais} gerenciar={gerenciar} />}
      {aba === 'relatorios' && <Relatorios filiais={filiais} setores={setores} />}
      {aba === 'estoque' && <EstoqueTI equips={equips} nomeFilial={nomeFilial} carregando={carregando} abrir={abrir} gerenciar={gerenciar} filiais={filiais} setores={setores} recarregar={carregar} />}
      {aba === 'importar' && gerenciar && <Importar filiais={filiais} setores={setores} existentes={new Set(equips.map((e) => e.plaqueta))} recarregar={carregar} />}
      {aba === 'etiquetas' && gerenciar && <Etiquetas equips={equips} filiais={filiais} setores={setores} nomeFilial={nomeFilial} nomeSetor={nomeSetor} />}
      {aba === 'setores' && gerenciar && <Setores setores={setores} recarregar={carregar} />}
      {aba === 'tecnicos' && gerenciar && <Tecnicos />}
    </>
  )
}

// ---------- Lista ----------
function Lista({ equips, filiais, setores, nomeFilial, nomeSetor, gerenciar, carregando, abrir, recarregar }: {
  equips: Equip[]; filiais: Filial[]; setores: Setor[]; nomeFilial: Record<number, string>; nomeSetor: Record<number, string>
  gerenciar: boolean; carregando: boolean; abrir: (p: string) => void; recarregar: () => void
}) {
  const [texto, setTexto] = useState('')
  // filial aberta fica no endereço (?filial=18): abre como uma tela própria e o "voltar" do navegador funciona
  const [busca, setBusca] = useSearchParams()
  const filial = busca.get('filial') ?? ''
  const setFilial = (v: string) => {
    const q = new URLSearchParams(busca)
    if (v) q.set('filial', v); else q.delete('filial')
    setBusca(q); window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const [setor, setSetor] = useState('')
  const [tipo, setTipo] = useState('')
  const [situacao, setSituacao] = useState('acervo')
  const [verExcluidos, setVerExcluidos] = useState(false)
  // jeito de ver a lista e ordem (ficam gravados no navegador)
  const lerPref = (k: string, p: string) => { try { return localStorage.getItem(`patrimonio:${k}`) ?? p } catch { return p } }
  const [visao, setVisaoE] = useState<'tabela' | 'cartoes'>(() => lerPref('visao', 'tabela') as 'tabela' | 'cartoes')
  const [ordem, setOrdemE] = useState<'nome' | 'plaqueta' | 'manual'>(() => lerPref('ordem', 'nome') as 'nome' | 'plaqueta' | 'manual')
  const setVisao = (v: 'tabela' | 'cartoes') => { setVisaoE(v); try { localStorage.setItem('patrimonio:visao', v) } catch { /* */ } }
  const setOrdem = (v: 'nome' | 'plaqueta' | 'manual') => { setOrdemE(v); try { localStorage.setItem('patrimonio:ordem', v) } catch { /* */ } }
  const [arrastando, setArrastando] = useState<number | null>(null)
  const [ordemLocal, setOrdemLocal] = useState<Record<string, number[]>>({})
  const [novo, setNovo] = useState<'' | 'mao' | 'xml' | 'escolher' | 'transferir'>('')
  const t = semAcento(texto)
  // itens do TI (setor TI e reservas) ficam fora do acervo das filiais, no cartão próprio "TI"
  const tiSetor = setores.find((x) => x.nome === 'TI')?.id
  const ehTI = (e: Equip) => e.situacao === 'reserva' || (!!tiSetor && e.setor_id === tiSetor)
  const verTI = filial === 'ti'
  const lista = equips.filter((e) =>
    (!t || [e.plaqueta, e.marca, e.modelo, e.numero_serie, e.responsavel, e.descricao, e.ip, e.mac, e.inmetro_selo].some((v) => v && semAcento(v).includes(t)))
    && (verTI ? ehTI(e) : !ehTI(e) && (!filial || e.filial_id === Number(filial)))
    && (!setor || e.setor_id === Number(setor)) && (!tipo || e.tipo === tipo)
    && (situacao === 'todos' || (verTI ? e.situacao !== 'baixado' : situacao === 'acervo' ? !['baixado', 'reserva'].includes(e.situacao) : situacao === 'ativos' ? e.situacao !== 'baixado' : e.situacao === situacao)))
  const grupos = verTI ? [{ f: { id: -1, codigo: 'TI', nome: 'Estoque e retaguarda' } as Filial, itens: lista }].filter((g) => g.itens.length > 0)
    : filiais.map((f) => ({ f, itens: lista.filter((e) => e.filial_id === f.id) })).filter((g) => g.itens.length > 0)
  const doTI = equips.filter((e) => ehTI(e) && e.situacao !== 'baixado')
  // dentro de cada loja, separa por setor (Escritório, Frente de caixa, Padaria, Depósito…); "Sem setor" por último
  const porSetor = (itens: Equip[]) => Object.values(itens.reduce<Record<string, { id: string; nome: string; itens: Equip[] }>>((a, e) => {
    const k = String(e.setor_id ?? 'sem')
    a[k] ??= { id: k, nome: setores.find((x) => x.id === e.setor_id)?.nome ?? 'Sem setor', itens: [] }
    a[k].itens.push(e); return a
  }, {})).sort((x, y) => (x.id === 'sem' ? 1 : y.id === 'sem' ? -1 : x.nome.localeCompare(y.nome, 'pt-BR')))

  const fAberta = verTI ? null : filiais.find((x) => String(x.id) === filial)
  const daAberta = equips.filter((e) => e.situacao !== 'baixado' && (verTI ? ehTI(e) : !ehTI(e) && e.filial_id === fAberta?.id))
  return (
    <>
      {filial ? (
        <section className="cartao filial-aberta" aria-label="Filial aberta">
          <button type="button" className="botao-sec" onClick={() => { setFilial(''); setSetor('') }}>← Todas as filiais</button>
          <div style={{ flex: 1, minWidth: 220 }}>
            <h2 style={{ margin: 0 }}>{verTI ? '💻 TI · estoque e retaguarda' : fAberta ? `🏬 ${fAberta.codigo} · ${fAberta.nome}` : 'Filial'}</h2>
            <span className="kpi-nota">
              {daAberta.length} equip. · Imobilizado <strong>{daAberta.reduce((t, e) => t + Number(e.compra_valor ?? 0), 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>
              {daAberta.some((e) => e.situacao === 'manutencao') ? ` · 🔧 ${daAberta.filter((e) => e.situacao === 'manutencao').length} em conserto` : ''}
              {verTI ? ` · ${daAberta.filter((e) => e.situacao === 'reserva').length} reserva(s)` : ''}
            </span>
          </div>
          <select aria-label="Trocar de filial" value={filial} onChange={(e) => { setFilial(e.target.value); setSetor('') }} style={{ maxWidth: 260 }}>
            {filiais.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nome}</option>)}
            <option value="ti">💻 TI · estoque e retaguarda</option>
          </select>
        </section>
      ) : (
      <section className="grade" aria-label="Filiais" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: 10 }}>
        {[{ id: 0, codigo: '', nome: 'Todas as filiais' } as Filial, ...filiais].map((f) => {
          const doAcervo = equips.filter((e) => (f.id === 0 || e.filial_id === f.id) && e.situacao !== 'baixado' && !ehTI(e))
          const acervo = doAcervo
          const valor = doAcervo.reduce((t, e) => t + Number(e.compra_valor ?? 0), 0)
          const mob = doAcervo.filter((e) => e.situacao === 'mobilizado').length
          const cons = doAcervo.filter((e) => e.situacao === 'manutencao').length
          const ativo = filial === (f.id === 0 ? '' : String(f.id))
          return (
            <button key={f.id} type="button" onClick={() => setFilial(f.id === 0 ? '' : String(f.id))} aria-pressed={ativo}
              className="cartao cartao-link" style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', gap: 6, borderColor: ativo ? 'var(--acento)' : undefined, boxShadow: ativo ? '0 0 0 2px var(--acento)' : undefined }}>
              <span className="kpi-rotulo">{f.codigo ? `${f.codigo} · ` : ''}{f.nome}</span>
              <span className="kpi-valor">{acervo.length} <span className="kpi-nota">equip.</span></span>
              <span className="kpi-nota">Imobilizado<br /><strong>{valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></span>
              {(mob > 0 || cons > 0) && <span className="kpi-nota">{mob > 0 ? `🔁 ${mob} mobilizada(s)` : ''}{mob > 0 && cons > 0 ? ' · ' : ''}{cons > 0 ? `🔧 ${cons} em conserto` : ''}</span>}
            </button>
          )
        })}
        <button type="button" onClick={() => setFilial('ti')} aria-pressed={verTI}
          className="cartao cartao-link" style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', gap: 6, borderColor: verTI ? 'var(--acento)' : undefined, boxShadow: verTI ? '0 0 0 2px var(--acento)' : undefined, borderStyle: 'dashed' }}>
          <span className="kpi-rotulo">💻 TI · estoque e retaguarda</span>
          <span className="kpi-valor">{doTI.length} <span className="kpi-nota">equip.</span></span>
          <span className="kpi-nota">Imobilizado<br /><strong>{doTI.reduce((t, e) => t + Number(e.compra_valor ?? 0), 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong></span>
          <span className="kpi-nota">{doTI.filter((e) => e.situacao === 'reserva').length} reserva(s) disponível(is)</span>
        </button>
      </section>
      )}
      <div className="form-linha">
        <div className="campo" style={{ flex: '2 1 220px' }}><label htmlFor="p-busca">Buscar</label>
          <input id="p-busca" placeholder="Plaqueta, modelo, série, responsável…" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
        <div className="campo curto" style={{ flex: '1 1 140px' }}><label htmlFor="p-set">Setor</label>
          <select id="p-set" value={setor} onChange={(e) => setSetor(e.target.value)}><option value="">Todos</option>{setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
        <div className="campo curto"><label htmlFor="p-tipo">Tipo</label>
          <select id="p-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></div>
        <div className="campo curto"><label htmlFor="p-sit">Situação</label>
          <select id="p-sit" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
            <option value="acervo">Acervo (sem reservas e baixados)</option><option value="ativos">Ativos (com reservas)</option><option value="todos">Todos</option>
            {Object.entries(SITUACAO).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
          </select></div>
      </div>
      <div id="acao-lista" />
      {gerenciar && !novo && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="botao" onClick={() => setNovo('escolher')}>+ Adicionar equipamento{verTI ? ' no TI' : filial ? ` na ${nomeFilial[Number(filial)]}` : ''}</button>
          <button type="button" className="botao-sec" onClick={() => setNovo('transferir')}>⇄ Transferir equipamento</button>
          <button type="button" className="botao-sec" onClick={() => setVerExcluidos(true)}>🗑️ Excluídos</button>
        </div>
      )}
      {verExcluidos && <Janela fechar={() => setVerExcluidos(false)} rotulo="Equipamentos excluídos" largura={1000}><Excluidos nomeFilial={nomeFilial} fechar={() => setVerExcluidos(false)} /></Janela>}
      {novo === 'escolher' && (
        <Janela fechar={() => setNovo('')} rotulo="Adicionar equipamento" largura={560}>
        <div className="cartao" style={{ gap: 10 }}>
          <h3>Adicionar equipamento{verTI ? ' · TI (reserva)' : filial ? ` · ${nomeFilial[Number(filial)]}` : ''}</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao" onClick={() => setNovo('mao')}>✍️ Preencher à mão</button>
            <button type="button" className="botao-sec" onClick={() => setNovo('xml')}>📄 Pelo XML da NF</button>
            <button type="button" className="botao-sec" onClick={() => setNovo('')}>Cancelar</button>
          </div>
        </div>
        </Janela>
      )}
      {novo === 'mao' && <Janela fechar={() => setNovo('')} rotulo="Novo equipamento" largura={900}><FormEquip equips={equips} filiais={filiais} setores={setores} reserva={verTI} filialPadrao={filial && !verTI ? Number(filial) : undefined} fechar={() => setNovo('')} salvo={(p) => { setNovo(''); recarregar(); abrir(p) }} /></Janela>}
      {novo === 'xml' && <Janela fechar={() => setNovo('')} rotulo="Entrada pelo XML da NF" largura={1000}><EntradaXmlTI equips={equips} filiais={filiais} setores={setores} reserva={verTI} filialPadrao={filial && !verTI ? Number(filial) : undefined} fechar={() => setNovo('')} feito={() => { setNovo(''); recarregar() }} /></Janela>}
      {novo === 'transferir' && <Janela fechar={() => setNovo('')} rotulo="Transferir equipamento" largura={900}><Transferir equips={lista} filiais={filiais} setores={setores} nomeFilial={nomeFilial} fechar={() => setNovo('')} feito={() => { setNovo(''); recarregar() }} /></Janela>}
      <div className="lista-controles">
        <span className="kpi-nota">{lista.length} de {equips.length} equipamento(s)</span>
        <div className="seletor-grafico" role="group" aria-label="Jeito de ver">
          <button type="button" className={visao === 'tabela' ? 'ativo' : ''} aria-pressed={visao === 'tabela'} title="Tabela" onClick={() => setVisao('tabela')}>☰</button>
          <button type="button" className={visao === 'cartoes' ? 'ativo' : ''} aria-pressed={visao === 'cartoes'} title="Cartões" onClick={() => setVisao('cartoes')}>▦</button>
        </div>
        <label className="kpi-nota" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Ordem:
          <select value={ordem} onChange={(e) => setOrdem(e.target.value as 'nome' | 'plaqueta' | 'manual')} style={{ minHeight: 36, padding: '0 8px' }}>
            <option value="nome">Nome (PDV 22, 23, 24…)</option><option value="plaqueta">Plaqueta</option><option value="manual">Minha ordem{gerenciar ? ' (arrastar)' : ''}</option>
          </select></label>
        {ordem === 'manual' && gerenciar && <span className="kpi-nota">Arraste as linhas (⋮⋮) para pôr na ordem — vale para todos.</span>}
      </div>
      {carregando ? <p className="kpi-nota">Carregando…</p> : lista.length === 0 ? (
        <p className="kpi-nota">{equips.length === 0 ? (gerenciar ? 'Nenhum equipamento ainda. Cadastre ou importe uma planilha.' : 'Nenhum equipamento do seu setor cadastrado ainda.') : 'Nada encontrado com esses filtros.'}</p>
      ) : (
        grupos.map((g) => (
        <section key={g.f.id} style={{ display: 'grid', gap: 8 }} aria-label={`Filial ${g.f.codigo}`}>
        <h2 className="grupo-titulo" style={{ margin: '8px 0 0' }}>{g.f.codigo} · {g.f.nome} <span className="kpi-nota">· {g.itens.length} equipamento(s)</span></h2>
        {(() => {
          // periféricos aparecem colados no equipamento principal (mesmo "conjunto"), em verde mais claro
          const visiveis = new Set(g.itens.map((x) => x.id))
          const filhosDe = (id: number) => g.itens.filter((x) => x.ligado_a === id)
          const soltos = g.itens.filter((x) => !(x.ligado_a && visiveis.has(x.ligado_a)))
          const nomeEq = (x: Equip) => [x.marca, x.modelo].filter(Boolean).join(' ') || TIPOS[x.tipo]?.nome || x.plaqueta
          const nat = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
          const ordenar = (lista: Equip[], chave: string) => {
            const loc = ordemLocal[chave]
            return [...lista].sort((a, b) => ordem === 'plaqueta' ? nat(a.plaqueta, b.plaqueta)
              : ordem === 'manual' ? ((loc ? loc.indexOf(a.id) : a.ordem ?? 9999) - (loc ? loc.indexOf(b.id) : b.ordem ?? 9999)) || nat(nomeEq(a), nomeEq(b))
              : nat(nomeEq(a), nomeEq(b)) || nat(a.plaqueta, b.plaqueta))
          }
          const podeArrastar = ordem === 'manual' && gerenciar
          const soltar = async (chave: string, lista: Equip[], alvo: number) => {
            if (arrastando == null || arrastando === alvo) return
            const ids = lista.map((x) => x.id).filter((i) => i !== arrastando)
            ids.splice(ids.indexOf(alvo), 0, arrastando)
            setOrdemLocal((o) => ({ ...o, [chave]: ids })); setArrastando(null)
            await supabase.rpc('ti_ordenar_equipamentos', { p_ids: ids })
            recarregar()
          }
          const linha = (e: Equip, peri: boolean, chave: string, lista: Equip[]) => (
            <tr key={e.id} className={`${peri ? 'tab-peri' : ''}${arrastando === e.id ? ' tab-arrastando' : ''}`} onClick={() => abrir(e.plaqueta)} tabIndex={0}
              onKeyDown={(k) => { if (k.key === 'Enter') abrir(e.plaqueta) }}
              draggable={podeArrastar && !peri} onDragStart={() => setArrastando(e.id)} onDragEnd={() => setArrastando(null)}
              onDragOver={(ev) => { if (podeArrastar && !peri) ev.preventDefault() }} onDrop={(ev) => { ev.preventDefault(); if (!peri) soltar(chave, lista, e.id) }}>
              {podeArrastar && <td className="tab-alca" aria-hidden="true">{peri ? '' : '⋮⋮'}</td>}
              <td className="tab-nome">{peri && <span className="peri-seta" aria-hidden="true">↳ </span>}<span aria-hidden="true">{TIPOS[e.tipo]?.icone ?? '📦'}</span> <strong>{nomeEq(e)}</strong></td>
              <td>{e.plaqueta}</td>
              <td>{peri ? <span className="pill-peri">periférico</span> : TIPOS[e.tipo]?.nome ?? e.tipo}{!peri && e.ligado_a ? <span className="kpi-nota"> · 🔌 ligado a {equips.find((x) => x.id === e.ligado_a)?.plaqueta ?? '?'}</span> : null}</td>
              <td>{e.responsavel || '—'}</td>
              <td className={SITUACAO[e.situacao]?.tom ?? ''}><span className="tom-texto">{SITUACAO[e.situacao]?.nome ?? e.situacao}</span></td>
            </tr>
          )
          const cartao = (e: Equip, peri: boolean) => (
            <button type="button" onClick={() => abrir(e.plaqueta)} className={`linha-tom ${SITUACAO[e.situacao]?.tom ?? ''}${peri ? ' periferico' : ''}`}
              style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'var(--texto)', cursor: 'pointer', flexWrap: 'nowrap' }}>
              {peri && <span className="peri-seta" aria-hidden="true">↳</span>}
              <span style={{ fontSize: peri ? 24 : 30, lineHeight: 1 }} aria-hidden="true">{TIPOS[e.tipo]?.icone ?? '📦'}</span>
              <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                <strong>{e.plaqueta} · {[e.marca, e.modelo].filter(Boolean).join(' ') || TIPOS[e.tipo]?.nome}</strong>
                <span className="kpi-nota">{TIPOS[e.tipo]?.nome} · {nomeFilial[e.filial_id] ?? '—'}{e.setor_id ? ` · ${nomeSetor[e.setor_id]}` : ''}</span>
                <span className="tom-texto">{SITUACAO[e.situacao]?.nome}{e.responsavel ? ` · ${e.responsavel}` : ''}</span>
                {peri ? <span className="kpi-nota">🔌 periférico</span>
                  : e.ligado_a ? <span className="kpi-nota">🔌 ligado a {(() => { const p = equips.find((x) => x.id === e.ligado_a); return p ? `${TIPOS[p.tipo]?.nome ?? ''} ${p.plaqueta}` : 'outro equipamento' })()}</span> : null}
              </span>
            </button>
          )
          if (visao === 'tabela') return porSetor(soltos).map((sg) => {
            const chave = `${g.f.id}|${sg.id}`
            const lista = ordenar(sg.itens, chave)
            return (
              <div key={sg.id} style={{ display: 'grid', gap: 6, paddingLeft: 10, borderLeft: '3px solid var(--borda)' }}>
                <h3 style={{ margin: '6px 0 0', fontSize: 15, display: 'flex', gap: 6, alignItems: 'baseline' }}>📍 {sg.nome} <span className="kpi-nota">· {sg.itens.reduce((t, x) => t + 1 + filhosDe(x.id).length, 0)}</span></h3>
                <div className="tabela-box"><table className="tab-equip">
                  <thead><tr>{podeArrastar && <th style={{ width: 28 }} aria-label="Arrastar" />}<th>Equipamento</th><th style={{ width: 110 }}>Plaqueta</th><th style={{ width: '20%' }}>Tipo</th><th style={{ width: '17%' }}>Responsável</th><th style={{ width: 130 }}>Situação</th></tr></thead>
                  <tbody>{lista.flatMap((e) => [linha(e, false, chave, lista), ...ordenar(filhosDe(e.id), `${chave}|${e.id}`).map((x) => linha(x, true, chave, lista))])}</tbody>
                </table></div>
              </div>
            )
          })
          return porSetor(soltos).map((sg) => (
        <div key={sg.id} style={{ display: 'grid', gap: 8, paddingLeft: 10, borderLeft: '3px solid var(--borda)' }}>
        <h3 style={{ margin: '6px 0 0', fontSize: 15, display: 'flex', gap: 6, alignItems: 'baseline' }}>📍 {sg.nome} <span className="kpi-nota">· {sg.itens.reduce((t, x) => t + 1 + filhosDe(x.id).length, 0)}</span></h3>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {ordenar(sg.itens, `${g.f.id}|${sg.id}`).map((e) => {
            const filhos = filhosDe(e.id)
            if (!filhos.length) return <li key={e.id}>{cartao(e, false)}</li>
            return (
              <li key={e.id} className="conjunto">
                <span className="conjunto-titulo">🔌 Conjunto do {TIPOS[e.tipo]?.nome ?? 'equipamento'} {e.plaqueta} · {filhos.length} periférico(s)</span>
                <ul className="conjunto-itens">
                  <li>{cartao(e, false)}</li>
                  {filhos.map((x) => <li key={x.id}>{cartao(x, true)}</li>)}
                </ul>
              </li>
            )
          })}
        </ul>
        </div>
          ))
        })()}
        </section>
        ))
      )}
    </>
  )
}

// ---------- Cadastro / edição ----------
type FormDados = Record<'plaqueta' | 'tipo' | 'marca' | 'modelo' | 'numero_serie' | 'ip' | 'mac' | 'inmetro_selo' | 'inmetro_validade' | 'descricao' | 'filial_id' | 'setor_id' | 'responsavel' | 'compra_data' | 'compra_valor' | 'compra_nota' | 'fornecedor' | 'garantia_ate' | 'observacao', string>
function FormEquip({ equips, filiais, setores, atual, reserva, filialPadrao, fechar, salvo }: { equips?: Equip[]; filiais: Filial[]; setores: Setor[]; atual?: Equip; reserva?: boolean; filialPadrao?: number; fechar: () => void; salvo: (plaqueta: string) => void }) {
  const ini: FormDados = {
    plaqueta: atual?.plaqueta ?? '', tipo: atual?.tipo ?? 'computador', marca: atual?.marca ?? '', modelo: atual?.modelo ?? '', numero_serie: atual?.numero_serie ?? '', ip: atual?.ip ?? '', mac: atual?.mac ?? '', inmetro_selo: atual?.inmetro_selo ?? '', inmetro_validade: atual?.inmetro_validade ?? '',
    descricao: atual?.descricao ?? '', filial_id: atual ? String(atual.filial_id) : filialPadrao ? String(filialPadrao) : '', setor_id: atual?.setor_id ? String(atual.setor_id) : '', responsavel: atual?.responsavel ?? '',
    compra_data: atual?.compra_data ?? '', compra_valor: atual?.compra_valor != null ? String(atual.compra_valor).replace('.', ',') : '', compra_nota: atual?.compra_nota ?? '',
    fornecedor: atual?.fornecedor ?? '', garantia_ate: atual?.garantia_ate ?? '', observacao: atual?.observacao ?? '',
  }
  const [f, setF] = useState(ini)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [foto, setFoto] = useState<File | null>(null)
  // periférico: ligado a um equipamento principal (ex.: impressora → PDV). Só um nível.
  const [ligado, setLigado] = useState(atual?.ligado_a ? String(atual.ligado_a) : '')
  const temPerifericos = !!atual && !!equips?.some((x) => x.ligado_a === atual.id)
  const principais = (equips ?? []).filter((x) => x.id !== atual?.id && !x.ligado_a && x.situacao !== 'baixado' && !['filtro_linha'].includes(x.tipo))
    .sort((a, b) => Number(b.filial_id === Number(f.filial_id || atual?.filial_id)) - Number(a.filial_id === Number(f.filial_id || atual?.filial_id)) || Number(b.tipo === 'pdv') - Number(a.tipo === 'pdv') || a.plaqueta.localeCompare(b.plaqueta))
  const campo = (k: keyof FormDados, rotulo: string, props: Record<string, unknown> = {}, curto = false) => (
    <div className={`campo${curto ? ' curto' : ''}`}><label htmlFor={`fe-${k}`}>{rotulo}</label>
      <input id={`fe-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></div>
  )

  // 🎲 número aleatório de 6 dígitos que ainda não existe
  async function gerarPlaqueta() {
    for (let i = 0; i < 8; i++) {
      const n = String(Math.floor(100000 + Math.random() * 900000))
      const { count } = await supabase.from('ti_equipamentos').select('id', { count: 'exact', head: true }).eq('plaqueta', n)
      if (!count) { setF((x) => ({ ...x, plaqueta: n })); return }
    }
    setErro('Não consegui gerar um número livre. Tente de novo.')
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    const plaqueta = f.plaqueta.trim().toUpperCase()
    if (!plaqueta) { setErro('Informe o número da plaqueta.'); return }
    if (!f.filial_id) { setErro('Escolha a filial.'); return }
    const valor = f.compra_valor ? numeroBR(f.compra_valor) : null
    if (valor != null && Number.isNaN(valor)) { setErro('Valor de compra inválido.'); return }
    const ip = f.ip.trim()
    if (ip && !/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) { setErro('IP inválido. Ex.: 192.168.0.25'); return }
    const macLimpo = f.mac.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
    if (f.mac.trim() && macLimpo.length !== 12) { setErro('MAC inválido. Ex.: 00:1A:2B:3C:4D:5E'); return }
    const mac = macLimpo ? macLimpo.match(/.{2}/g)!.join(':') : null
    const dados = {
      plaqueta, tipo: f.tipo, marca: f.marca.trim() || null, modelo: f.modelo.trim() || null, numero_serie: f.numero_serie.trim() || null, ip: ip || null, mac,
      inmetro_selo: f.tipo === 'balanca' ? f.inmetro_selo.trim() || null : null, inmetro_validade: f.tipo === 'balanca' ? f.inmetro_validade || null : null,
      descricao: f.descricao.trim() || null, responsavel: f.responsavel.trim() || null, compra_data: f.compra_data || null, compra_valor: valor,
      compra_nota: f.compra_nota.trim() || null, fornecedor: f.fornecedor.trim() || null, garantia_ate: f.garantia_ate || null, observacao: f.observacao.trim() || null,
      ...(atual ? {} : { filial_id: Number(f.filial_id), setor_id: f.setor_id ? Number(f.setor_id) : null }),
      ...(!atual && reserva ? { situacao: 'reserva' } : {}),
    }
    setSalvando(true)
    const r = atual ? await supabase.from('ti_equipamentos').update(dados).eq('id', atual.id).select('id').single() : await supabase.from('ti_equipamentos').insert(dados).select('id').single()
    const error = r.error
    if (!error && foto) {
      try {
        const id = (r.data as { id: number }).id
        const path = await enviarFotoTI(foto, `equipamentos/${id}`)
        await supabase.from('ti_fotos').insert({ path, equipamento_id: id })
      } catch { /* o equipamento foi salvo; a foto pode ser enviada depois pela ficha */ }
    }
    setSalvando(false)
    if (error) { setErro(error.code === '23505' ? 'Já existe um equipamento com essa plaqueta.' : 'Não foi possível salvar.'); return }
    // edição: filial/setor lançados errado são corrigidos aqui (fica no histórico como "Correção do cadastro"; periféricos acompanham)
    if (atual && (Number(f.filial_id) !== atual.filial_id || (f.setor_id ? Number(f.setor_id) : null) !== atual.setor_id)) {
      const { error: eMov } = await supabase.rpc('ti_mover_equipamento', { p_id: atual.id, p_filial: Number(f.filial_id), p_setor: atual.situacao === 'reserva' ? atual.setor_id : f.setor_id ? Number(f.setor_id) : null, p_situacao: null, p_motivo: 'Correção do cadastro', p_terceiro: null, p_levar_perifericos: true })
      if (eMov) { setErro('Dados salvos, mas não foi possível corrigir a filial/setor.'); return }
    }
    if (equips && !temPerifericos && ligado !== (atual?.ligado_a ? String(atual.ligado_a) : '')) {
      const { error: eLig } = await supabase.rpc('ti_ligar_equipamento', { p_id: (r.data as { id: number }).id, p_pai: ligado ? Number(ligado) : null, p_levar_local: true })
      if (eLig) { setErro(`Equipamento salvo, mas não foi possível ligar: ${eLig.message}`); return }
    }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'patrimonio', p_acao: atual ? 'editou_equipamento' : 'cadastrou_equipamento', p_detalhes: { plaqueta } })
    salvo(plaqueta)
  }

  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <h3>{atual ? `Editar ${atual.plaqueta}` : reserva ? 'Novo produto no Estoque TI (reserva)' : 'Novo equipamento'}</h3>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor="fe-plaqueta">Nº da plaqueta</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input id="fe-plaqueta" value={f.plaqueta} onChange={(e) => setF({ ...f, plaqueta: e.target.value })} placeholder="Ex.: 000123" style={{ flex: 1, minWidth: 0 }} />
            {!atual && <button type="button" className="botao-sec" title="Gerar número aleatório" style={{ minWidth: 48 }} onClick={gerarPlaqueta}>🎲</button>}
          </div>
        </div>
        <div className="campo"><label htmlFor="fe-tipo">Tipo</label>
          <select id="fe-tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.icone} {v.nome}</option>)}</select></div>
        {campo('marca', 'Marca', {}, true)}
        {campo('modelo', 'Modelo')}
        {campo('numero_serie', 'Nº de série')}
      </div>
      <div className="form-linha">
        {campo('ip', 'IP (opcional)', { placeholder: 'Ex.: 192.168.0.25', inputMode: 'decimal' }, true)}
        {campo('mac', 'MAC (opcional)', { placeholder: 'Ex.: 00:1A:2B:3C:4D:5E' }, true)}
      </div>
      {f.tipo === 'balanca' && (
        <div className="form-linha">
          {campo('inmetro_selo', '⚖️ Selo / etiqueta INMETRO', { placeholder: 'Nº do selo ou da etiqueta' }, true)}
          {campo('inmetro_validade', 'Validade da verificação', { type: 'date' }, true)}
        </div>
      )}
      {(
        <div className="form-linha">
          <div className="campo"><label htmlFor="fe-fil">{reserva && !atual ? 'Filial onde fica guardado' : 'Filial'}</label>
            <select id="fe-fil" value={f.filial_id} onChange={(e) => setF({ ...f, filial_id: e.target.value })}><option value="">Escolha…</option>{filiais.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nome}</option>)}</select></div>
          {(reserva && !atual) || atual?.situacao === 'reserva' ? <div className="campo"><label>Setor</label><input value="TI (Estoque TI)" disabled /></div> : (
          <div className="campo"><label htmlFor="fe-set">Setor</label>
            <select id="fe-set" value={f.setor_id} onChange={(e) => setF({ ...f, setor_id: e.target.value })}><option value="">Sem setor</option>{setores.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>)}
          {campo('responsavel', 'Responsável (opcional)')}
        </div>
      )}
      {equips && !temPerifericos && (
        <div style={{ display: 'grid', gap: 8 }}>
          <EscolherEquip id="fe-lig" rotulo="🔌 Ligado a (é periférico de um PDV, computador…?)" opcoes={principais} valor={ligado} onChange={setLigado} permitirNenhum="Não é periférico"
            nomeFilial={Object.fromEntries(filiais.map((x) => [x.id, `${x.codigo} · ${x.nome}`]))} nomeSetor={Object.fromEntries(setores.map((x) => [x.id, x.nome]))}
            filialPreferida={f.filial_id ? Number(f.filial_id) : atual?.filial_id ?? null} setorPreferido={f.setor_id ? Number(f.setor_id) : atual?.setor_id ?? null} />
          {ligado && <p className="kpi-nota" style={{ margin: 0 }}>Ele vai para a mesma loja e setor do equipamento escolhido. Continua com ficha, chamados e despesas próprios.</p>}
        </div>
      )}
      <div className="form-linha">
        {campo('compra_data', 'Data da compra', { type: 'date' }, true)}
        {campo('compra_valor', 'Valor (R$)', { inputMode: 'decimal' }, true)}
        {campo('compra_nota', 'NF da compra', {}, true)}
        {campo('fornecedor', 'Fornecedor')}
        {campo('garantia_ate', 'Garantia até', { type: 'date' }, true)}
      </div>
      <div className="form-linha">{campo('descricao', 'Descrição (ex.: processador, memória, IP)')}{campo('observacao', 'Observação')}</div>
      {!atual && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <BotaoFoto texto={foto ? '📷 Trocar foto' : '📷 Tirar foto do equipamento'} onFoto={setFoto} />
          {foto && <><img src={URL.createObjectURL(foto)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} /><button type="button" className="botao-sec" onClick={() => setFoto(null)}>Remover</button></>}
        </div>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="botao" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        <button className="botao-sec" type="button" style={{ height: 52 }} onClick={fechar}>Cancelar</button>
      </div>
    </form>
  )
}

// ---------- Ficha do equipamento ----------
type UsoEstoque = { id: number; quantidade: number; valor_unit: number | null; lancado_em: string; chamado_id: number | null; ti_produtos: { nome: string; categoria: string | null; marca: string | null; modelo: string | null; custo_medio: number | null } | null }
const DESP_TIPO: Record<string, string> = { peca: 'Peça', servico: 'Serviço', suprimento: 'Suprimento', outro: 'Outro' }
function Ficha({ e, equips, abrir, filiais, setores, nomeFilial, nomeSetor, gerenciar, voltar, recarregar }: {
  e: Equip; equips: Equip[]; abrir: (p: string) => void; filiais: Filial[]; setores: Setor[]; nomeFilial: Record<number, string>; nomeSetor: Record<number, string>; gerenciar: boolean; voltar: () => void; recarregar: () => void
}) {
  const { nivel, simulando, usuario } = useAuth()
  const master = usuario?.papel === 'master' && !simulando
  const navigate = useNavigate()
  const podeChamado = nivel('ti') !== 'sem_acesso'
  const podeDespesa = gerenciar || nivel('ti') === 'gerenciar'
  const [movs, setMovs] = useState<Mov[]>([])
  const [despesas, setDespesas] = useState<Despesa[]>([])
  const [chamados, setChamados] = useState<ChamadoEq[]>([])
  const [usados, setUsados] = useState<UsoEstoque[]>([])
  const [qr, setQr] = useState('')
  const [modo, setModo] = useState<'' | 'editar' | 'mover' | 'despesa' | 'excluir'>('')

  async function carregar() {
    const [m, d, c] = await Promise.all([
      supabase.from('ti_movimentacoes').select('*').eq('equipamento_id', e.id).order('feito_em', { ascending: false }),
      supabase.from('ti_despesas').select('*').eq('equipamento_id', e.id).order('data', { ascending: false }),
      supabase.from('chamados').select('id, titulo, status, prioridade, criado_em').eq('equipamento_id', e.id).order('criado_em', { ascending: false }),
    ])
    const chs = (c.data as ChamadoEq[]) ?? []
    setMovs((m.data as Mov[]) ?? []); setDespesas((d.data as Despesa[]) ?? []); setChamados(chs)
    // itens do Estoque TI usados nos chamados deste equipamento (toner, peças…)
    if (chs.length === 0) { setUsados([]); return }
    const u = await supabase.from('ti_produto_movs').select('id, quantidade, valor_unit, lancado_em, chamado_id, ti_produtos(nome, categoria, marca, modelo, custo_medio)')
      .eq('tipo', 'saida').in('chamado_id', chs.map((x) => x.id)).order('lancado_em', { ascending: false })
    setUsados((u.data as unknown as UsoEstoque[]) ?? [])
  }
  useEffect(() => { carregar(); QRCode.toDataURL(urlEquip(e.codigo_publico), { margin: 1, width: 220 }).then(setQr) }, [e.id])

  const valorUso = (u: UsoEstoque) => Number(u.quantidade) * Number(u.valor_unit ?? u.ti_produtos?.custo_medio ?? 0)
  const despManut = despesas.filter((d) => d.tipo !== 'suprimento'), despSupr = despesas.filter((d) => d.tipo === 'suprimento')
  const usoManut = usados.filter((u) => !ehSuprimento(u.ti_produtos)), usoSupr = usados.filter((u) => ehSuprimento(u.ti_produtos))
  const total = despManut.reduce((s, d) => s + Number(d.valor), 0) + usoManut.reduce((s, u) => s + valorUso(u), 0)
  const totalSupr = despSupr.reduce((s, d) => s + Number(d.valor), 0) + usoSupr.reduce((s, u) => s + valorUso(u), 0)
  const totalDesp = despesas.reduce((s, d) => s + Number(d.valor), 0)
  const pct = e.compra_valor ? (total / Number(e.compra_valor)) * 100 : null
  const garantiaOk = e.garantia_ate && e.garantia_ate >= hojeISO()
  const local = (f: number | null, s: number | null) => `${f ? nomeFilial[f] ?? `filial ${f}` : '—'}${s ? ` · ${nomeSetor[s] ?? ''}` : ''}`

  return (
    <>
      <header className="cabecalho">
        <span><button type="button" onClick={voltar} style={{ background: 'none', border: 0, padding: 0, color: 'var(--acento-texto)', font: 'inherit', cursor: 'pointer' }}>Patrimônio São Luiz</button> › plaqueta {e.plaqueta}</span>
        <h1>{TIPOS[e.tipo]?.icone} {[e.marca, e.modelo].filter(Boolean).join(' ') || TIPOS[e.tipo]?.nome} <em>· {e.plaqueta}</em></h1>
      </header>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {podeChamado && e.situacao !== 'baixado' && <button type="button" className="botao" onClick={() => navigate(`/area/ti?novo=1&eq=${e.id}`)}>🛠️ Abrir chamado</button>}
        {gerenciar && <button type="button" className="botao-sec" onClick={() => setModo(modo === 'editar' ? '' : 'editar')}>Editar</button>}
        {gerenciar && e.situacao !== 'mobilizado' && <button type="button" className="botao-sec" onClick={() => setModo(modo === 'mover' ? '' : 'mover')}>Mover / situação</button>}
        {master && <button type="button" className="botao-sec botao-perigo" onClick={() => setModo('excluir')}>🗑️ Excluir</button>}
        {podeDespesa && <button type="button" className="botao-sec" onClick={() => setModo(modo === 'despesa' ? '' : 'despesa')}>+ Despesa</button>}
      </div>
      {modo === 'editar' && <Janela fechar={() => setModo('')} rotulo="Editar equipamento" largura={900}><FormEquip equips={equips} filiais={filiais} setores={setores} atual={e} fechar={() => setModo('')} salvo={() => { setModo(''); recarregar() }} /></Janela>}
      {modo === 'excluir' && <Janela fechar={() => setModo('')} rotulo="Excluir equipamento" largura={620}><ExcluirEquip e={e} perifericos={equips.filter((x) => x.ligado_a === e.id).length} chamados={chamados.length} fechar={() => setModo('')} feito={() => { setModo(''); recarregar(); voltar() }} /></Janela>}
      {modo === 'mover' && <Janela fechar={() => setModo('')} rotulo="Mover ou mudar situação" largura={760}><Mover e={e} perifericos={equips.filter((x) => x.ligado_a === e.id).length} filiais={filiais} setores={setores} simulando={simulando} fechar={() => setModo('')} feito={() => { setModo(''); recarregar(); carregar() }} /></Janela>}
      {modo === 'despesa' && <Janela fechar={() => setModo('')} rotulo="Nova despesa" largura={760}><NovaDespesa e={e} chamados={chamados} simulando={simulando} fechar={() => setModo('')} feito={() => { setModo(''); carregar() }} /></Janela>}

      {e.terceiro_id && <NoTerceiro e={e} gerenciar={gerenciar} simulando={simulando} feito={() => { recarregar(); carregar() }} />}
      <div className="cartao"><GaleriaFotos equipamento={e.id} podeEnviar={gerenciar} /></div>
      <LigacaoFicha e={e} equips={equips} gerenciar={gerenciar} simulando={simulando} gastoProprio={total + totalSupr} nomeFilial={nomeFilial} nomeSetor={nomeSetor} abrir={abrir} feito={() => { recarregar(); carregar() }} />
      <PecasFicha equipamento={e.id} gerenciar={gerenciar} />
      {e.situacao === 'mobilizado' && <CoberturaFicha id={e.id} chamado={e.mobilizado_chamado_id} desde={e.mobilizado_em} origem={local(e.origem_filial_id, e.origem_setor_id)} onMudou={() => { recarregar(); carregar() }} />}

      <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <div className={`cartao linha-tom ${SITUACAO[e.situacao]?.tom ?? ''}`} style={{ display: 'grid', gap: 6 }}>
          <span className="tom-texto" style={{ fontSize: 16 }}>{SITUACAO[e.situacao]?.nome}</span>
          <span><strong>Local:</strong> {local(e.filial_id, e.setor_id)}</span>
          <span><strong>Tipo:</strong> {TIPOS[e.tipo]?.nome}</span>
          {e.numero_serie && <span><strong>Série:</strong> {e.numero_serie}</span>}
          {e.ip && <span><strong>IP:</strong> {e.ip}</span>}
          {e.mac && <span><strong>MAC:</strong> {e.mac}</span>}
          {e.inmetro_selo && <span><strong>INMETRO:</strong> {e.inmetro_selo}</span>}
          {e.inmetro_validade && <span><strong>Verificação INMETRO até:</strong> {new Date(e.inmetro_validade + 'T12:00').toLocaleDateString('pt-BR')}{e.inmetro_validade < new Date().toISOString().slice(0, 10) ? <span style={{ color: 'var(--alerta)' }}> · ⚠️ vencida</span> : ''}</span>}
          {e.responsavel && <span><strong>Responsável:</strong> {e.responsavel}</span>}
          {e.descricao && <span><strong>Descrição:</strong> {e.descricao}</span>}
          {e.observacao && <span className="kpi-nota">{e.observacao}</span>}
        </div>
        <div className="cartao" style={{ gap: 6 }}>
          <span className="kpi-rotulo">Compra</span>
          <span className="kpi-valor" style={{ fontSize: 24 }}>{e.compra_valor != null ? brl(Number(e.compra_valor)) : '—'}</span>
          <span className="kpi-nota">{dataBR(e.compra_data)}{e.compra_nota ? ` · NF ${e.compra_nota}` : ''}{e.fornecedor ? ` · ${e.fornecedor}` : ''}</span>
          <span className={garantiaOk ? 'tom-texto tom-ok' : 'kpi-nota'}>{e.garantia_ate ? (garantiaOk ? `✔ Na garantia até ${dataBR(e.garantia_ate)}` : `Garantia vencida em ${dataBR(e.garantia_ate)}`) : 'Garantia não informada'}</span>
        </div>
        <div className={`cartao ${pct != null && pct >= 50 ? 'linha-tom tom-recusa' : ''}`} style={{ display: 'grid', gap: 6 }}>
          <span className="kpi-rotulo">Gasto com manutenção</span>
          <span className="kpi-valor" style={{ fontSize: 24 }}>{brl(total)}</span>
          <span className="kpi-nota">peças e serviços · {despManut.length + usoManut.length} lançamento(s) · {chamados.length} chamado(s)</span>
          {pct != null && <span className={pct >= 50 ? 'tom-texto' : 'kpi-nota'}>{pct.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% do valor de compra{pct >= 50 ? ' · avalie trocar em vez de consertar' : ''}</span>}
        </div>
        <div className="cartao" style={{ display: 'grid', gap: 6 }}>
          <span className="kpi-rotulo">Gasto com suprimentos</span>
          <span className="kpi-valor" style={{ fontSize: 24 }}>{brl(totalSupr)}</span>
          <span className="kpi-nota">toner, cartucho, papel… · {despSupr.length + usoSupr.length} lançamento(s)</span>
          <span className="kpi-nota">Não entra no gasto com manutenção</span>
        </div>
        {qr && (
          <div className="cartao" style={{ alignItems: 'center', gap: 6 }}>
            <img src={qr} alt={`QR Code da plaqueta ${e.plaqueta}`} style={{ width: 132, height: 132, borderRadius: 8, background: '#fff', padding: 4 }} />
            <span className="kpi-nota">Lendo este QR com o celular abre esta ficha</span>
          </div>
        )}
      </section>

      <section className="cartao" style={{ gap: 8 }}>
        <h3>Chamados</h3>
        {chamados.length === 0 ? <p className="kpi-nota">Nenhum chamado deste equipamento.</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {chamados.map((c) => (
              <li key={c.id} className={`linha-tom ${['resolvido', 'cancelado'].includes(c.status) ? 'tom-ok' : 'tom-espera'}`}>
                <strong>#{c.id}</strong><span style={{ flex: 1 }}>{c.titulo}</span>
                <span className="tom-texto">{STATUS_CH[c.status] ?? c.status}</span><span className="kpi-nota">{quando(c.criado_em)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao" style={{ gap: 8 }}>
        <h3>Despesas · {brl(totalDesp)}</h3>
        {despesas.length === 0 ? <p className="kpi-nota">Nenhuma despesa lançada.</p> : (
          <div className="tabela-box"><table>
            <thead><tr><th>Data</th><th>O quê</th><th>Tipo</th><th>Valor</th><th>Chamado</th><th>Lançado por</th></tr></thead>
            <tbody>{despesas.map((d) => (
              <tr key={d.id}><td>{dataBR(d.data)}</td><td style={{ whiteSpace: 'normal' }}>{d.descricao}{d.fornecedor ? ` · ${d.fornecedor}` : ''}{d.nota ? ` · NF ${d.nota}` : ''}</td>
                <td>{DESP_TIPO[d.tipo] ?? 'Outro'}</td><td><strong>{brl(Number(d.valor))}</strong></td>
                <td>{d.chamado_id ? `#${d.chamado_id}` : '—'}</td><td>{(d.lancado_nome ?? '—').split(' ')[0]}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {usados.length > 0 && (
        <section className="cartao" style={{ gap: 8 }}>
          <h3>Itens do Estoque TI usados · {brl(usados.reduce((t, u) => t + valorUso(u), 0))}</h3>
          <div className="tabela-box"><table>
            <thead><tr><th>Data</th><th>Item</th><th>Conta como</th><th>Qtd.</th><th>Valor</th><th>Chamado</th></tr></thead>
            <tbody>{usados.map((u) => (
              <tr key={u.id}><td>{dataBR(u.lancado_em.slice(0, 10))}</td>
                <td style={{ whiteSpace: 'normal' }}>{u.ti_produtos?.nome ?? '—'}{u.ti_produtos?.marca || u.ti_produtos?.modelo ? ` · ${[u.ti_produtos?.marca, u.ti_produtos?.modelo].filter(Boolean).join(' ')}` : ''}</td>
                <td>{ehSuprimento(u.ti_produtos) ? 'Suprimento' : 'Manutenção'}</td>
                <td>{Number(u.quantidade).toLocaleString('pt-BR')}</td><td><strong>{brl(valorUso(u))}</strong></td>
                <td>{u.chamado_id ? `#${u.chamado_id}` : '—'}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      <section className="cartao" style={{ gap: 8 }}>
        <h3>Histórico</h3>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
          {movs.map((m) => (
            <li key={m.id} className="linha-tom">
              <span style={{ flex: '1 1 260px' }}>
                {m.tipo === 'cadastro' ? <>Cadastrado em <strong>{local(m.para_filial, m.para_setor)}</strong></>
                  : m.tipo === 'movimentacao' ? <>Movido de <strong>{local(m.de_filial, m.de_setor)}</strong> para <strong>{local(m.para_filial, m.para_setor)}</strong></>
                  : m.tipo === 'vinculo' ? <>🔌 <strong>{m.motivo}</strong></>
                  : <>Situação: <strong>{SITUACAO[m.situacao ?? '']?.nome ?? m.situacao}</strong></>}
                {m.motivo && m.tipo !== 'vinculo' ? <span className="kpi-nota"> · {m.motivo}</span> : null}
              </span>
              <span className="kpi-nota">{(m.feito_nome ?? '—').split(' ')[0]} · {quando(m.feito_em)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

// ---------- Escolher equipamento com detalhes (evita ligar no errado) ----------
function EscolherEquip({ id, opcoes, valor, onChange, nomeFilial, nomeSetor, filialPreferida, setorPreferido, tipoPreferido, rotulo, permitirNenhum }: {
  id: string; opcoes: Equip[]; valor: string; onChange: (v: string) => void; nomeFilial: Record<number, string>; nomeSetor: Record<number, string>
  filialPreferida?: number | null; setorPreferido?: number | null; tipoPreferido?: string; rotulo: string; permitirNenhum?: string
}) {
  const [busca, setBusca] = useState('')
  const [tipo, setTipo] = useState('')
  const [soLoja, setSoLoja] = useState(filialPreferida != null)
  const sel = opcoes.find((x) => String(x.id) === valor)
  const tipos = [...new Set(opcoes.map((x) => x.tipo))].sort((a, b) => (TIPOS[a]?.nome ?? a).localeCompare(TIPOS[b]?.nome ?? b))
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = norm(busca.trim())
  const vis = opcoes.filter((x) => (!soLoja || filialPreferida == null || x.filial_id === filialPreferida) && (!tipo || x.tipo === tipo)
    && (!q || norm([x.plaqueta, x.marca, x.modelo, x.numero_serie, x.responsavel, x.ip, x.descricao, x.observacao, TIPOS[x.tipo]?.nome, nomeSetor[x.setor_id ?? -1], nomeFilial[x.filial_id]].filter(Boolean).join(' ')).includes(q)))
    .sort((a, b) => Number(String(b.id) === valor) - Number(String(a.id) === valor)
      || Number(b.setor_id === setorPreferido && setorPreferido != null) - Number(a.setor_id === setorPreferido && setorPreferido != null)
      || Number(b.tipo === tipoPreferido) - Number(a.tipo === tipoPreferido) || a.plaqueta.localeCompare(b.plaqueta))
  const detalhe = (x: Equip) => (
    <>
      <span className="esc-linha1"><span aria-hidden="true">{TIPOS[x.tipo]?.icone ?? '📦'}</span> <strong>{x.plaqueta}</strong> · {TIPOS[x.tipo]?.nome ?? x.tipo}</span>
      <span className="esc-linha2">{[x.marca, x.modelo].filter(Boolean).join(' ') || <em className="kpi-nota">sem marca/modelo</em>}</span>
      <span className="kpi-nota">📍 {nomeFilial[x.filial_id] ?? '—'} · {x.setor_id ? nomeSetor[x.setor_id] ?? 'setor ?' : 'sem setor'} · {SITUACAO[x.situacao]?.nome ?? x.situacao}{x.responsavel ? ` · 👤 ${x.responsavel}` : ''}</span>
      {(x.numero_serie || x.ip || x.descricao) && <span className="kpi-nota">{[x.numero_serie && `série ${x.numero_serie}`, x.ip && `IP ${x.ip}`, x.descricao].filter(Boolean).join(' · ')}</span>}
    </>
  )
  return (
    <div className="esc-equip">
      <span className="esc-rotulo" id={`${id}-rot`}>{rotulo}</span>
      {sel && <div className="esc-escolhido" aria-live="polite"><span className="kpi-nota">Escolhido:</span>{detalhe(sel)}</div>}
      <div className="esc-filtros">
        <input aria-label="Buscar" placeholder="Buscar: plaqueta, modelo, série, responsável, setor…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {tipos.map((t) => <option key={t} value={t}>{TIPOS[t]?.icone} {TIPOS[t]?.nome ?? t}</option>)}
        </select>
        {filialPreferida != null && <label className="esc-check"><input type="checkbox" checked={soLoja} onChange={(e) => setSoLoja(e.target.checked)} /> Só desta loja</label>}
      </div>
      <div className="esc-lista" role="radiogroup" aria-labelledby={`${id}-rot`}>
        {permitirNenhum && (
          <label className={`esc-opcao${valor === '' ? ' sel' : ''}`}><input type="radio" name={id} checked={valor === ''} onChange={() => onChange('')} /><span className="esc-txt"><strong>{permitirNenhum}</strong></span></label>
        )}
        {vis.length === 0 && <p className="kpi-nota" style={{ margin: 8 }}>Nada encontrado{soLoja ? ' nesta loja — desmarque "Só desta loja"' : ''}.</p>}
        {vis.slice(0, 80).map((x) => (
          <label key={x.id} className={`esc-opcao${String(x.id) === valor ? ' sel' : ''}`}>
            <input type="radio" name={id} checked={String(x.id) === valor} onChange={() => onChange(String(x.id))} />
            <span className="esc-txt">{detalhe(x)}</span>
          </label>
        ))}
        {vis.length > 80 && <p className="kpi-nota" style={{ margin: 8 }}>Mostrando 80 de {vis.length}. Use a busca para achar.</p>}
      </div>
    </div>
  )
}

// ---------- Excluir equipamento (só master; fica no registro de excluídos com o motivo) ----------
function ExcluirEquip({ e, perifericos, chamados, fechar, feito }: { e: Equip; perifericos: number; chamados: number; fechar: () => void; feito: () => void }) {
  const [motivo, setMotivo] = useState('')
  const [confirma, setConfirma] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  async function excluir(ev: FormEvent) {
    ev.preventDefault()
    if (motivo.trim().length < 5) { setErro('Escreva o motivo da exclusão (mínimo 5 letras).'); return }
    if (confirma.trim() !== e.plaqueta) { setErro(`Digite a plaqueta ${e.plaqueta} para confirmar.`); return }
    setSalvando(true); setErro('')
    const { error } = await supabase.rpc('ti_excluir_equipamento', { p_id: e.id, p_motivo: motivo.trim() })
    setSalvando(false)
    if (error) { setErro(error.message || 'Não foi possível excluir.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={excluir} noValidate>
      <h3>🗑️ Excluir {rotuloEq(e)}</h3>
      <div className="aviso aviso-erro" style={{ display: 'grid', gap: 4 }}>
        <strong>O equipamento sai do patrimônio.</strong>
        <span>Ficha, histórico, despesas, peças, fotos e agenda saem junto, mas uma cópia completa fica no <strong>registro de excluídos</strong> com o motivo.</span>
        {chamados > 0 && <span>{chamados} chamado(s) continuam existindo, só sem o equipamento ligado.</span>}
        {perifericos > 0 && <span>{perifericos} periférico(s) serão desligados (continuam no patrimônio).</span>}
        <span>Se excluir por engano, dá para usar o ↩ Desfazer.</span>
      </div>
      <div className="campo"><label htmlFor="ex-mot">Motivo da exclusão</label>
        <textarea id="ex-mot" rows={3} placeholder="Ex.: cadastrado em duplicidade; plaqueta errada; equipamento de teste" value={motivo} onChange={(x) => { setMotivo(x.target.value); setErro('') }} /></div>
      <div className="campo"><label htmlFor="ex-conf">Para confirmar, digite a plaqueta {e.plaqueta}</label>
        <input id="ex-conf" autoComplete="off" value={confirma} onChange={(x) => { setConfirma(x.target.value); setErro('') }} /></div>
      <p className="kpi-nota" style={{ margin: 0 }}>Equipamento que quebrou ou foi descartado normalmente vai para "Mover / situação → Baixado" ou Lixo eletrônico. Excluir é para cadastro errado.</p>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao botao-perigo-cheio" type="submit" disabled={salvando}>{salvando ? 'Excluindo…' : 'Excluir equipamento'}</button><button className="botao-sec" type="button" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

// ---------- Registro de excluídos ----------
interface Excluido { id: number; plaqueta: string; tipo: string | null; descricao: string | null; filial_id: number | null; motivo: string; excluido_nome: string | null; excluido_em: string; dados: { chamados?: number[] } }
function Excluidos({ nomeFilial, fechar }: { nomeFilial: Record<number, string>; fechar: () => void }) {
  const [lista, setLista] = useState<Excluido[] | null>(null)
  useEffect(() => {
    supabase.from('ti_equip_excluidos').select('id, plaqueta, tipo, descricao, filial_id, motivo, excluido_nome, excluido_em, dados').order('excluido_em', { ascending: false })
      .then(({ data }) => setLista((data as Excluido[]) ?? []))
  }, [])
  return (
    <section className="cartao" style={{ gap: 10 }}>
      <h3 style={{ margin: 0 }}>🗑️ Equipamentos excluídos</h3>
      {lista === null ? <span className="kpi-nota">Carregando…</span> : lista.length === 0 ? <span className="kpi-nota">Nenhum equipamento excluído.</span> : (
        <div className="tabela-box"><table>
          <thead><tr><th>Quando</th><th>Equipamento</th><th>Loja</th><th>Motivo</th><th>Quem</th></tr></thead>
          <tbody>{lista.map((x) => (
            <tr key={x.id}>
              <td>{new Date(x.excluido_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
              <td style={{ whiteSpace: 'normal' }}><strong>{x.plaqueta}</strong> · {TIPOS[x.tipo ?? '']?.nome ?? x.tipo}{x.descricao ? ` · ${x.descricao}` : ''}
                {(x.dados?.chamados?.length ?? 0) > 0 && <span className="kpi-nota"><br />chamados: {x.dados.chamados!.map((c) => `#${c}`).join(', ')}</span>}</td>
              <td>{x.filial_id ? nomeFilial[x.filial_id] ?? x.filial_id : '—'}</td>
              <td style={{ whiteSpace: 'normal' }}>{x.motivo}</td>
              <td>{x.excluido_nome ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <div><button type="button" className="botao-sec" onClick={fechar}>Fechar</button></div>
    </section>
  )
}

// ---------- Periféricos: equipamento ligado a outro (impressora, leitor, balança → PDV) ----------
function LigacaoFicha({ e, equips, gerenciar, simulando, gastoProprio, nomeFilial, nomeSetor, abrir, feito }: {
  e: Equip; equips: Equip[]; gerenciar: boolean; simulando: boolean; gastoProprio: number; nomeFilial: Record<number, string>; nomeSetor: Record<number, string>; abrir: (p: string) => void; feito: () => void
}) {
  const filhos = equips.filter((x) => x.ligado_a === e.id)
  const pai = e.ligado_a ? equips.find((x) => x.id === e.ligado_a) : undefined
  const anterior = !e.ligado_a && e.ligado_anterior ? equips.find((x) => x.id === e.ligado_anterior) : undefined
  const [gastos, setGastos] = useState<Record<number, number>>({})
  const [janela, setJanela] = useState<'' | 'ligar' | number>('')
  const [escolha, setEscolha] = useState('')
  const [motivo, setMotivo] = useState('')
  const [levar, setLevar] = useState(true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const chaveFilhos = filhos.map((x) => x.id).join(',')

  // gasto de cada periférico (despesas + itens do estoque usados nos chamados dele)
  useEffect(() => {
    if (!filhos.length) { setGastos({}); return }
    const ids = filhos.map((x) => x.id)
    ;(async () => {
      const [d, c] = await Promise.all([
        supabase.from('ti_despesas').select('equipamento_id, valor').in('equipamento_id', ids),
        supabase.from('chamados').select('id, equipamento_id').in('equipamento_id', ids),
      ])
      const g: Record<number, number> = Object.fromEntries(ids.map((i) => [i, 0]))
      for (const x of (d.data as { equipamento_id: number; valor: number }[]) ?? []) g[x.equipamento_id] += Number(x.valor)
      const chs = (c.data as { id: number; equipamento_id: number }[]) ?? []
      if (chs.length) {
        const u = await supabase.from('ti_produto_movs').select('quantidade, valor_unit, chamado_id, ti_produtos(custo_medio)').eq('tipo', 'saida').in('chamado_id', chs.map((x) => x.id))
        for (const m of (u.data as unknown as { quantidade: number; valor_unit: number | null; chamado_id: number; ti_produtos: { custo_medio: number | null } | null }[]) ?? []) {
          const eq = chs.find((x) => x.id === m.chamado_id)?.equipamento_id
          if (eq != null) g[eq] += Number(m.quantidade) * Number(m.valor_unit ?? m.ti_produtos?.custo_medio ?? 0)
        }
      }
      setGastos(g)
    })()
  }, [chaveFilhos]) // eslint-disable-line react-hooks/exhaustive-deps

  const abrirJanela = (j: '' | 'ligar' | number) => { setJanela(j); setEscolha(''); setMotivo(''); setErro(''); setLevar(true) }
  async function rodar(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return false }
    setSalvando(true); setErro('')
    const { error } = await fn()
    setSalvando(false)
    if (error) { setErro(error.message || 'Não foi possível salvar.'); return false }
    abrirJanela(''); feito(); return true
  }
  const desligar = (id: number, rot: string) => { if (window.confirm(`Desligar ${rot} deste equipamento?`)) rodar(() => supabase.rpc('ti_ligar_equipamento', { p_id: id, p_pai: null })) }

  // equipamentos que podem virar periférico deste (não ligados a nada e sem periféricos próprios)
  const livres = equips.filter((x) => x.id !== e.id && !x.ligado_a && x.situacao !== 'baixado' && !equips.some((y) => y.ligado_a === x.id))
    .sort((a, b) => Number(b.filial_id === e.filial_id) - Number(a.filial_id === e.filial_id) || a.plaqueta.localeCompare(b.plaqueta))
  const trocando = typeof janela === 'number' ? filhos.find((x) => x.id === janela) : undefined
  const reservas = trocando ? equips.filter((x) => x.id !== trocando.id && x.id !== e.id && !x.ligado_a && ['reserva', 'em_uso'].includes(x.situacao) && !equips.some((y) => y.ligado_a === x.id))
    .sort((a, b) => Number(b.tipo === trocando.tipo) - Number(a.tipo === trocando.tipo) || Number(b.situacao === 'reserva') - Number(a.situacao === 'reserva') || a.plaqueta.localeCompare(b.plaqueta)) : []
  const gastoFilhos = filhos.reduce((t, x) => t + (gastos[x.id] ?? 0), 0)

  // este equipamento É um periférico
  if (pai || anterior) return (
    <section className="cartao linha-tom" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 22 }} aria-hidden="true">🔌</span>
      {pai ? (
        <span style={{ flex: 1 }}>Periférico de <button type="button" className="link-linha" onClick={() => abrir(pai.plaqueta)}><strong>{rotuloEq(pai)}</strong></button> <span className="kpi-nota">· {nomeFilial[pai.filial_id] ?? ''}</span></span>
      ) : anterior ? (
        <span style={{ flex: 1 }}>Estava ligado a <button type="button" className="link-linha" onClick={() => abrir(anterior.plaqueta)}><strong>{rotuloEq(anterior)}</strong></button> <span className="kpi-nota">· foi desligado ou trocado por outro</span></span>
      ) : null}
      {gerenciar && pai && <button type="button" className="botao-sec" disabled={salvando} onClick={() => desligar(e.id, `a plaqueta ${e.plaqueta}`)}>Desligar</button>}
      {gerenciar && anterior && !anterior.ligado_a && <button type="button" className="botao-sec" disabled={salvando} onClick={() => rodar(() => supabase.rpc('ti_ligar_equipamento', { p_id: e.id, p_pai: anterior.id, p_levar_local: true }))}>↩ Voltar para {TIPOS[anterior.tipo]?.nome ?? 'lá'} {anterior.plaqueta}</button>}
      {erro && <div className="aviso aviso-erro" role="alert" style={{ flexBasis: '100%' }}>{erro}</div>}
    </section>
  )
  if (!gerenciar && filhos.length === 0) return null

  return (
    <section className="cartao" style={{ gap: 10 }}>
      <div className="cartao-topo">
        <h3 style={{ margin: 0 }}>🔌 Periféricos ligados{filhos.length ? ` · ${filhos.length}` : ''}</h3>
        {gerenciar && <button type="button" className="botao-sec" onClick={() => abrirJanela('ligar')}>+ Ligar periférico</button>}
      </div>
      {filhos.length === 0 ? <p className="kpi-nota" style={{ margin: 0 }}>Nenhum periférico ligado. Ex.: impressora, leitor e balança do PDV — cada um continua com ficha, chamados e despesas próprios.</p> : (
        <>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {filhos.map((x) => (
              <li key={x.id} className={`linha-tom ${SITUACAO[x.situacao]?.tom ?? ''}`} style={{ flexWrap: 'wrap' }}>
                <button type="button" className="link-linha" style={{ flex: '1 1 240px', textAlign: 'left' }} onClick={() => abrir(x.plaqueta)}>
                  <strong>{rotuloEq(x)}</strong><br /><span className="tom-texto">{SITUACAO[x.situacao]?.nome}{x.situacao === 'manutencao' ? ' 🔧' : ''}</span>
                </button>
                <span className="kpi-nota">Gasto: <strong>{brl(gastos[x.id] ?? 0)}</strong></span>
                {gerenciar && <button type="button" className="botao-sec" onClick={() => abrirJanela(x.id)}>⇄ Trocar por reserva</button>}
                {gerenciar && <button type="button" className="botao-sec" disabled={salvando} onClick={() => desligar(x.id, `a plaqueta ${x.plaqueta}`)}>Desligar</button>}
              </li>
            ))}
          </ul>
          <div className="ml-kpis">
            <div><span>Gasto deste equipamento</span><b>{brl(gastoProprio)}</b></div>
            <div><span>Gasto dos periféricos</span><b>{brl(gastoFilhos)}</b></div>
            <div><span>Gasto do conjunto</span><b>{brl(gastoProprio + gastoFilhos)}</b></div>
          </div>
        </>
      )}
      {erro && !janela && <div className="aviso aviso-erro" role="alert">{erro}</div>}

      {janela === 'ligar' && (
        <Janela fechar={() => abrirJanela('')} rotulo="Ligar periférico" largura={820}>
          <form className="cartao form" noValidate onSubmit={(ev) => { ev.preventDefault(); if (!escolha) { setErro('Escolha o equipamento.'); return } rodar(() => supabase.rpc('ti_ligar_equipamento', { p_id: Number(escolha), p_pai: e.id, p_levar_local: levar })) }}>
            <h3>🔌 Ligar periférico a {e.plaqueta}</h3>
            <EscolherEquip id="lg-eq" rotulo="Qual equipamento vai ser periférico (já cadastrado no patrimônio)?" opcoes={livres} valor={escolha} onChange={(v) => { setEscolha(v); setErro('') }}
              nomeFilial={nomeFilial} nomeSetor={nomeSetor} filialPreferida={e.filial_id} setorPreferido={e.setor_id} />
            {escolha && <p className="aviso" style={{ margin: 0 }}>Vai ligar <strong>{rotuloEq(livres.find((x) => String(x.id) === escolha)!)}</strong> ao <strong>{rotuloEq(e)}</strong>.</p>}
            <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={levar} onChange={(x) => setLevar(x.target.checked)} /> Trazer para a mesma loja e setor deste equipamento</label>
            <p className="kpi-nota" style={{ margin: 0 }}>Não achou? Cadastre o periférico em "+ Adicionar equipamento" e escolha este equipamento no campo "Ligado a".</p>
            {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
            <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Ligar'}</button><button className="botao-sec" type="button" style={{ height: 52 }} onClick={() => abrirJanela('')}>Cancelar</button></div>
          </form>
        </Janela>
      )}
      {trocando && (
        <Janela fechar={() => abrirJanela('')} rotulo="Trocar por reserva" largura={820}>
          <form className="cartao form" noValidate onSubmit={(ev) => { ev.preventDefault(); if (!escolha) { setErro('Escolha o equipamento que vai entrar no lugar.'); return } rodar(() => supabase.rpc('ti_trocar_periferico', { p_atual: trocando.id, p_reserva: Number(escolha), p_motivo: motivo })) }}>
            <h3>⇄ Trocar {rotuloEq(trocando)}</h3>
            <p className="kpi-nota" style={{ margin: 0 }}>O que entrar fica ligado a {e.plaqueta}, na mesma loja e setor, como "Em uso". O atual é desligado e fica marcado como "estava em {e.plaqueta}" — dá para voltar depois pela ficha dele.</p>
            <EscolherEquip id="tr-eq" rotulo="O que entra no lugar?" opcoes={reservas} valor={escolha} onChange={(v) => { setEscolha(v); setErro('') }}
              nomeFilial={nomeFilial} nomeSetor={nomeSetor} tipoPreferido={trocando.tipo} />
            <div className="campo"><label htmlFor="tr-mot">Motivo (opcional)</label><input id="tr-mot" placeholder="Ex.: impressora foi para o conserto" value={motivo} onChange={(x) => setMotivo(x.target.value)} /></div>
            {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
            <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit" disabled={salvando}>{salvando ? 'Salvando…' : 'Trocar'}</button><button className="botao-sec" type="button" style={{ height: 52 }} onClick={() => abrirJanela('')}>Cancelar</button></div>
          </form>
        </Janela>
      )}
    </section>
  )
}

function Mover({ e, perifericos, filiais, setores, simulando, fechar, feito }: { e: Equip; perifericos: number; filiais: Filial[]; setores: Setor[]; simulando: boolean; fechar: () => void; feito: () => void }) {
  const [filial, setFilial] = useState(String(e.filial_id))
  const [setor, setSetor] = useState(e.setor_id ? String(e.setor_id) : '')
  const [situacao, setSituacao] = useState(e.situacao)
  const [motivo, setMotivo] = useState('')
  const [terceiro, setTerceiro] = useState(e.terceiro_id ? String(e.terceiro_id) : '')
  const [levar, setLevar] = useState(true)
  const { tecnicos } = useTecnicos()
  const [erro, setErro] = useState('')
  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (motivo.trim().length < 3) { setErro('Escreva o motivo (fica no histórico).'); return }
    const p_terceiro = situacao === 'manutencao' && terceiro && Number(terceiro) !== e.terceiro_id ? Number(terceiro) : null
    const { error } = await supabase.rpc('ti_mover_equipamento', { p_id: e.id, p_filial: Number(filial), p_setor: setor ? Number(setor) : null, p_situacao: situacao, p_motivo: motivo, p_terceiro, p_levar_perifericos: perifericos > 0 && levar })
    if (error) { setErro('Não foi possível salvar.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <h3>Mover / mudar situação</h3>
      <div className="form-linha">
        <div className="campo"><label htmlFor="mv-f">Filial</label><select id="mv-f" value={filial} onChange={(x) => setFilial(x.target.value)}>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}</select></div>
        <div className="campo"><label htmlFor="mv-s">Setor</label><select id="mv-s" value={setor} onChange={(x) => setSetor(x.target.value)}><option value="">Sem setor</option>{setores.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
        <div className="campo"><label htmlFor="mv-sit">Situação</label><select id="mv-sit" value={situacao} onChange={(x) => setSituacao(x.target.value)}>{Object.entries(SITUACAO).filter(([k]) => k !== 'mobilizado' || situacao === 'mobilizado').map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></div>
      </div>
      {situacao === 'manutencao' && (
        <div className="campo"><label htmlFor="mv-t">Enviado para (terceiro)</label>
          <select id="mv-t" value={terceiro} onChange={(x) => setTerceiro(x.target.value)}>
            <option value="">Conserto interno (não saiu)</option>
            {tecnicos.filter((t) => t.tipo === 'terceiro' && (t.ativo || String(t.id) === terceiro)).map((t) => <option key={t.id} value={t.id}>{nomeTecnico(t)}{t.especialidade ? ` (${t.especialidade})` : ''}</option>)}
          </select>
        </div>
      )}
      <div className="campo"><label htmlFor="mv-m">Motivo</label><input id="mv-m" placeholder="Ex.: levado para conserto; trocado de caixa; quebrado sem conserto" value={motivo} onChange={(x) => setMotivo(x.target.value)} /></div>
      {perifericos > 0 && (Number(filial) !== e.filial_id || (setor ? Number(setor) : null) !== e.setor_id) && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={levar} onChange={(x) => setLevar(x.target.checked)} /> Levar os {perifericos} periférico(s) ligados junto para o novo local</label>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit">Salvar</button><button className="botao-sec" type="button" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

function NovaDespesa({ e, chamados, simulando, fechar, feito }: { e: Equip; chamados: ChamadoEq[]; simulando: boolean; fechar: () => void; feito: () => void }) {
  const [d, setD] = useState({ data: hojeISO(), tipo: 'peca', descricao: '', valor: '', fornecedor: '', nota: '', chamado_id: chamados[0] && !['resolvido', 'cancelado'].includes(chamados[0].status) ? String(chamados[0].id) : '' })
  const [erro, setErro] = useState('')
  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const v = numeroBR(d.valor)
    if (d.descricao.trim().length < 2) { setErro('Descreva a despesa.'); return }
    if (Number.isNaN(v) || v < 0) { setErro('Valor inválido.'); return }
    const { error } = await supabase.from('ti_despesas').insert({ equipamento_id: e.id, data: d.data, tipo: d.tipo, descricao: d.descricao.trim(), valor: v, fornecedor: d.fornecedor.trim() || null, nota: d.nota.trim() || null, chamado_id: d.chamado_id ? Number(d.chamado_id) : null })
    if (error) { setErro('Não foi possível salvar.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <h3>Nova despesa</h3>
      <div className="form-linha">
        <div className="campo curto"><label htmlFor="dp-d">Data</label><input id="dp-d" type="date" value={d.data} onChange={(x) => setD({ ...d, data: x.target.value })} /></div>
        <div className="campo curto"><label htmlFor="dp-t">Tipo</label><select id="dp-t" value={d.tipo} onChange={(x) => setD({ ...d, tipo: x.target.value })}><option value="peca">Peça</option><option value="servico">Serviço</option><option value="suprimento">Suprimento (toner, cartucho…)</option><option value="outro">Outro</option></select></div>
        <div className="campo"><label htmlFor="dp-desc">O quê</label><input id="dp-desc" placeholder="Ex.: Fonte 400W, troca de cabeça de impressão" value={d.descricao} onChange={(x) => setD({ ...d, descricao: x.target.value })} /></div>
        <div className="campo curto"><label htmlFor="dp-v">Valor (R$)</label><input id="dp-v" inputMode="decimal" value={d.valor} onChange={(x) => setD({ ...d, valor: x.target.value })} /></div>
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="dp-f">Fornecedor (opcional)</label><input id="dp-f" value={d.fornecedor} onChange={(x) => setD({ ...d, fornecedor: x.target.value })} /></div>
        <div className="campo curto"><label htmlFor="dp-n">NF (opcional)</label><input id="dp-n" value={d.nota} onChange={(x) => setD({ ...d, nota: x.target.value })} /></div>
        <div className="campo"><label htmlFor="dp-c">Chamado</label><select id="dp-c" value={d.chamado_id} onChange={(x) => setD({ ...d, chamado_id: x.target.value })}><option value="">Nenhum</option>{chamados.map((c) => <option key={c.id} value={c.id}>#{c.id} · {c.titulo}</option>)}</select></div>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit">Salvar</button><button className="botao-sec" type="button" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

// ---------- Importar planilha ----------
const COLUNAS = ['plaqueta', 'tipo', 'marca', 'modelo', 'serie', 'filial', 'setor', 'responsavel', 'data_compra', 'valor', 'nf', 'fornecedor', 'garantia_ate', 'descricao', 'observacao']
const ALIAS: Record<string, string> = {
  plaqueta: 'plaqueta', patrimonio: 'plaqueta', 'n patrimonio': 'plaqueta', 'numero patrimonio': 'plaqueta', etiqueta: 'plaqueta',
  tipo: 'tipo', equipamento: 'tipo', marca: 'marca', fabricante: 'marca', modelo: 'modelo', serie: 'serie', 'numero de serie': 'serie', 'n serie': 'serie', 'n de serie': 'serie',
  filial: 'filial', loja: 'filial', setor: 'setor', departamento: 'setor', responsavel: 'responsavel', usuario: 'responsavel',
  data_compra: 'data_compra', 'data compra': 'data_compra', 'data da compra': 'data_compra', compra: 'data_compra', valor: 'valor', 'valor compra': 'valor', 'valor de compra': 'valor',
  nf: 'nf', nota: 'nf', 'nota fiscal': 'nf', fornecedor: 'fornecedor', garantia: 'garantia_ate', garantia_ate: 'garantia_ate', 'garantia ate': 'garantia_ate',
  descricao: 'descricao', observacao: 'observacao', obs: 'observacao',
}
const TIPO_ALIAS: [RegExp, string][] = [
  [/note|laptop/, 'notebook'], [/monit/, 'monitor'], [/etiq|zebra|argox/, 'impressora_etiqueta'], [/impress|printer|multifunc/, 'impressora'],
  [/pdv|caixa|check/, 'pdv'], [/balan/, 'balanca'], [/colet/, 'coletor'], [/celul|smartph/, 'celular'], [/tablet/, 'tablet'], [/camer|cftv/, 'camera'],
  [/dvr|nvr/, 'dvr'], [/rotead|wifi|wi-fi|access/, 'roteador'], [/switch/, 'switch'], [/nobreak|ups/, 'nobreak'], [/servid/, 'servidor'],
  [/rel[oó]gio|ponto|rep\b|henry|control ?id/, 'relogio_ponto'], [/leitor|scanner/, 'leitor'], [/comput|desktop|cpu|pc\b/, 'computador'],
]
interface LinhaImp { n: number; dados: Record<string, unknown> | null; erros: string[]; plaqueta: string; resumo: string }

function textoCelula(v: unknown): string {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v).trim()
}
function dataCelula(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = textoCelula(v)
  if (!s) return null
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : 'invalida'
}
function lerCsv(texto: string): string[][] {
  const sep = (texto.split('\n')[0].match(/;/g)?.length ?? 0) >= (texto.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const linhas: string[][] = []
  let campo = '', linha: string[] = [], aspas = false
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++ } else if (c === '"') aspas = false; else campo += c }
    else if (c === '"') aspas = true
    else if (c === sep) { linha.push(campo); campo = '' }
    else if (c === '\n') { linha.push(campo.replace(/\r$/, '')); linhas.push(linha); linha = []; campo = '' }
    else campo += c
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha) }
  return linhas.filter((l) => l.some((x) => x.trim()))
}

function Importar({ filiais, setores, existentes, recarregar }: { filiais: Filial[]; setores: Setor[]; existentes: Set<string>; recarregar: () => void }) {
  const { simulando } = useAuth()
  const [linhas, setLinhas] = useState<LinhaImp[]>([])
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)

  function baixarModelo() {
    const csv = `${COLUNAS.join(';')}\n000123;Computador;Dell;Optiplex 3080;ABC123;10;Escritório;Maria;15/03/2024;3500,00;12345;Dell;15/03/2027;i5 8GB SSD 240;\n000124;Impressora;Epson;L3250;X9Y8Z7;18;Frente de caixa;;;;;;;;caixa 2\n`
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = 'modelo-patrimonio-ti.csv'; a.click(); URL.revokeObjectURL(url)
  }

  async function abrir(arquivo: File | undefined) {
    if (!arquivo) return
    setMsg(null)
    let tabela: unknown[][]
    try {
      tabela = /\.xlsx$/i.test(arquivo.name) ? (await readSheet(arquivo)) as unknown[][] : lerCsv(await arquivo.text())
    } catch {
      setMsg({ tipo: 'erro', texto: 'Não consegui ler o arquivo. Use .xlsx ou .csv.' }); return
    }
    if (tabela.length < 2) { setMsg({ tipo: 'erro', texto: 'A planilha está vazia.' }); return }
    const cab = tabela[0].map((h) => ALIAS[semAcento(textoCelula(h)).replace(/[º°.]/g, '').replace(/\s+/g, ' ')] ?? '')
    if (!cab.includes('plaqueta')) { setMsg({ tipo: 'erro', texto: 'Não achei a coluna "plaqueta" no cabeçalho. Baixe o modelo para ver os nomes das colunas.' }); return }
    const vistas = new Set<string>()
    const res: LinhaImp[] = tabela.slice(1).map((l, i) => {
      const v: Record<string, unknown> = {}
      cab.forEach((c, j) => { if (c) v[c] = l[j] })
      const erros: string[] = []
      const plaqueta = textoCelula(v.plaqueta).toUpperCase()
      if (!plaqueta) erros.push('sem plaqueta')
      else if (existentes.has(plaqueta)) erros.push('já cadastrada')
      else if (vistas.has(plaqueta)) erros.push('repetida na planilha')
      vistas.add(plaqueta)
      const tTipo = semAcento(textoCelula(v.tipo))
      const tipo = TIPOS[tTipo] ? tTipo : TIPO_ALIAS.find(([r]) => r.test(tTipo))?.[1] ?? 'outro'
      const tFil = semAcento(textoCelula(v.filial))
      const filial = filiais.find((f) => f.codigo === tFil.padStart(2, '0') || f.codigo === tFil || semAcento(f.nome) === tFil)
      if (!filial) erros.push(`filial "${textoCelula(v.filial)}" não encontrada`)
      const tSet = semAcento(textoCelula(v.setor))
      const setor = tSet ? setores.find((s) => semAcento(s.nome) === tSet) : undefined
      if (tSet && !setor) erros.push(`setor "${textoCelula(v.setor)}" não existe (cadastre em Setores)`)
      const compra = dataCelula(v.data_compra), garantia = dataCelula(v.garantia_ate)
      if (compra === 'invalida') erros.push('data de compra inválida')
      if (garantia === 'invalida') erros.push('garantia inválida')
      const valorTxt = textoCelula(v.valor)
      const valor = valorTxt ? (typeof v.valor === 'number' ? v.valor : numeroBR(valorTxt)) : null
      if (valor != null && Number.isNaN(valor)) erros.push('valor inválido')
      const dados = erros.length ? null : {
        plaqueta, tipo, marca: textoCelula(v.marca) || null, modelo: textoCelula(v.modelo) || null, numero_serie: textoCelula(v.serie) || null,
        filial_id: filial!.id, setor_id: setor?.id ?? null, responsavel: textoCelula(v.responsavel) || null, compra_data: compra, compra_valor: valor,
        compra_nota: textoCelula(v.nf) || null, fornecedor: textoCelula(v.fornecedor) || null, garantia_ate: garantia,
        descricao: textoCelula(v.descricao) || null, observacao: textoCelula(v.observacao) || null,
      }
      return { n: i + 2, dados, erros, plaqueta, resumo: `${TIPOS[tipo].nome} · ${[textoCelula(v.marca), textoCelula(v.modelo)].filter(Boolean).join(' ')} · ${filial ? filial.codigo : '?'}${setor ? ` · ${setor.nome}` : ''}` }
    })
    setLinhas(res)
  }

  async function importar() {
    if (simulando) { setMsg({ tipo: 'erro', texto: 'Modo "Ver como": nada é gravado.' }); return }
    const validas = linhas.filter((l) => l.dados).map((l) => l.dados!)
    setEnviando(true)
    for (let i = 0; i < validas.length; i += 200) {
      const { error } = await supabase.from('ti_equipamentos').insert(validas.slice(i, i + 200))
      if (error) { setEnviando(false); setMsg({ tipo: 'erro', texto: `Parou na linha ${i + 2}: ${error.code === '23505' ? 'plaqueta já cadastrada' : 'erro ao salvar'}. As anteriores foram importadas.` }); recarregar(); return }
    }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'patrimonio', p_acao: 'importou_equipamentos', p_detalhes: { quantidade: validas.length } })
    setEnviando(false)
    setMsg({ tipo: 'ok', texto: `${validas.length} equipamento(s) importados.` })
    setLinhas([])
    recarregar()
  }

  const validas = linhas.filter((l) => l.dados).length
  return (
    <>
      <div className="cartao" style={{ gap: 10 }}>
        <h3>Importar equipamentos de uma planilha</h3>
        <p>Use Excel (.xlsx) ou CSV. A primeira linha é o cabeçalho; só a <strong>plaqueta</strong> e a <strong>filial</strong> (código, ex.: 10) são obrigatórias. Nada é gravado antes de você conferir.</p>
        <p className="kpi-nota">Colunas: {COLUNAS.join(', ')}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="botao-sec" onClick={baixarModelo}>Baixar modelo</button>
          <label className="botao" style={{ cursor: 'pointer' }}>Escolher planilha
            <input type="file" accept=".xlsx,.csv,text/csv" className="sr-only" onChange={(e) => { abrir(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>
      </div>
      {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
      {linhas.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="botao" disabled={enviando || validas === 0} onClick={importar}>{enviando ? 'Importando…' : `Importar ${validas} equipamento(s)`}</button>
            <span className="kpi-nota">{linhas.length - validas} linha(s) com problema ficam de fora</span>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {linhas.map((l) => (
              <li key={l.n} className={`linha-tom ${l.erros.length ? 'tom-recusa' : 'tom-ok'}`}>
                <span className="kpi-nota">linha {l.n}</span><strong>{l.plaqueta || '—'}</strong><span style={{ flex: 1 }}>{l.resumo}</span>
                <span className="tom-texto">{l.erros.length ? l.erros.join(' · ') : '✔ pronto'}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

// ---------- Etiquetas com QR ----------
function Etiquetas({ equips, filiais, setores, nomeFilial, nomeSetor }: { equips: Equip[]; filiais: Filial[]; setores: Setor[]; nomeFilial: Record<number, string>; nomeSetor: Record<number, string> }) {
  const [filial, setFilial] = useState('')
  const [setor, setSetor] = useState('')
  const [marcados, setMarcados] = useState<Set<number>>(new Set())
  const [qrs, setQrs] = useState<Record<number, string>>({})
  const lista = equips.filter((e) => e.situacao !== 'baixado' && (!filial || e.filial_id === Number(filial)) && (!setor || e.setor_id === Number(setor)))
  const escolhidos = equips.filter((e) => marcados.has(e.id))

  useEffect(() => {
    Promise.all(escolhidos.filter((e) => !qrs[e.id]).map(async (e) => [e.id, await QRCode.toDataURL(urlEquip(e.codigo_publico), { margin: 0, width: 300 })] as const))
      .then((novos) => { if (novos.length) setQrs((q) => ({ ...q, ...Object.fromEntries(novos) })) })
  }, [marcados])

  const alternar = (id: number) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <>
      <div className="cartao nao-imprimir" style={{ gap: 10 }}>
        <h3>Etiquetas com QR Code</h3>
        <p>Marque os equipamentos e toque em Imprimir. Cada etiqueta tem o QR, a plaqueta e o local (50 × 30 mm; cabe em folha A4 ou impressora de etiqueta).</p>
        <div className="form-linha">
          <div className="campo"><label htmlFor="et-f">Filial</label><select id="et-f" value={filial} onChange={(e) => setFilial(e.target.value)}><option value="">Todas</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}</select></div>
          <div className="campo"><label htmlFor="et-s">Setor</label><select id="et-s" value={setor} onChange={(e) => setSetor(e.target.value)}><option value="">Todos</option>{setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="botao-sec" onClick={() => setMarcados(new Set(lista.map((e) => e.id)))}>Marcar os {lista.length} da lista</button>
          <button type="button" className="botao-sec" onClick={() => setMarcados(new Set())}>Desmarcar</button>
          <button type="button" className="botao" disabled={escolhidos.length === 0} onClick={() => window.print()}>Imprimir {escolhidos.length} etiqueta(s)</button>
        </div>
        <div style={{ display: 'grid', gap: 4, maxHeight: 280, overflowY: 'auto' }}>
          {lista.map((e) => (
            <label key={e.id} className="checkbox" style={{ height: 36 }}>
              <input type="checkbox" checked={marcados.has(e.id)} onChange={() => alternar(e.id)} /> {e.plaqueta} · {TIPOS[e.tipo]?.nome} {[e.marca, e.modelo].filter(Boolean).join(' ')}
            </label>
          ))}
        </div>
      </div>
      <div className="etiquetas-impressao">
        {escolhidos.map((e) => (
          <div key={e.id} className="etiqueta-qr">
            {qrs[e.id] && <img src={qrs[e.id]} alt="" />}
            <div>
              <span className="etiqueta-titulo">TI · São Luiz</span>
              <strong>{e.plaqueta}</strong>
              <span>{TIPOS[e.tipo]?.nome}</span>
              <span>{(nomeFilial[e.filial_id] ?? '').split(' · ')[0]}{e.setor_id ? ` · ${nomeSetor[e.setor_id]}` : ''}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

// ---------- Setores e pessoas ----------
interface Pessoa { id: string; nome_completo: string; papel: Papel | null }
function Setores({ setores, recarregar }: { setores: Setor[]; recarregar: () => void }) {
  const { real, simulando } = useAuth()
  const souMaster = real?.papel === 'master'
  const [novo, setNovo] = useState('')
  const [erro, setErro] = useState('')
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [ligacoes, setLigacoes] = useState<Record<string, Set<number>>>({})
  const [ok, setOk] = useState('')

  useEffect(() => {
    if (!souMaster) return
    Promise.all([
      supabase.from('usuarios').select('id, nome_completo, papel').eq('status', 'ativo').order('nome_completo'),
      supabase.from('usuario_setores').select('usuario_id, setor_id'),
    ]).then(([u, l]) => {
      setPessoas(((u.data as Pessoa[]) ?? []).filter((p) => !['master', 'diretor', 'gestor', 'gerente_loja', 'ti'].includes(p.papel ?? '')))
      const m: Record<string, Set<number>> = {}
      for (const x of (l.data as { usuario_id: string; setor_id: number }[]) ?? []) (m[x.usuario_id] ??= new Set()).add(Number(x.setor_id))
      setLigacoes(m)
    })
  }, [souMaster])

  async function criar(e: FormEvent) {
    e.preventDefault()
    if (simulando) return
    setErro('')
    if (novo.trim().length < 2) { setErro('Informe o nome do setor.'); return }
    const { error } = await supabase.from('setores').insert({ nome: novo.trim() })
    if (error) { setErro(error.code === '23505' ? 'Esse setor já existe.' : 'Não foi possível criar.'); return }
    setNovo(''); recarregar()
  }
  async function renomear(s: Setor) {
    const nome = window.prompt('Novo nome do setor:', s.nome)
    if (!nome || nome.trim() === s.nome || simulando) return
    const { error } = await supabase.from('setores').update({ nome: nome.trim() }).eq('id', s.id)
    if (error) { setErro('Não foi possível renomear.'); return }
    recarregar()
  }
  async function alternarAtivo(s: Setor) {
    if (simulando) return
    await supabase.from('setores').update({ ativo: !s.ativo }).eq('id', s.id); recarregar()
  }
  async function alternarPessoa(p: Pessoa, setor: number) {
    if (simulando) return
    const atual = new Set(ligacoes[p.id] ?? [])
    if (atual.has(setor)) atual.delete(setor); else atual.add(setor)
    const { error } = await supabase.rpc('definir_setores', { p_usuario: p.id, p_setores: [...atual] })
    if (error) { setErro('Não foi possível salvar.'); return }
    setLigacoes({ ...ligacoes, [p.id]: atual })
    setOk(`${p.nome_completo.split(' ')[0]}: setores atualizados.`)
  }

  return (
    <>
      <form className="cartao form" onSubmit={criar} noValidate>
        <h3>Setores</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {setores.map((s) => (
            <span key={s.id} className={`etiqueta ${s.ativo ? 'ativo' : 'inativa'}`} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {s.nome}
              <button type="button" onClick={() => renomear(s)} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit', font: 'inherit', textDecoration: 'underline' }}>renomear</button>
              <button type="button" onClick={() => alternarAtivo(s)} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit', font: 'inherit', textDecoration: 'underline' }}>{s.ativo ? 'desativar' : 'ativar'}</button>
            </span>
          ))}
        </div>
        <div className="form-linha">
          <div className="campo"><label htmlFor="st-n">Novo setor</label><input id="st-n" value={novo} onChange={(e) => setNovo(e.target.value)} /></div>
          <button className="botao" type="submit" style={{ alignSelf: 'flex-end' }}>Adicionar</button>
        </div>
        {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      </form>

      {souMaster && (
        <section className="cartao" style={{ gap: 10 }}>
          <h3>Quem vê o quê</h3>
          <p>Equipe de TI, diretoria, gestor e gerente já veem todos os setores das suas filiais. Para as outras pessoas, marque os setores delas: elas passam a ver os equipamentos e os chamados desses setores (precisam ter acesso "Ver" no Patrimônio São Luiz).</p>
          {ok && <div className="aviso aviso-ok" role="status">{ok}</div>}
          {pessoas.length === 0 ? <p className="kpi-nota">Nenhuma pessoa para configurar.</p> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {pessoas.map((p) => (
                <li key={p.id} className="linha-tom" style={{ alignItems: 'flex-start' }}>
                  <span style={{ flex: '1 1 200px' }}><strong>{p.nome_completo}</strong><br /><span className="kpi-nota">{p.papel ? NOME_PAPEL[p.papel] : '—'}</span></span>
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: '3 1 300px' }}>
                    {setores.filter((s) => s.ativo).map((s) => (
                      <button key={s.id} type="button" className={`nivel-btn${ligacoes[p.id]?.has(s.id) ? ' ativo' : ''}`} onClick={() => alternarPessoa(p, s.id)}>{s.nome}</button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}

function NoTerceiro({ e, gerenciar, simulando, feito }: { e: Equip; gerenciar: boolean; simulando: boolean; feito: () => void }) {
  const { tecnicos } = useTecnicos()
  const t = tecnicos.find((x) => x.id === e.terceiro_id)
  const dias = e.terceiro_desde ? Math.max(0, Math.floor((Date.now() - new Date(e.terceiro_desde).getTime()) / 86400000)) : 0
  async function retornou() {
    if (simulando) { window.alert('Modo "Ver como": nada é gravado.'); return }
    if (!window.confirm('O equipamento voltou do terceiro? Ele volta para "Em uso".')) return
    const { error } = await supabase.rpc('ti_mover_equipamento', { p_id: e.id, p_filial: e.filial_id, p_setor: e.setor_id, p_situacao: 'em_uso', p_motivo: `Retornou de ${nomeTecnico(t)}` })
    if (error) { window.alert('Não foi possível salvar.'); return }
    feito()
  }
  return (
    <div className="linha-tom tom-espera" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 22 }}>🔧</span>
      <span style={{ flex: 1, minWidth: 180 }}><strong>Em {nomeTecnico(t)}</strong>{e.terceiro_desde ? ` desde ${new Date(e.terceiro_desde).toLocaleDateString('pt-BR')}` : ''} · há {dias} dia(s)
        {t?.telefone && <><br /><span className="kpi-nota">Contato: {t.telefone}</span></>}</span>
      {gerenciar && <button type="button" className="botao-sec" onClick={retornou}>↩️ Retornou</button>}
    </div>
  )
}

// Estoque TI: reservas / retaguarda (sempre no setor TI), o que está emprestado e o que está em conserto
function EstoqueTI({ equips, nomeFilial, carregando, abrir, gerenciar, filiais, setores, recarregar }: { equips: Equip[]; nomeFilial: Record<number, string>; carregando: boolean; abrir: (p: string) => void; gerenciar: boolean; filiais: Filial[]; setores: Setor[]; recarregar: () => void }) {
  const [novo, setNovo] = useState(false)
  const [xml, setXml] = useState(false)
  const [parte, setParte] = useState<'produtos' | 'reservas'>('produtos')
  const reservas = equips.filter((e) => e.situacao === 'reserva')
  const mobil = equips.filter((e) => e.situacao === 'mobilizado')
  const conserto = equips.filter((e) => e.situacao === 'manutencao')
  const porTipo = Object.entries(reservas.reduce<Record<string, Equip[]>>((a, e) => { (a[e.tipo] ??= []).push(e); return a }, {})).sort((a, b) => b[1].length - a[1].length)
  const item = (e: Equip, extra: string) => (
    <li key={e.id}>
      <button type="button" onClick={() => abrir(e.plaqueta)} className={`linha-tom ${SITUACAO[e.situacao]?.tom ?? ''}`} style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'var(--texto)', cursor: 'pointer' }}>
        <span style={{ fontSize: 26 }} aria-hidden="true">{TIPOS[e.tipo]?.icone ?? '📦'}</span>
        <span style={{ display: 'grid', gap: 2, minWidth: 0 }}><strong>{e.plaqueta} · {[e.marca, e.modelo].filter(Boolean).join(' ') || TIPOS[e.tipo]?.nome}</strong><span className="kpi-nota">{extra}</span></span>
      </button>
    </li>
  )
  const lista = { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' } as const
  if (carregando) return <p className="kpi-nota">Carregando…</p>
  const seletor = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Estoque TI">
      <button type="button" className={`nivel-btn${parte === 'produtos' ? ' ativo' : ''}`} onClick={() => setParte('produtos')}>🧰 Produtos (peças e consumíveis)</button>
      <button type="button" className={`nivel-btn${parte === 'reservas' ? ' ativo' : ''}`} onClick={() => setParte('reservas')}>🖨️ Equipamentos reserva ({reservas.length})</button>
    </div>
  )
  if (parte === 'produtos') return <>{seletor}<ProdutosTI gerenciar={gerenciar} /></>
  return (
    <>
      {seletor}
      <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Disponível no TI</span><span className="kpi-valor">{reservas.length}</span><span className="kpi-nota">reservas / retaguarda</span></div>
        <div className="cartao"><span className="kpi-rotulo">Mobilizado</span><span className="kpi-valor">{mobil.length}</span><span className="kpi-nota">cobrindo chamados</span></div>
        <div className="cartao"><span className="kpi-rotulo">Em conserto</span><span className="kpi-valor">{conserto.length}</span><span className="kpi-nota">interno ou terceiros</span></div>
      </section>
      {gerenciar && !novo && !xml && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="botao" onClick={() => setNovo(true)}>+ Cadastrar equipamento reserva</button>
        <button type="button" className="botao-sec" onClick={() => setXml(true)}>📄 Reservas pelo XML da NF</button>
      </div>}
      {xml && <Janela fechar={() => setXml(false)} rotulo="Entrada pelo XML da NF" largura={1000}><EntradaXmlTI equips={equips} filiais={filiais} setores={setores} reserva fechar={() => setXml(false)} feito={() => { setXml(false); recarregar() }} /></Janela>}
      {novo && <Janela fechar={() => setNovo(false)} rotulo="Novo produto no Estoque TI" largura={900}><FormEquip filiais={filiais} setores={setores} reserva fechar={() => setNovo(false)} salvo={(p) => { setNovo(false); recarregar(); abrir(p) }} /></Janela>}
      <p className="acessos-nota" style={{ margin: 0 }}>Todo equipamento marcado como <strong>Reserva</strong> fica no setor TI e aparece aqui. Para mandar uma reserva cobrir outra filial, use <strong>🔁 Mobilizar reserva</strong> dentro do chamado.</p>
      {porTipo.length === 0 ? <p className="kpi-nota">Nenhuma reserva no Estoque TI.</p> : porTipo.map(([tipo, itens]) => (
        <section key={tipo} style={{ display: 'grid', gap: 8 }}>
          <h2 className="grupo-titulo" style={{ margin: '8px 0 0' }}>{TIPOS[tipo]?.icone} {TIPOS[tipo]?.nome ?? tipo} <span className="kpi-nota">· {itens.length} disponível(is)</span></h2>
          <ul style={lista}>{itens.map((e) => item(e, `guardado em ${nomeFilial[e.filial_id] ?? '—'}`))}</ul>
        </section>
      ))}
      {mobil.length > 0 && <section style={{ display: 'grid', gap: 8 }}><h2 className="grupo-titulo" style={{ margin: '8px 0 0' }}>🔁 Mobilizados agora</h2>
        <ul style={lista}>{mobil.map((e) => item(e, `em ${nomeFilial[e.filial_id] ?? '—'}${e.mobilizado_chamado_id ? ` · chamado #${e.mobilizado_chamado_id}` : ''}`))}</ul></section>}
      {conserto.length > 0 && <section style={{ display: 'grid', gap: 8 }}><h2 className="grupo-titulo" style={{ margin: '8px 0 0' }}>🔧 Em conserto</h2>
        <ul style={lista}>{conserto.map((e) => item(e, `${nomeFilial[e.filial_id] ?? '—'}${e.terceiro_id ? ' · com terceiro' : ' · conserto interno'}`))}</ul></section>}
    </>
  )
}

// Entrada no Estoque TI pelo XML da NF-e: cada unidade vira um equipamento de reserva no setor TI
interface LinhaXml { n: number; incluir: boolean; tipo: string; descricao: string; codigo: string; valorUnit: number; plaquetas: string[]; series: string[] }
const palpiteTipo = (d: string) => TIPO_ALIAS.find(([r]) => r.test(semAcento(d)))?.[1] ?? 'outro'

function EntradaXmlTI({ equips, filiais, setores, reserva, filialPadrao, fechar, feito }: { equips: Equip[]; filiais: Filial[]; setores: Setor[]; reserva?: boolean; filialPadrao?: number; fechar: () => void; feito: () => void }) {
  const [setor, setSetor] = useState('')
  const { simulando } = useAuth()
  const [nota, setNota] = useState<NotaLida | null>(null)
  const [linhas, setLinhas] = useState<LinhaXml[]>([])
  const [filial, setFilial] = useState(filialPadrao ? String(filialPadrao) : filiais[0] ? String(filiais[0].id) : '')
  const [garantia, setGarantia] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function abrirArquivo(arq: File | undefined) {
    if (!arq) return
    setErro('')
    try {
      const n = lerNFe(await arq.text())
      if (!n.itens.length) throw new Error()
      setNota(n)
      setLinhas(n.itens.map((it) => {
        const qtd = Math.max(1, Math.round(it.quantidade))
        return {
          n: it.n, incluir: true, tipo: palpiteTipo(it.descricao), descricao: it.descricao, codigo: it.codigo,
          valorUnit: Math.round((it.valorTotal / qtd) * 100) / 100,
          plaquetas: Array.from({ length: qtd }, (_, k) => `NF${n.numero}-${it.n}${qtd > 1 ? `-${k + 1}` : ''}`),
          series: Array.from({ length: qtd }, () => ''),
        }
      }))
    } catch { setErro('Não consegui ler esse arquivo. Envie o XML da NF-e (o arquivo .xml que vem com a nota).') }
  }
  const muda = (i: number, d: Partial<LinhaXml>) => setLinhas((ls) => ls.map((l, k) => (k === i ? { ...l, ...d } : l)))
  const existentes = new Set(equips.map((e) => e.plaqueta.toUpperCase()))
  const jaLancada = nota && equips.some((e) => e.compra_nota === nota.numero && e.fornecedor === nota.emitente.nome)
  const total = linhas.filter((l) => l.incluir).reduce((t, l) => t + l.plaquetas.length, 0)

  async function salvar() {
    if (!nota) return
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!filial) { setErro('Escolha a filial onde fica guardado.'); return }
    const usadas = new Set<string>()
    const rows = []
    for (const l of linhas.filter((x) => x.incluir)) {
      for (let k = 0; k < l.plaquetas.length; k++) {
        const pl = l.plaquetas[k].trim()
        if (!pl) { setErro(`Item ${l.n}: preencha todas as plaquetas.`); return }
        if (existentes.has(pl.toUpperCase()) || usadas.has(pl.toUpperCase())) { setErro(`A plaqueta ${pl} já existe.`); return }
        usadas.add(pl.toUpperCase())
        rows.push({
          plaqueta: pl, tipo: l.tipo, modelo: l.descricao.slice(0, 120), numero_serie: l.series[k].trim() || null,
          descricao: `Cód. fornecedor ${l.codigo}`, filial_id: Number(filial), situacao: reserva ? 'reserva' : 'em_uso', setor_id: !reserva && setor ? Number(setor) : null,
          compra_data: nota.emissao || null, compra_valor: l.valorUnit || null, compra_nota: nota.numero,
          fornecedor: nota.emitente.nome || null, garantia_ate: garantia || null,
        })
      }
    }
    if (!rows.length) { setErro('Marque pelo menos um item.'); return }
    setSalvando(true)
    const { error } = await supabase.from('ti_equipamentos').insert(rows)
    setSalvando(false)
    if (error) { setErro('Não foi possível salvar. Confira as plaquetas e tente de novo.'); return }
    feito()
  }

  return (
    <div className="cartao form">
      <h3>📄 {reserva ? 'Equipamentos reserva pelo XML da NF' : 'Equipamentos da loja pelo XML da NF'}</h3>
      {!nota ? (
        <div className="campo"><label htmlFor="xml-ti">Arquivo XML da NF-e</label><input id="xml-ti" type="file" accept=".xml,text/xml" onChange={(e) => abrirArquivo(e.target.files?.[0])} /></div>
      ) : (
        <>
          <div className="linha-tom">NF {nota.numero}{nota.serie ? `/${nota.serie}` : ''} · {nota.emitente.nome} · emitida em {nota.emissao.split('-').reverse().join('/')} · {nota.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</div>
          {jaLancada && <div className="aviso aviso-erro">⚠️ Já existem equipamentos com esta NF e este fornecedor. Confira para não lançar duas vezes.</div>}
          <div className="form-linha">
            {!reserva && <div className="campo"><label htmlFor="xml-set">Setor</label><select id="xml-set" value={setor} onChange={(e) => setSetor(e.target.value)}><option value="">Sem setor</option>{setores.filter((x) => x.ativo).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></div>}
            <div className="campo"><label htmlFor="xml-fil">{reserva ? 'Filial onde fica guardado' : 'Filial'}</label><select id="xml-fil" value={filial} onChange={(e) => setFilial(e.target.value)}>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}</select></div>
            <div className="campo"><label htmlFor="xml-gar">Garantia até (opcional)</label><input id="xml-gar" type="date" value={garantia} onChange={(e) => setGarantia(e.target.value)} /></div>
          </div>
          {linhas.map((l, i) => (
            <div key={l.n} className={`linha-tom ${l.incluir ? 'tom-ok' : ''}`} style={{ display: 'grid', gap: 8, opacity: l.incluir ? 1 : 0.55 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={l.incluir} onChange={(e) => muda(i, { incluir: e.target.checked })} />
                <strong>{l.descricao}</strong> <span className="kpi-nota">· {l.plaquetas.length} un · {l.valorUnit.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} cada</span>
              </label>
              {l.incluir && (
                <>
                  <div className="campo curto"><label htmlFor={`xt-${i}`}>Tipo</label>
                    <select id={`xt-${i}`} value={l.tipo} onChange={(e) => muda(i, { tipo: e.target.value })}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v.icone} {v.nome}</option>)}</select></div>
                  {l.plaquetas.map((p, k) => (
                    <div key={k} className="form-linha">
                      <div className="campo"><label htmlFor={`xp-${i}-${k}`}>Plaqueta {l.plaquetas.length > 1 ? k + 1 : ''}</label>
                        <input id={`xp-${i}-${k}`} value={p} onChange={(e) => muda(i, { plaquetas: l.plaquetas.map((x, j) => (j === k ? e.target.value : x)) })} /></div>
                      <div className="campo"><label htmlFor={`xs-${i}-${k}`}>Nº de série (opcional)</label>
                        <input id={`xs-${i}-${k}`} value={l.series[k]} onChange={(e) => muda(i, { series: l.series.map((x, j) => (j === k ? e.target.value : x)) })} /></div>
                    </div>
                  ))}
                </>
              )}
            </div>
          ))}
          <span className="kpi-nota">A plaqueta vem sugerida (NF-item); troque pela plaquinha real se já tiver. Desmarque o que não é equipamento (cabos, frete, etc.).</span>
        </>
      )}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        {nota && <button type="button" className="botao" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : reserva ? `Adicionar ${total} ao Estoque TI` : `Adicionar ${total} equipamento(s)`}</button>}
        <button type="button" className="botao-sec" style={{ height: 52 }} onClick={fechar}>Cancelar</button>
      </div>
    </div>
  )
}

// Transferir equipamento entre lojas/setores (fica no histórico)
function Transferir({ equips, filiais, setores, nomeFilial, fechar, feito }: { equips: Equip[]; filiais: Filial[]; setores: Setor[]; nomeFilial: Record<number, string>; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const [eq, setEq] = useState('')
  const [filial, setFilial] = useState('')
  const [setor, setSetor] = useState('')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const lista = equips.filter((e) => !['mobilizado', 'baixado'].includes(e.situacao))
  const atual = lista.find((e) => String(e.id) === eq)
  async function salvar(ev: FormEvent) {
    ev.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!atual || !filial) { setErro('Escolha o equipamento e a loja de destino.'); return }
    if (motivo.trim().length < 3) { setErro('Escreva o motivo (fica no histórico).'); return }
    const { error } = await supabase.rpc('ti_mover_equipamento', { p_id: atual.id, p_filial: Number(filial), p_setor: setor ? Number(setor) : null, p_situacao: atual.situacao, p_motivo: `Transferido: ${motivo.trim()}` })
    if (error) { setErro('Não foi possível transferir.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate>
      <h3>⇄ Transferir equipamento</h3>
      <div className="campo"><label htmlFor="tr-eq">Equipamento</label>
        <select id="tr-eq" value={eq} onChange={(e) => setEq(e.target.value)}><option value="">{lista.length ? 'Escolha…' : 'Nenhum equipamento nesta lista'}</option>
          {lista.map((e) => <option key={e.id} value={e.id}>{TIPOS[e.tipo]?.icone} {e.plaqueta} · {[e.marca, e.modelo].filter(Boolean).join(' ') || TIPOS[e.tipo]?.nome} · {nomeFilial[e.filial_id]}</option>)}</select></div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="tr-f">Para a loja</label><select id="tr-f" value={filial} onChange={(e) => setFilial(e.target.value)}><option value="">Escolha…</option>{filiais.filter((f) => !atual || f.id !== atual.filial_id).map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}</select></div>
        <div className="campo"><label htmlFor="tr-s">Setor</label><select id="tr-s" value={setor} onChange={(e) => setSetor(e.target.value)}><option value="">Sem setor</option>{setores.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></div>
      </div>
      <div className="campo"><label htmlFor="tr-m">Motivo</label><input id="tr-m" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: loja nova; troca entre caixas; remanejamento" /></div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit">Transferir</button><button type="button" className="botao-sec" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}
