import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'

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
}
interface EquipResumo { id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null }
interface Setor { id: number; nome: string; ativo: boolean }
const nomeEquip = (e?: EquipResumo) => (e ? `${e.plaqueta} · ${[e.marca, e.modelo].filter(Boolean).join(' ') || e.tipo}` : '')
interface Mensagem { id: number; autor_id: string; texto: string; criado_em: string }
interface Filial { id: number; codigo: string; nome: string; cidade: string }

const CATEGORIAS: Record<string, string> = {
  computador: 'Computador', impressora: 'Impressora', sistema: 'Sistema', internet: 'Internet / rede',
  coletor: 'Coletor', acesso: 'Acesso / senha', outro: 'Outro',
}
const PRIORIDADES: Record<string, string> = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' }
const STATUS: Record<string, string> = {
  aberto: 'Aberto', em_andamento: 'Em andamento', aguardando: 'Aguardando você', resolvido: 'Resolvido', cancelado: 'Cancelado',
}
const ABERTOS = ['aberto', 'em_andamento', 'aguardando']

const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export default function Chamados() {
  const { usuario, nivel } = useAuth()
  const equipe = nivel('ti') === 'gerenciar'
  const [lista, setLista] = useState<Chamado[]>([])
  const [nomes, setNomes] = useState<Record<string, string>>({})
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [time, setTime] = useState<{ id: string; nome_completo: string }[]>([])
  const [filtro, setFiltro] = useState<'abertos' | 'resolvidos' | 'todos'>('abertos')
  const [carregando, setCarregando] = useState(true)
  const [novo, setNovo] = useState(false)
  const [aberto, setAberto] = useState<number | null>(null)
  const [busca, setBusca] = useSearchParams()
  const [equips, setEquips] = useState<Record<number, EquipResumo>>({})
  const [setores, setSetores] = useState<Setor[]>([])
  const [equipNovo, setEquipNovo] = useState<EquipResumo | null>(null)

  // vindo do QR / ficha do equipamento: abre o formulário já com o equipamento
  useEffect(() => {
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
      .select('id, titulo, descricao, categoria, prioridade, status, filial_id, solicitante_id, responsavel_id, criado_em, atualizado_em, equipamento_id, setor_id')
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

  const visiveis = lista.filter((c) =>
    filtro === 'todos' ? true : filtro === 'abertos' ? ABERTOS.includes(c.status) : !ABERTOS.includes(c.status),
  )
  const nome = (id: string | null) => (id ? (nomes[id] ?? '—').split(' ').slice(0, 2).join(' ') : '—')
  const qtdAbertos = lista.filter((c) => ABERTOS.includes(c.status)).length

  return (
    <>
      <header className="cabecalho">
        <span>{equipe ? 'Equipe de TI: todos os chamados' : 'Seus chamados e os do seu setor'} · {qtdAbertos} em aberto</span>
        <h1>Chamados de TI</h1>
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <nav className="abas" aria-label="Filtro" style={{ borderBottom: 0 }}>
          {(['abertos', 'resolvidos', 'todos'] as const).map((f) => (
            <button key={f} type="button" className={`aba${filtro === f ? ' ativo' : ''}`} style={{ background: 'none', border: 0, borderBottom: `2px solid ${filtro === f ? 'var(--acento)' : 'transparent'}`, cursor: 'pointer', font: 'inherit', fontWeight: 700 }} onClick={() => setFiltro(f)}>
              {f === 'abertos' ? 'Em aberto' : f === 'resolvidos' ? 'Encerrados' : 'Todos'}
            </button>
          ))}
        </nav>
        <button className="botao" type="button" onClick={() => { setNovo(!novo); setEquipNovo(null) }}>{novo ? 'Fechar' : '+ Abrir chamado'}</button>
      </div>

      {novo && <NovoChamado filiais={filiais} setores={setores} equipamento={equipNovo} onCriado={(id) => { setNovo(false); setEquipNovo(null); carregar(); setAberto(id) }} />}

      <div className="tabela-box">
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
                <td><span className={`etiqueta st-${c.status}`}>{STATUS[c.status]}</span></td>
                {equipe && <td>{nome(c.solicitante_id)}</td>}
                <td>{nome(c.responsavel_id)}</td>
                <td>{quando(c.atualizado_em)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {aberto && lista.find((c) => c.id === aberto) && (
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
      )}
    </>
  )
}

function NovoChamado({ filiais, setores, equipamento, onCriado }: { filiais: Filial[]; setores: Setor[]; equipamento: EquipResumo | null; onCriado: (id: number) => void }) {
  const [setor, setSetor] = useState('')
  const [titulo, setTitulo] = useState('')
  const [categoria, setCategoria] = useState('computador')
  const [prioridade, setPrioridade] = useState('media')
  const [filial, setFilial] = useState<string>('')
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro('')
    if (titulo.trim().length < 3) { setErro('Escreva o assunto do chamado.'); return }
    if (descricao.trim().length < 3) { setErro('Explique o problema na descrição.'); return }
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
      {equipamento && <div className="linha-tom tom-ok"><span style={{ fontSize: 22 }}>🏷️</span><span><strong>Equipamento:</strong> {nomeEquip(equipamento)}<br /><span className="kpi-nota">A filial e o setor vêm do cadastro do equipamento.</span></span></div>}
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
        {!equipamento && (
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
      <p style={{ whiteSpace: 'pre-wrap', color: 'var(--texto-2)' }}>{c.descricao}</p>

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
