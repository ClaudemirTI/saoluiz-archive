import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import QuadroChamados from '../ti/QuadroChamados'
import Janela from '../components/Janela'
import { TIPOS } from './Patrimonio'
import { ReservaNoChamado } from '../ti/Mobilizacao'
import { AtendimentoChamado } from '../ti/Tecnicos'
import { ProdutosNoChamado } from '../ti/EstoqueProdutos'
import { GaleriaFotos } from '../ti/Fotos'
import { ImprimirChamado } from '../ti/ImprimirChamado'
import { FinalizarChamado } from '../ti/FinalizarChamado'
import { TrocarPeca } from '../ti/Componentes'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { DashChamados } from '../ti/DashChamados'

interface Chamado {
  id: number
  titulo: string
  descricao: string
  categoria: string
  prioridade: string
  status: string
  filial_id: number | null
  solicitante_id: string
  responsavel_id: string | null
  criado_em: string
  atualizado_em: string
  equipamento_id: number | null
  setor_id: number | null
  tecnico_id: number | null
  aprovacao: string | null
  aprovacao_motivo: string | null
  solucao?: string | null
  custo?: number | null
  custo_tipo?: string | null
  nf_numero?: string | null
  nf_fornecedor?: string | null
  nf_path?: string | null
}
interface EquipResumo { id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null; filial_id?: number; setor_id?: number | null; responsavel?: string | null }
interface Setor { id: number; nome: string; ativo: boolean }
const nomeEquip = (e?: EquipResumo) => (e ? `${e.plaqueta} · ${[e.marca, e.modelo].filter(Boolean).join(' ') || e.tipo}` : '')
interface Mensagem { id: number; autor_id: string; texto: string; criado_em: string }
interface Filial { id: number; codigo: string; nome: string; cidade: string }

const CATEGORIAS: Record<string, string> = {
  computador: 'Computador', impressora: 'Impressora', sistema: 'Sistema', internet: 'Internet / rede',
  coletor: 'Coletor', balanca: 'Balança', relogio_ponto: 'Relógio ponto', acesso: 'Acesso / senha', outro: 'Outro',
}
const PRIORIDADES: Record<string, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }
const STATUS: Record<string, string> = {
  aberto: 'Aberto', em_andamento: 'Em andamento', aguardando: 'Aguardando você', resolvido: 'Resolvido', cancelado: 'Cancelado',
}
const ABERTOS = ['aberto', 'em_andamento', 'aguardando']
// Todo chamado é de um equipamento, menos os de sistema e de acesso/senha
const SEM_EQUIPAMENTO = ['sistema', 'acesso']

const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export default function Chamados() {
  const { usuario, nivel, minhasFiliais } = useAuth()
  const equipe = nivel('ti') === 'gerenciar'
  const [lotacoes, setLotacoes] = useState<number[]>([])
  useEffect(() => { minhasFiliais().then(setLotacoes) }, [usuario?.id])
  const [lista, setLista] = useState<Chamado[]>([])
  const [nomes, setNomes] = useState<Record<string, string>>({})
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [time, setTime] = useState<{ id: string; nome_completo: string }[]>([])
  const [filtro, setFiltro] = useState<'abertos' | 'aprovar' | 'resolvidos' | 'todos'>('abertos')
  const [carregando, setCarregando] = useState(true)
  const [novo, setNovo] = useState(false)
  const [aberto, setAberto] = useState<number | null>(null)
  const [busca, setBusca] = useSearchParams()
  const [equips, setEquips] = useState<Record<number, EquipResumo>>({})
  const [setores, setSetores] = useState<Setor[]>([])
  const [equipNovo, setEquipNovo] = useState<EquipResumo | null>(null)
  // lista ou quadro (kanban) dos chamados em aberto; fica guardado neste navegador
  const [visao, setVisaoSt] = useState<'lista' | 'quadro'>(() => { try { return localStorage.getItem('chamados:visao') === 'quadro' ? 'quadro' : 'lista' } catch { return 'lista' } })
  const setVisao = (v: 'lista' | 'quadro') => { setVisaoSt(v); try { localStorage.setItem('chamados:visao', v) } catch { /* sem armazenamento */ } }

  // vindo do QR / ficha do equipamento: abre o formulário já com o equipamento
  useEffect(() => {
    const ch = Number(busca.get('chamado'))
    if (ch) { setAberto(ch); const q = new URLSearchParams(busca); q.delete('chamado'); setBusca(q, { replace: true }) }
    const eq = Number(busca.get('eq'))
    if (busca.get('novo') && eq) {
      supabase.from('ti_equipamentos').select('id, plaqueta, tipo, marca, modelo').eq('id', eq).maybeSingle().then(({ data }) => {
        setEquipNovo((data as EquipResumo) ?? null)
        setNovo(true)
        const q = new URLSearchParams(busca); q.delete('novo'); q.delete('eq'); setBusca(q, { replace: true })
      })
    }
  }, [])

  async function carregar() {
    const { data } = await supabase
      .from('chamados')
      .select('id, titulo, descricao, categoria, prioridade, status, filial_id, solicitante_id, responsavel_id, criado_em, atualizado_em, equipamento_id, setor_id, tecnico_id, aprovacao, aprovacao_motivo, solucao, custo, custo_tipo, nf_numero, nf_fornecedor, nf_path')
      .order('atualizado_em', { ascending: false })
      .limit(300)
    const l = (data as Chamado[]) ?? []
    setLista(l)
    const eqIds = [...new Set(l.map((c) => c.equipamento_id).filter(Boolean))] as number[]
    if (eqIds.length) {
      const { data: eqs } = await supabase.from('ti_equipamentos').select('id, plaqueta, tipo, marca, modelo').in('id', eqIds)
      setEquips(Object.fromEntries(((eqs as EquipResumo[]) ?? []).map((x) => [x.id, x])))
    }
    const ids = [...new Set(l.flatMap((c) => [c.solicitante_id, c.responsavel_id]).filter(Boolean))] as string[]
    if (ids.length) {
      const { data: n } = await supabase.rpc('nomes_chamado', { p_ids: ids })
      setNomes(Object.fromEntries(((n as { id: string; nome_completo: string }[]) ?? []).map((x) => [x.id, x.nome_completo])))
    }
    setCarregando(false)
  }

  useEffect(() => {
    carregar()
    supabase.from('filiais').select('id, codigo, nome, cidade').eq('ativa', true).order('codigo').then(({ data }) => setFiliais((data as Filial[]) ?? []))
    supabase.from('setores').select('id, nome, ativo').order('nome').then(({ data }) => setSetores((data as Setor[]) ?? []))
    if (equipe) supabase.rpc('listar_equipe_ti').then(({ data }) => setTime((data as { id: string; nome_completo: string }[]) ?? []))
  }, [equipe])

  // resolvido só conta como encerrado depois que o responsável técnico (master) aprova
  const emAberto = (c: Chamado) => ABERTOS.includes(c.status) || c.aprovacao === 'pendente'
  const visiveis = lista.filter((c) =>
    filtro === 'todos' ? true : filtro === 'aprovar' ? c.aprovacao === 'pendente' : filtro === 'abertos' ? emAberto(c) : !emAberto(c),
  )
  const qtdAprovar = lista.filter((c) => c.aprovacao === 'pendente').length
  const nome = (id: string | null) => (id ? (nomes[id] ?? '—').split(' ').slice(0, 2).join(' ') : '—')
  const qtdAbertos = lista.filter(emAberto).length

  return (
    <>
      <header className="cabecalho">
        <span>{equipe ? 'Equipe de TI: todos os chamados' : 'Seus chamados e os do seu setor'} · {qtdAbertos} em aberto</span>
        <h1>{equipe ? <>Chamados <em>de TI</em></> : 'Chamados de TI'}</h1>
      </header>

      {usuario?.papel === 'master' && qtdAprovar > 0 && filtro !== 'aprovar' && (
        <button type="button" className="linha-tom tom-espera" style={{ textAlign: 'left', font: 'inherit', color: 'var(--texto)', cursor: 'pointer', border: 0 }} onClick={() => setFiltro('aprovar')}>
          ⏳ <strong>{qtdAprovar} chamado(s) resolvido(s) aguardando a sua aprovação</strong> · toque para ver
        </button>
      )}
      {(equipe || usuario?.papel === 'master') && <DashChamados lista={lista} filiais={filiais} categorias={CATEGORIAS} prioridades={PRIORIDADES} />}
      {!equipe && !novo && <MinhaLoja lojas={filiais.filter((f) => lotacoes.includes(f.id))} setores={setores} abrir={(e) => { setEquipNovo(e); setNovo(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />}
      {!equipe && <h2 className="grupo-titulo" style={{ marginBottom: -12 }}>Últimos chamados</h2>}
      {equipe && <h2 className="grupo-titulo" style={{ marginBottom: -12 }}>Chamados</h2>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="seletor-visao" role="group" aria-label="Como mostrar">
          <button type="button" className={visao === 'lista' ? 'ativo' : ''} aria-pressed={visao === 'lista'} onClick={() => setVisao('lista')}>☰ Lista</button>
          <button type="button" className={visao === 'quadro' ? 'ativo' : ''} aria-pressed={visao === 'quadro'} onClick={() => setVisao('quadro')}>▦ Quadro</button>
        </div>
        {visao === 'lista' && <nav className="abas" aria-label="Filtro" style={{ borderBottom: 0 }}>
          {(['abertos', ...(usuario?.papel === 'master' || qtdAprovar ? ['aprovar'] as const : []), 'resolvidos', 'todos'] as const).map((f) => (
            <button key={f} type="button" className={`aba${filtro === f ? ' ativo' : ''}`} onClick={() => setFiltro(f)}>
              {f === 'abertos' ? 'Em aberto' : f === 'aprovar' ? `⏳ Aguardando aprovação (${qtdAprovar})` : f === 'resolvidos' ? 'Encerrados' : 'Todos'}
            </button>
          ))}
        </nav>}
        </div>
        <button className="botao" type="button" onClick={() => { setNovo(!novo); setEquipNovo(null) }}>{novo ? 'Fechar' : '+ Abrir chamado'}</button>
      </div>

      {novo && <Janela fechar={() => { setNovo(false); setEquipNovo(null) }} rotulo="Abrir chamado" largura={820}><NovoChamado filiais={filiais} setores={setores} equipe={equipe} lotacoes={filiais.filter((f) => lotacoes.includes(f.id))} equipamento={equipNovo} onCriado={(id) => { setNovo(false); setEquipNovo(null); carregar(); setAberto(id) }} /></Janela>}

      {visao === 'quadro' && (
        <QuadroChamados
          lista={lista.filter(emAberto).map((c) => ({ ...c, equipamento: c.equipamento_id && equips[c.equipamento_id] ? nomeEquip(equips[c.equipamento_id]) : undefined }))}
          filiais={filiais} categorias={CATEGORIAS} prioridades={PRIORIDADES} nome={nome} podeMover={equipe}
          abrir={(id) => setAberto(id)}
          mover={async (id, status) => {
            const c = lista.find((x) => x.id === id)
            // levar para "Em andamento" sem responsável: quem arrastou assume
            const extra = status === 'em_andamento' && !c?.responsavel_id && usuario?.id ? { p_responsavel_id: usuario.id } : {}
            const { error } = await supabase.rpc('atualizar_chamado', { p_id: id, p_status: status, ...extra })
            if (error) return false
            await carregar(); return true
          }} />
      )}

      {visao === 'lista' && <div className="tabela-box so-tela-grande">
        <table>
          <thead>
            <tr><th>#</th><th>Assunto</th><th>Categoria</th><th>Prioridade</th><th>Situação</th>{equipe && <th>Quem abriu</th>}<th>Responsável</th><th>Atualizado</th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={8} className="vazio">Carregando…</td></tr>}
            {!carregando && visiveis.length === 0 && <tr><td colSpan={8} className="vazio">Nenhum chamado aqui.</td></tr>}
            {visiveis.map((c) => (
              <tr key={c.id} className="linha-clicavel" onClick={() => setAberto(aberto === c.id ? null : c.id)}>
                <td><strong>#{c.id}</strong></td>
                <td>
                  <button type="button" className="link-linha" onClick={(e) => { e.stopPropagation(); setAberto(aberto === c.id ? null : c.id) }}>{c.titulo}</button>
                  {c.equipamento_id && equips[c.equipamento_id] && <><br /><span className="kpi-nota">🏷️ {nomeEquip(equips[c.equipamento_id])}</span></>}
                </td>
                <td>{CATEGORIAS[c.categoria]}</td>
                <td><span className={`etiqueta prio-${c.prioridade}`}>{PRIORIDADES[c.prioridade]}</span></td>
                <td><span className={`etiqueta st-${c.status}`}>{STATUS[c.status]}</span>{c.aprovacao === 'pendente' && <><br /><span className="kpi-nota">⏳ aguardando aprovação</span></>}</td>
                {equipe && <td>{nome(c.solicitante_id)}</td>}
                <td>{nome(c.responsavel_id)}</td>
                <td>{quando(c.atualizado_em)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}

      {/* celular: chamados em cartões */}
      {visao === 'lista' && <ul className="so-celular" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 8 }}>
        {!carregando && visiveis.length === 0 && <li className="kpi-nota">Nenhum chamado aqui.</li>}
        {visiveis.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setAberto(aberto === c.id ? null : c.id)} className={`cartao linha-tom ${c.aprovacao === 'pendente' ? 'tom-espera' : c.status === 'resolvido' ? 'tom-ok' : ''}`}
              style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'var(--texto)', cursor: 'pointer', gap: 6, display: 'grid', justifyItems: 'stretch', alignItems: 'start', outline: aberto === c.id ? '2px solid var(--acento)' : undefined }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start', textAlign: 'left' }}>
                <strong>#{c.id} · {c.titulo}</strong>
                <span className={`etiqueta prio-${c.prioridade}`} style={{ flex: '0 0 auto' }}>{PRIORIDADES[c.prioridade]}</span>
              </span>
              {c.equipamento_id && equips[c.equipamento_id] && <span className="kpi-nota" style={{ textAlign: 'left' }}>🏷️ {nomeEquip(equips[c.equipamento_id])}</span>}
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-start' }}>
                <span className={`etiqueta st-${c.status}`}>{STATUS[c.status]}</span>
                {c.aprovacao === 'pendente' && <span className="kpi-nota">⏳ aguardando aprovação</span>}
                <span className="kpi-nota">{CATEGORIAS[c.categoria]} · {quando(c.atualizado_em)}{equipe ? ` · ${nome(c.solicitante_id)}` : ''}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>}

      {aberto && lista.find((c) => c.id === aberto) && (
        <Janela fechar={() => setAberto(null)} rotulo={`Chamado ${aberto}`} largura={920} semX>
        <Detalhe
          chamado={lista.find((c) => c.id === aberto)!}
          equipe={equipe}
          eu={usuario?.id ?? ''}
          time={time}
          filiais={filiais}
          nomes={nomes}
          equipamento={equips[lista.find((c) => c.id === aberto)!.equipamento_id ?? 0]}
          setor={setores.find((s) => s.id === lista.find((c) => c.id === aberto)!.setor_id)?.nome}
          onMudou={carregar}
          onFechar={() => setAberto(null)}
        />
        </Janela>
      )}
    </>
  )
}

// Escolher o equipamento do chamado: "gavetas" por setor (e por loja, para a TI); clique no setor e aparecem os equipamentos.
// A busca entende o tipo ("impressora", "balança", plural, sem acento), plaqueta, modelo, setor e responsável.
const normaliza = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function GavetaEquip({ lista, porLoja, nomeFilial, nomeSetor, escolher }: {
  lista: EquipResumo[]; porLoja: boolean; nomeFilial: (id?: number) => string; nomeSetor: (id?: number | null) => string; escolher: (e: EquipResumo) => void
}) {
  const [busca, setBusca] = useState('')
  const [abertos, setAbertos] = useState<Record<string, boolean>>({})
  const palavras = normaliza(busca).split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/(es|s)$/, '') : w))
  const texto = (e: EquipResumo) => normaliza([e.plaqueta, e.marca, e.modelo, e.tipo, TIPOS[e.tipo]?.nome, nomeSetor(e.setor_id), e.responsavel, porLoja ? nomeFilial(e.filial_id) : ''].filter(Boolean).join(' '))
  const vis = palavras.length ? lista.filter((e) => { const t = texto(e); return palavras.every((w) => t.includes(w)) }) : lista
  const nat = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' })
  const nomeEq = (e: EquipResumo) => [e.marca, e.modelo].filter(Boolean).join(' ') || TIPOS[e.tipo]?.nome || e.tipo
  const grupos = Object.values(vis.reduce<Record<string, { chave: string; titulo: string; itens: EquipResumo[] }>>((acc, e) => {
    const setor = nomeSetor(e.setor_id) || 'Sem setor'
    const chave = `${porLoja ? e.filial_id : ''}|${e.setor_id ?? 'sem'}`
    acc[chave] ??= { chave, titulo: porLoja ? `${nomeFilial(e.filial_id)} › ${setor}` : setor, itens: [] }
    acc[chave].itens.push(e); return acc
  }, {})).sort((a, b) => (a.titulo.endsWith('Sem setor') ? 1 : b.titulo.endsWith('Sem setor') ? -1 : nat(a.titulo, b.titulo)))
  const aberto = (k: string) => palavras.length > 0 || grupos.length === 1 || !!abertos[k]
  return (
    <div className="gaveta-equip">
      <input type="search" aria-label="Buscar equipamento" placeholder="Buscar: impressora, balança, PDV 22, plaqueta, setor…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {grupos.length === 0 && <span className="kpi-nota">Nada encontrado para "{busca}". Tente outra palavra (ex.: só "impressora") ou abra as gavetas abaixo.</span>}
      <div className="gaveta-lista">
        {grupos.map((g) => {
          const icones = [...new Set(g.itens.map((e) => TIPOS[e.tipo]?.icone ?? '📦'))].slice(0, 5).join(' ')
          return (
            <div key={g.chave} className={`gaveta${aberto(g.chave) ? ' aberta' : ''}`}>
              <button type="button" className="gaveta-cab" aria-expanded={aberto(g.chave)} onClick={() => setAbertos((x) => ({ ...x, [g.chave]: !x[g.chave] }))}>
                <span aria-hidden="true">{aberto(g.chave) ? '▾' : '▸'}</span>
                <strong style={{ flex: 1, textAlign: 'left' }}>📍 {g.titulo}</strong>
                <span className="kpi-nota" aria-hidden="true">{icones}</span>
                <span className="gaveta-qtd">{g.itens.length}</span>
              </button>
              {aberto(g.chave) && (
                <div className="gaveta-itens">
                  {[...g.itens].sort((a, b) => nat(nomeEq(a), nomeEq(b))).map((e) => (
                    <button key={e.id} type="button" className="gaveta-item" onClick={() => escolher(e)}>
                      <span style={{ fontSize: 22 }} aria-hidden="true">{TIPOS[e.tipo]?.icone ?? '📦'}</span>
                      <span style={{ display: 'grid', textAlign: 'left', minWidth: 0 }}>
                        <strong>{nomeEq(e)}</strong>
                        <span className="kpi-nota">{TIPOS[e.tipo]?.nome ?? e.tipo} · plaqueta {e.plaqueta}{e.responsavel ? ` · 👤 ${e.responsavel}` : ''}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function NovoChamado({ filiais, setores, equipe, lotacoes, equipamento: equipInicial, onCriado }: { filiais: Filial[]; setores: Setor[]; equipe: boolean; lotacoes: Filial[]; equipamento: EquipResumo | null; onCriado: (id: number) => void }) {
  // quem não é da TI confirma a filial em que está e vê os equipamentos dela
  const [loja, setLoja] = useState<string>(equipe ? 'todas' : equipInicial?.filial_id ? String(equipInicial.filial_id) : equipInicial ? 'todas' : '')
  const [trocarLoja, setTrocarLoja] = useState(false)
  const [filial, setFilial] = useState<string>('')
  const [setor, setSetor] = useState('')
  const [equipamento, setEquipamento] = useState<EquipResumo | null>(equipInicial)
  const [disponiveis, setDisponiveis] = useState<EquipResumo[]>([])
  useEffect(() => { setEquipamento(equipInicial) }, [equipInicial])
  useEffect(() => {
    if (!loja) return
    const q = loja === 'todas'
      ? supabase.from('ti_equipamentos').select('id, plaqueta, tipo, marca, modelo, filial_id, setor_id, responsavel').neq('situacao', 'baixado').order('plaqueta')
      : supabase.rpc('equipamentos_da_filial', { p_filial: Number(loja) })
    q.then(({ data }) => setDisponiveis((data as EquipResumo[]) ?? []))
    if (loja !== 'todas') setFilial(loja)
  }, [loja])
  const nomeFilial = (id?: number) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : '' }
  const nomeSetor = (id?: number | null) => setores.find((x) => x.id === id)?.nome ?? ''
  const [titulo, setTitulo] = useState('')
  const [categoria, setCategoria] = useState('computador')
  // categoria vem do tipo do equipamento escolhido (dá para trocar)
  useEffect(() => {
    if (!equipamento) return
    const t = equipamento.tipo
    setCategoria(['impressora', 'impressora_etiqueta'].includes(t) ? 'impressora' : ['coletor', 'leitor', 'celular'].includes(t) ? 'coletor'
      : ['roteador', 'switch'].includes(t) ? 'internet' : t === 'relogio_ponto' ? 'relogio_ponto' : t === 'balanca' ? 'balanca'
      : ['computador', 'notebook', 'monitor', 'pdv', 'servidor', 'tablet', 'nobreak'].includes(t) ? 'computador' : 'outro')
  }, [equipamento?.id])
  const [prioridade, setPrioridade] = useState('media')
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (titulo.trim().length < 3) { setErro('Escreva o assunto do chamado.'); return }
    if (descricao.trim().length < 3) { setErro('Explique o problema na descrição.'); return }
    if (!equipamento && !SEM_EQUIPAMENTO.includes(categoria)) { setErro('Escolha o equipamento do chamado (pela plaqueta).'); return }
    setEnviando(true)
    const { data, error } = await supabase.rpc('abrir_chamado', {
      p_titulo: titulo, p_descricao: descricao, p_categoria: categoria, p_prioridade: prioridade,
      p_filial_id: filial ? Number(filial) : null,
      p_equipamento_id: equipamento?.id ?? null, p_setor_id: setor ? Number(setor) : null,
    })
    setEnviando(false)
    if (error) { setErro('Não foi possível abrir o chamado. Tente de novo.'); return }
    onCriado(data as number)
  }

  return (
    <form className="cartao form" onSubmit={enviar} noValidate>
      <h3>Novo chamado</h3>
      {!loja && (
        <div className="linha-tom tom-espera" style={{ display: 'grid', gap: 10 }}>
          {lotacoes.length === 1 && !trocarLoja ? (
            <>
              <strong style={{ fontSize: 17 }}>Você está na loja {lotacoes[0].codigo} · {lotacoes[0].nome}?</strong>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="botao" onClick={() => setLoja(String(lotacoes[0].id))}>Sim, estou aqui</button>
                <button type="button" className="botao-sec" onClick={() => setTrocarLoja(true)}>Não, estou em outra</button>
              </div>
            </>
          ) : (
            <>
              <strong style={{ fontSize: 17 }}>Em qual loja você está?</strong>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(trocarLoja ? filiais : lotacoes).map((f) => <button key={f.id} type="button" className="botao-sec" onClick={() => setLoja(String(f.id))}>{f.codigo} · {f.nome}</button>)}
                {!trocarLoja && lotacoes.length === 0 && <button type="button" className="botao-sec" onClick={() => setTrocarLoja(true)}>Escolher a loja</button>}
              </div>
              {trocarLoja && <span className="kpi-nota">Se você não está lotado nessa loja, só aparecem os equipamentos liberados para você.</span>}
            </>
          )}
        </div>
      )}
      {loja && loja !== 'todas' && !equipamento && <span className="kpi-nota">Loja: <strong>{nomeFilial(Number(loja))}</strong> · <button type="button" className="link" style={{ background: 'none', border: 0, color: 'var(--acento)', cursor: 'pointer', font: 'inherit', padding: 0 }} onClick={() => { setLoja(''); setTrocarLoja(false); setEquipamento(null) }}>trocar</button></span>}
      {loja && (<>
      {equipamento ? (
        <div className="linha-tom tom-ok">
          <span style={{ fontSize: 22 }}>🏷️</span>
          <span style={{ flex: 1 }}><strong>Equipamento:</strong> {nomeEquip(equipamento)}<br /><span className="kpi-nota">A filial e o setor vêm do cadastro do equipamento.</span></span>
          <button type="button" className="botao-sec" onClick={() => setEquipamento(null)}>Trocar</button>
        </div>
      ) : !SEM_EQUIPAMENTO.includes(categoria) && (
        <div className="linha-tom tom-espera" style={{ display: 'grid' }}>
          <strong>Qual equipamento? (obrigatório)</strong>
          {disponiveis.length === 0 ? (
            <span className="kpi-nota">Nenhum equipamento cadastrado {loja !== 'todas' ? 'nesta loja' : 'para você'}. Peça ao TI para cadastrar os equipamentos do seu setor, ou escolha a categoria "Sistema" ou "Acesso / senha" se não for de um equipamento.</span>
          ) : (
            <GavetaEquip lista={disponiveis} porLoja={loja === 'todas'} nomeFilial={nomeFilial} nomeSetor={nomeSetor} escolher={setEquipamento} />
          )}
        </div>
      )}
      <div className="campo">
        <label htmlFor="ch-titulo">Assunto</label>
        <input id="ch-titulo" maxLength={120} placeholder="Ex.: Impressora do caixa 2 não imprime" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
      </div>
      <div className="form-linha">
        <div className="campo">
          <label htmlFor="ch-cat">Categoria</label>
          <select id="ch-cat" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {Object.entries(CATEGORIAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="ch-prio">Prioridade</label>
          <select id="ch-prio" value={prioridade} onChange={(e) => setPrioridade(e.target.value)}>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {!equipamento && loja === 'todas' && (
          <div className="campo">
            <label htmlFor="ch-filial">Filial</label>
            <select id="ch-filial" value={filial} onChange={(e) => setFilial(e.target.value)}>
              <option value="">Não se aplica</option>
              {filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
            </select>
          </div>
        )}
        {!equipamento && (
          <div className="campo">
            <label htmlFor="ch-setor">Setor</label>
            <select id="ch-setor" value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="">Não se aplica</option>
              {setores.filter((s) => s.ativo).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="campo">
        <label htmlFor="ch-desc">Descrição</label>
        <textarea id="ch-desc" rows={4} placeholder="O que aconteceu, desde quando, o que já tentou…" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div><button className="botao" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Abrir chamado'}</button></div>
      </>)}
    </form>
  )
}

interface DetalheProps {
  chamado: Chamado
  equipe: boolean
  eu: string
  time: { id: string; nome_completo: string }[]
  filiais: Filial[]
  nomes: Record<string, string>
  equipamento?: EquipResumo
  setor?: string
  onMudou: () => void
  onFechar: () => void
}

function Detalhe({ chamado: c, equipe, eu, time, filiais, nomes, equipamento, setor, onMudou, onFechar }: DetalheProps) {
  const [msgs, setMsgs] = useState<Mensagem[]>([])
  const [autores, setAutores] = useState<Record<string, string>>({})
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState('')

  async function carregarMsgs() {
    const { data } = await supabase.from('chamado_mensagens').select('id, autor_id, texto, criado_em').eq('chamado_id', c.id).order('criado_em')
    const m = (data as Mensagem[]) ?? []
    setMsgs(m)
    const ids = [...new Set(m.map((x) => x.autor_id))]
    if (ids.length) {
      const { data: n } = await supabase.rpc('nomes_chamado', { p_ids: ids })
      setAutores(Object.fromEntries(((n as { id: string; nome_completo: string }[]) ?? []).map((x) => [x.id, x.nome_completo])))
    }
  }

  useEffect(() => { carregarMsgs() }, [c.id])

  async function responder(e: FormEvent) {
    e.preventDefault()
    if (!texto.trim()) return
    setErro('')
    const { error } = await supabase.rpc('comentar_chamado', { p_id: c.id, p_texto: texto })
    if (error) { setErro('Não foi possível enviar a mensagem.'); return }
    setTexto('')
    carregarMsgs()
    onMudou()
  }

  async function mudar(campos: { p_status?: string; p_responsavel_id?: string; p_prioridade?: string }) {
    setErro('')
    const { error } = await supabase.rpc('atualizar_chamado', { p_id: c.id, ...campos })
    if (error) { setErro('Não foi possível atualizar o chamado.'); return }
    onMudou()
  }

  const filial = filiais.find((f) => f.id === c.filial_id)

  return (
    <section className="cartao chamado-detalhe" aria-label={`Chamado ${c.id}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
        <div>
          <span style={{ fontSize: 13, color: 'var(--apagado)', fontWeight: 600 }}>
            #{c.id} · {CATEGORIAS[c.categoria]}{filial ? ` · ${filial.codigo} ${filial.nome}` : ''}{setor ? ` · ${setor}` : ''} · aberto por {nomes[c.solicitante_id] ?? '—'} em {quando(c.criado_em)}
          </span>
          <h3 style={{ marginTop: 6 }}>{c.titulo}</h3>
        </div>
        <button className="botao-sec" type="button" onClick={onFechar}>Fechar</button>
      </div>
      {equipamento && <Link to={`/area/patrimonio?eq=${encodeURIComponent(equipamento.plaqueta)}`} className="linha-tom" style={{ color: 'var(--texto)' }}><span style={{ fontSize: 22 }}>🏷️</span><span><strong>{nomeEquip(equipamento)}</strong><br /><span className="kpi-nota">Ver ficha, histórico e despesas</span></span></Link>}
      {c.filial_id && <ReservaNoChamado chamado={c.id} tipoEquip={equipamento?.tipo} encerrado={['resolvido', 'cancelado'].includes(c.status)} onMudou={onMudou} />}
      <p style={{ whiteSpace: 'pre-wrap', color: 'var(--texto-2)' }}>{c.descricao}</p>
      <GaleriaFotos chamado={c.id} podeEnviar={c.status !== 'cancelado'} />
      <ImprimirChamado id={c.id} titulo={c.titulo} descricao={c.descricao} categoria={CATEGORIAS[c.categoria] ?? c.categoria} prioridade={PRIORIDADES[c.prioridade] ?? c.prioridade}
        situacao={STATUS[c.status] ?? c.status} loja={filial ? `${filial.codigo} · ${filial.nome}${filial.cidade ? ` (${filial.cidade})` : ''}` : '—'} setor={setor}
        abertoPor={nomes[c.solicitante_id] ?? '—'} abertoEm={c.criado_em} equipamentoId={c.equipamento_id} tecnicoId={c.tecnico_id}
        mensagens={msgs.map((m) => ({ autor: autores[m.autor_id] ?? '—', texto: m.texto, em: m.criado_em }))} />

      {equipe && (
        <div className="form-linha">
          <div className="campo">
            <label htmlFor="d-status">Situação</label>
            <select id="d-status" value={c.status} onChange={(e) => mudar({ p_status: e.target.value })}>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="d-resp">Responsável</label>
            <select id="d-resp" value={c.responsavel_id ?? ''} onChange={(e) => e.target.value && mudar({ p_responsavel_id: e.target.value })}>
              <option value="">Ninguém ainda</option>
              {time.map((t) => <option key={t.id} value={t.id}>{t.nome_completo}</option>)}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="d-prio">Prioridade</label>
            <select id="d-prio" value={c.prioridade} onChange={(e) => mudar({ p_prioridade: e.target.value })}>
              {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {!c.responsavel_id && (
            <button className="botao-sec" type="button" style={{ height: 50 }} onClick={() => mudar({ p_responsavel_id: eu, p_status: 'em_andamento' })}>Assumir chamado</button>
          )}
        </div>
      )}
      {!equipe && <span><span className={`etiqueta st-${c.status}`}>{STATUS[c.status]}</span></span>}
      <AtendimentoChamado chamado={c} equipe={equipe} onMudou={onMudou} />
      <FinalizarChamado chamado={c} equipe={equipe} onMudou={() => { onMudou(); carregarMsgs() }} />
      {equipe && c.equipamento_id && !['resolvido', 'cancelado'].includes(c.status) && <TrocarPeca equipamento={c.equipamento_id} chamado={c.id} />}
      <ProdutosNoChamado chamado={c.id} filial={c.filial_id} equipe={equipe} encerrado={['resolvido', 'cancelado'].includes(c.status)} />

      <div className="conversa">
        {msgs.length === 0 && <p className="acessos-nota">Nenhuma mensagem ainda.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`msg${m.autor_id === eu ? ' minha' : ''}`}>
            <strong>{m.autor_id === eu ? 'Você' : autores[m.autor_id] ?? '—'}</strong>
            <span style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</span>
            <small>{quando(m.criado_em)}</small>
          </div>
        ))}
      </div>

      {c.status !== 'cancelado' && (
        <form className="form" onSubmit={responder} noValidate>
          <div className="campo">
            <label htmlFor="d-msg">Mensagem</label>
            <textarea id="d-msg" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={equipe ? 'Responder para quem abriu…' : 'Escreva para a equipe de TI…'} />
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div><button className="botao" type="submit">Enviar</button></div>
        </form>
      )}
    </section>
  )
}

// Para quem não é da TI: equipamentos da loja em que está lotado, cada um com "Abrir chamado"
function MinhaLoja({ lojas, setores, abrir }: { lojas: Filial[]; setores: Setor[]; abrir: (e: EquipResumo) => void }) {
  const [loja, setLoja] = useState<number | null>(null)
  const [equips, setEquips] = useState<EquipResumo[]>([])
  useEffect(() => { if (lojas.length && !loja) setLoja(lojas[0].id) }, [lojas])
  useEffect(() => { if (loja) supabase.rpc('equipamentos_da_filial', { p_filial: loja }).then(({ data }) => setEquips((data as EquipResumo[]) ?? [])) }, [loja])
  if (!lojas.length) return null
  const nomeSetor = (id?: number | null) => setores.find((x) => x.id === id)?.nome ?? 'Sem setor'
  return (
    <section className="cartao" style={{ gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>🏪 Equipamentos da loja</h3>
        {lojas.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {lojas.map((f) => <button key={f.id} type="button" className={`nivel-btn${loja === f.id ? ' ativo' : ''}`} onClick={() => setLoja(f.id)}>{f.codigo} · {f.nome}</button>)}
          </div>
        )}
      </div>
      {lojas.length === 1 && <span className="kpi-nota">{lojas[0].codigo} · {lojas[0].nome}</span>}
      {equips.length === 0 ? <span className="kpi-nota">Nenhum equipamento cadastrado nesta loja ainda.</span> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {equips.map((e) => (
            <li key={e.id} className="linha-tom" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
              <span style={{ minWidth: 0 }}><strong>{e.plaqueta}</strong> · {[e.marca, e.modelo].filter(Boolean).join(' ') || e.tipo}<br /><span className="kpi-nota">{nomeSetor(e.setor_id)}</span></span>
              <button type="button" className="botao-sec" style={{ flex: '0 0 auto' }} onClick={() => abrir(e)}>🛠️ Chamado</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
