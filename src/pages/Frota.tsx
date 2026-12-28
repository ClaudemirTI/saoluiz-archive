import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'
import { AREAS } from '../areas'
import Janela from '../components/Janela'

// ---------- Tipos ----------
interface Tanque { id: number; combustivel: string; capacidade_l: number; alerta_pct: number; saldo_l: number; preco_medio: number | null; ultima_entrada: string | null; consumo_dia_l: number }
interface LinhaPainel { veiculo_id: number; placa: string | null; descricao: string; combustivel: string; controle: string; diretoria: boolean; abastecimentos: number; litros: number; custo_diesel: number; custo_manutencao: number; km_rodado: number | null; km_l: number | null; custo_km: number | null }
interface Veiculo { id: number; placa: string | null; descricao: string; ano: number | null; combustivel: string; controle: string; tipo: string; diretoria: boolean; ativo: boolean }
interface Motorista { id: number; nome: string; diretoria: boolean; ativo: boolean }

const brl = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }))
const num = (n: number | null | undefined, d = 0) => (n == null ? '—' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }))
const CONTROLE: Record<string, string> = { km: 'Km', horimetro: 'Horímetro', nenhum: 'Sem controle' }

function periodo(p: string): [string, string, string] {
  const hoje = new Date()
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (p === 'mes_passado') {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)
    const fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0)
    return [iso(ini), iso(fim), ini.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })]
  }
  if (p === '90dias') {
    const ini = new Date(hoje); ini.setDate(ini.getDate() - 89)
    return [iso(ini), iso(hoje), 'últimos 90 dias']
  }
  const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  return [iso(ini), iso(hoje), ini.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })]
}

// ---------- Página ----------
export default function Frota() {
  const { nivel } = useAuth()
  const [busca] = useSearchParams()
  const [aba, setAba] = useState<'painel' | 'veiculos' | 'motoristas'>('painel')
  const gerenciar = nivel('abastecimento') === 'gerenciar'

  const de = busca.get('de')
  const pai = AREAS.find((a) => a.id === (de && nivel(de) !== 'sem_acesso' ? de : ['financeiro', 'diretoria'].find((p) => nivel(p) !== 'sem_acesso')))

  const ABAS = [
    { id: 'painel', nome: 'Painel' },
    { id: 'veiculos', nome: 'Veículos' },
    { id: 'motoristas', nome: 'Motoristas' },
  ] as const

  return (
    <>
      <header className="cabecalho">
        <span>{pai ? `${pai.nome} › ` : ''}seu acesso: {NOME_NIVEL[nivel('abastecimento')]}</span>
        <h1>Gestão de <em>Frota</em></h1>
      </header>

      <nav className="abas" aria-label="Seções da frota">
        {ABAS.map((a) => (
          <button key={a.id} type="button" className={`aba${aba === a.id ? ' ativo' : ''}`}
            onClick={() => setAba(a.id)}>{a.nome}</button>
        ))}
        {['Abastecimentos', 'Entradas de diesel', 'Manutenção'].map((n) => (
          <span key={n} className="aba" style={{ opacity: 0.55 }} title="Próxima etapa">{n} · em breve</span>
        ))}
      </nav>

      {aba === 'painel' && <Painel />}
      {aba === 'veiculos' && <Veiculos gerenciar={gerenciar} />}
      {aba === 'motoristas' && <Motoristas gerenciar={gerenciar} />}
    </>
  )
}

// ---------- Painel ----------
function Painel() {
  const [per, setPer] = useState('mes')
  const [tanques, setTanques] = useState<Tanque[]>([])
  const [linhas, setLinhas] = useState<LinhaPainel[]>([])
  const [carregando, setCarregando] = useState(true)
  const [ini, fim, rotulo] = periodo(per)

  useEffect(() => {
    setCarregando(true)
    Promise.all([
      supabase.from('frota_saldo_tanques').select('*').order('id'),
      supabase.rpc('frota_painel', { p_inicio: ini, p_fim: fim }),
    ]).then(([t, p]) => {
      setTanques((t.data as Tanque[]) ?? [])
      setLinhas((p.data as LinhaPainel[]) ?? [])
      setCarregando(false)
    })
  }, [per])

  const tot = useMemo(() => {
    const diesel = linhas.reduce((s, l) => s + Number(l.custo_diesel), 0)
    const manut = linhas.reduce((s, l) => s + Number(l.custo_manutencao), 0)
    const litros = linhas.reduce((s, l) => s + Number(l.litros), 0)
    const abast = linhas.reduce((s, l) => s + Number(l.abastecimentos), 0)
    const comKm = linhas.filter((l) => l.km_l != null)
    const kmTotal = comKm.reduce((s, l) => s + Number(l.km_rodado ?? 0), 0)
    const custoKmTotal = comKm.reduce((s, l) => s + Number(l.custo_diesel) + Number(l.custo_manutencao), 0)
    return { diesel, manut, litros, abast, mediaKmL: comKm.length ? comKm.reduce((s, l) => s + Number(l.km_l), 0) / comKm.length : null, custoKm: kmTotal > 0 ? custoKmTotal / kmTotal : null }
  }, [linhas])

  const frota = linhas.filter((l) => l.controle === 'km')
  const semKm = linhas.filter((l) => l.controle !== 'km' && (Number(l.litros) > 0 || Number(l.custo_manutencao) > 0))
  const maxCusto = Math.max(1, ...frota.map((l) => Number(l.custo_km ?? 0)))

  return (
    <>
      <section className="grade" aria-label="Tanques" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
        {tanques.map((t) => {
          const pct = Math.max(0, Math.min(100, (Number(t.saldo_l) / Number(t.capacidade_l)) * 100))
          const baixo = pct < t.alerta_pct
          const dias = Number(t.consumo_dia_l) > 0 ? Math.floor(Number(t.saldo_l) / Number(t.consumo_dia_l)) : null
          return (
            <div key={t.id} className="cartao tanque">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="kpi-rotulo">Tanque {t.combustivel}</span>
                <span className={`etiqueta ${baixo ? 'bloqueado' : 'ativo'}`}>{baixo ? `Abaixo de ${t.alerta_pct}%` : 'Nível normal'}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span className="kpi-valor">{num(t.saldo_l)} L</span>
                <span className="kpi-nota">de {num(t.capacidade_l)} L · {num(pct)}%</span>
              </div>
              <div className="barra"><div style={{ width: `${pct}%`, background: baixo ? 'var(--alerta)' : 'var(--acento)' }} /></div>
              <span className="kpi-nota">
                {dias != null ? `Dá para mais ou menos ${dias} dias` : 'Sem consumo registrado nos últimos 30 dias'} · preço médio {t.preco_medio ? `${brl(Number(t.preco_medio))}/L` : '—'}
              </span>
            </div>
          )
        })}
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 className="grupo-titulo">Resumo · {rotulo}</h2>
        <div className="campo" style={{ minWidth: 200 }}>
          <label htmlFor="per" className="sr-only">Período</label>
          <select id="per" value={per} onChange={(e) => setPer(e.target.value)} style={{ height: 44 }}>
            <option value="mes">Este mês</option>
            <option value="mes_passado">Mês passado</option>
            <option value="90dias">Últimos 90 dias</option>
          </select>
        </div>
      </div>

      <section className="grade" aria-label="Resumo do período" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Gasto com diesel</span><span className="kpi-valor">{brl(tot.diesel)}</span><span className="kpi-nota">{num(tot.litros)} L em {tot.abast} abastecimentos</span></div>
        <div className="cartao"><span className="kpi-rotulo">Gasto com manutenção</span><span className="kpi-valor">{brl(tot.manut)}</span><span className="kpi-nota">peças, pneus e serviços</span></div>
        <div className="cartao"><span className="kpi-rotulo">Custo total da frota</span><span className="kpi-valor">{brl(tot.diesel + tot.manut)}</span><span className="kpi-nota">diesel + manutenção</span></div>
        <div className="cartao"><span className="kpi-rotulo">Média da frota</span><span className="kpi-valor">{tot.mediaKmL ? `${num(tot.mediaKmL, 2)} km/L` : '—'}</span><span className="kpi-nota">custo médio {tot.custoKm ? `${brl(tot.custoKm)}/km` : '—'}</span></div>
      </section>

      {!carregando && tot.abast === 0 && tot.manut === 0 && (
        <div className="aviso aviso-ok">Ainda não há lançamentos no app novo para este período. As médias e o custo por km aparecem conforme os abastecimentos e manutenções forem lançados (ou depois que importarmos o histórico do 1.0).</div>
      )}

      <section className="cartao" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px 6px' }}>
          <h3>Custo por km de cada veículo</h3>
          <p>(diesel + manutenção) ÷ km rodados no período · do mais caro para o mais barato</p>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Veículo</th><th>Diesel</th><th>Km rodados</th><th>Média</th><th>Diesel/km</th><th>Manutenção/km</th><th>Total/km</th><th style={{ minWidth: 120 }}></th></tr></thead>
            <tbody>
              {frota.map((l) => {
                const km = Number(l.km_rodado ?? 0)
                return (
                  <tr key={l.veiculo_id}>
                    <td><strong>{l.placa ?? '—'}</strong><br /><span className="kpi-nota">{l.descricao}</span></td>
                    <td>{l.combustivel}</td>
                    <td>{l.km_rodado ? `${num(l.km_rodado)} km` : '—'}</td>
                    <td>{l.km_l ? `${num(l.km_l, 2)} km/L` : '—'}</td>
                    <td>{km > 0 ? brl(Number(l.custo_diesel) / km) : '—'}</td>
                    <td>{km > 0 ? brl(Number(l.custo_manutencao) / km) : '—'}</td>
                    <td><strong>{l.custo_km ? brl(Number(l.custo_km)) : '—'}</strong></td>
                    <td><div className="barra fina"><div style={{ width: `${(Number(l.custo_km ?? 0) / maxCusto) * 100}%`, background: 'var(--acento)' }} /></div></td>
                  </tr>
                )
              })}
              {frota.length === 0 && <tr><td colSpan={8} className="vazio">Nenhum veículo com controle de km.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {semKm.length > 0 && (
        <section className="cartao" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px 6px' }}>
            <h3>Sem controle de km</h3>
            <p>Diretoria e equipamentos: só o gasto, sem custo por km</p>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Veículo</th><th>Diesel</th><th>Litros</th><th>Gasto diesel</th><th>Manutenção</th></tr></thead>
              <tbody>
                {semKm.map((l) => (
                  <tr key={l.veiculo_id}>
                    <td><strong>{l.placa ?? l.descricao}</strong>{l.placa && <><br /><span className="kpi-nota">{l.descricao}</span></>}</td>
                    <td>{l.combustivel}</td><td>{num(l.litros)} L</td><td>{brl(Number(l.custo_diesel))}</td><td>{brl(Number(l.custo_manutencao))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  )
}

// ---------- Veículos ----------
const VAZIO_V: Omit<Veiculo, 'id'> = { placa: '', descricao: '', ano: null, combustivel: 'S10', controle: 'km', tipo: 'veiculo', diretoria: false, ativo: true }

function Veiculos({ gerenciar }: { gerenciar: boolean }) {
  const [lista, setLista] = useState<Veiculo[]>([])
  const [edit, setEdit] = useState<(Omit<Veiculo, 'id'> & { id?: number }) | null>(null)
  const [erro, setErro] = useState('')

  async function carregar() {
    const { data } = await supabase.from('frota_veiculos').select('*').order('ativo', { ascending: false }).order('combustivel').order('placa')
    setLista((data as Veiculo[]) ?? [])
  }
  useEffect(() => { carregar() }, [])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!edit) return
    setErro('')
    const placa = (edit.placa ?? '').toUpperCase().replace(/\s/g, '')
    if (edit.tipo === 'veiculo' && !/^[A-Z]{3}-?[0-9][A-Z0-9][0-9]{2}$/.test(placa)) { setErro('Placa inválida. Ex.: ABC-1D23 ou ABC-1234.'); return }
    if (edit.descricao.trim().length < 2) { setErro('Informe o modelo do veículo.'); return }
    const dados = { ...edit, placa: placa ? (placa.includes('-') ? placa : `${placa.slice(0, 3)}-${placa.slice(3)}`) : null, descricao: edit.descricao.trim(), ano: edit.ano || null }
    delete (dados as { id?: number }).id
    const { error } = edit.id
      ? await supabase.from('frota_veiculos').update(dados).eq('id', edit.id)
      : await supabase.from('frota_veiculos').insert(dados)
    if (error) { setErro(error.code === '23505' ? 'Já existe um veículo com essa placa.' : 'Não foi possível salvar.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'abastecimento', p_acao: edit.id ? 'editou_veiculo' : 'cadastrou_veiculo', p_detalhes: { placa: dados.placa, descricao: dados.descricao } })
    setEdit(null)
    carregar()
  }

  async function excluir(v: Veiculo) {
    if (!window.confirm(`Excluir ${v.placa ?? v.descricao}? Essa ação não pode ser desfeita.`)) return
    setErro('')
    const { error } = await supabase.from('frota_veiculos').delete().eq('id', v.id)
    if (error) { setErro(error.code === '23503' ? `${v.placa ?? v.descricao} já tem lançamentos e não pode ser excluído. Use "Desativar" para tirá-lo da lista.` : 'Não foi possível excluir.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'abastecimento', p_acao: 'excluiu_veiculo', p_detalhes: { placa: v.placa, descricao: v.descricao } })
    carregar()
  }

  return (
    <>
      {gerenciar && !edit && <div><button className="botao" type="button" onClick={() => { setEdit({ ...VAZIO_V }); setErro('') }}>+ Novo veículo</button></div>}
      {edit && (
        <Janela fechar={() => setEdit(null)} rotulo="Veículo" largura={820}>
        <form className="cartao form" onSubmit={salvar} noValidate>
          <h3>{edit.id ? 'Editar veículo' : 'Novo veículo'}</h3>
          <div className="form-linha">
            <div className="campo curto"><label htmlFor="v-tipo">Tipo</label>
              <select id="v-tipo" value={edit.tipo} onChange={(e) => setEdit({ ...edit, tipo: e.target.value, controle: e.target.value === 'equipamento' ? 'nenhum' : edit.controle })}>
                <option value="veiculo">Veículo</option><option value="equipamento">Equipamento</option>
              </select></div>
            <div className="campo curto"><label htmlFor="v-placa">Placa</label>
              <input id="v-placa" placeholder="ABC-1D23" value={edit.placa ?? ''} onChange={(e) => setEdit({ ...edit, placa: e.target.value.toUpperCase() })} /></div>
            <div className="campo"><label htmlFor="v-desc">Modelo / descrição</label>
              <input id="v-desc" placeholder="Ex.: VW 24.280" value={edit.descricao} onChange={(e) => setEdit({ ...edit, descricao: e.target.value })} /></div>
            <div className="campo curto"><label htmlFor="v-ano">Ano</label>
              <input id="v-ano" inputMode="numeric" value={edit.ano ?? ''} onChange={(e) => setEdit({ ...edit, ano: e.target.value ? Number(e.target.value.replace(/\D/g, '').slice(0, 4)) : null })} /></div>
          </div>
          <div className="form-linha">
            <div className="campo curto"><label htmlFor="v-comb">Diesel</label>
              <select id="v-comb" value={edit.combustivel} onChange={(e) => setEdit({ ...edit, combustivel: e.target.value })}><option>S10</option><option>S500</option></select></div>
            <div className="campo curto"><label htmlFor="v-ctrl">Controle</label>
              <select id="v-ctrl" value={edit.controle} onChange={(e) => setEdit({ ...edit, controle: e.target.value })}>
                {Object.entries(CONTROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></div>
            <label className="checkbox"><input type="checkbox" checked={edit.diretoria} onChange={(e) => setEdit({ ...edit, diretoria: e.target.checked })} /> Diretoria</label>
            <label className="checkbox"><input type="checkbox" checked={edit.ativo} onChange={(e) => setEdit({ ...edit, ativo: e.target.checked })} /> Ativo</label>
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="botao" type="submit">Salvar</button>
            <button className="botao-sec" type="button" style={{ height: 52 }} onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </form>
              </Janela>
      )}
      {!edit && erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div className="tabela-box">
        <table>
          <thead><tr><th>Placa</th><th>Modelo</th><th>Ano</th><th>Diesel</th><th>Controle</th><th>Situação</th>{gerenciar && <th></th>}</tr></thead>
          <tbody>
            {lista.map((v) => (
              <tr key={v.id} style={{ opacity: v.ativo ? 1 : 0.55 }}>
                <td><strong>{v.placa ?? '—'}</strong></td>
                <td>{v.descricao}{v.diretoria && <span className="etiqueta pendente" style={{ marginLeft: 8 }}>Diretoria</span>}{v.tipo === 'equipamento' && <span className="etiqueta ativo" style={{ marginLeft: 8 }}>Equipamento</span>}</td>
                <td>{v.ano ?? '—'}</td><td>{v.combustivel}</td><td>{CONTROLE[v.controle]}</td>
                <td><span className={`etiqueta ${v.ativo ? 'ativo' : 'inativa'}`}>{v.ativo ? 'ativo' : 'inativo'}</span></td>
                {gerenciar && <td><div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="botao-sec" type="button" onClick={() => { setEdit({ ...v }); setErro('') }}>Editar</button>
                  <button className="botao-sec botao-perigo" type="button" onClick={() => excluir(v)}>Excluir</button>
                </div></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

// ---------- Motoristas ----------
function Motoristas({ gerenciar }: { gerenciar: boolean }) {
  const [lista, setLista] = useState<Motorista[]>([])
  const [edit, setEdit] = useState<(Omit<Motorista, 'id'> & { id?: number }) | null>(null)
  const [erro, setErro] = useState('')

  async function carregar() {
    const { data } = await supabase.from('frota_motoristas').select('*').order('ativo', { ascending: false }).order('diretoria').order('nome')
    setLista((data as Motorista[]) ?? [])
  }
  useEffect(() => { carregar() }, [])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!edit) return
    setErro('')
    const nome = edit.nome.trim().replace(/\s+/g, ' ')
    if (nome.length < 2) { setErro('Informe o nome.'); return }
    const dados = { nome, diretoria: edit.diretoria, ativo: edit.ativo }
    const { error } = edit.id
      ? await supabase.from('frota_motoristas').update(dados).eq('id', edit.id)
      : await supabase.from('frota_motoristas').insert(dados)
    if (error) { setErro(error.code === '23505' ? 'Já existe um motorista com esse nome.' : 'Não foi possível salvar.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'abastecimento', p_acao: edit.id ? 'editou_motorista' : 'cadastrou_motorista', p_detalhes: { nome } })
    setEdit(null)
    carregar()
  }

  async function excluir(m: Motorista) {
    if (!window.confirm(`Excluir ${m.nome}? Essa ação não pode ser desfeita.`)) return
    setErro('')
    const { error } = await supabase.from('frota_motoristas').delete().eq('id', m.id)
    if (error) { setErro(error.code === '23503' ? `${m.nome} já tem abastecimentos lançados e não pode ser excluído. Use "Desativar".` : 'Não foi possível excluir.'); return }
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'abastecimento', p_acao: 'excluiu_motorista', p_detalhes: { nome: m.nome } })
    carregar()
  }

  return (
    <>
      {gerenciar && !edit && <div><button className="botao" type="button" onClick={() => { setEdit({ nome: '', diretoria: false, ativo: true }); setErro('') }}>+ Novo motorista</button></div>}
      {edit && (
        <Janela fechar={() => setEdit(null)} rotulo="Motorista" largura={820}>
        <form className="cartao form" onSubmit={salvar} noValidate>
          <h3>{edit.id ? 'Editar motorista' : 'Novo motorista'}</h3>
          <div className="form-linha">
            <div className="campo" style={{ flex: '2 1 280px' }}><label htmlFor="m-nome">Nome (pode incluir o apelido entre parênteses)</label>
              <input id="m-nome" value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></div>
            <label className="checkbox"><input type="checkbox" checked={edit.diretoria} onChange={(e) => setEdit({ ...edit, diretoria: e.target.checked })} /> Diretoria</label>
            <label className="checkbox"><input type="checkbox" checked={edit.ativo} onChange={(e) => setEdit({ ...edit, ativo: e.target.checked })} /> Ativo</label>
          </div>
          {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="botao" type="submit">Salvar</button>
            <button className="botao-sec" type="button" style={{ height: 52 }} onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </form>
              </Janela>
      )}
      {!edit && erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div className="tabela-box">
        <table>
          <thead><tr><th>Nome</th><th>Situação</th>{gerenciar && <th></th>}</tr></thead>
          <tbody>
            {lista.map((m) => (
              <tr key={m.id} style={{ opacity: m.ativo ? 1 : 0.55 }}>
                <td><strong>{m.nome}</strong>{m.diretoria && <span className="etiqueta pendente" style={{ marginLeft: 8 }}>Diretoria</span>}</td>
                <td><span className={`etiqueta ${m.ativo ? 'ativo' : 'inativa'}`}>{m.ativo ? 'ativo' : 'inativo'}</span></td>
                {gerenciar && <td><div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="botao-sec" type="button" onClick={() => { setEdit({ ...m }); setErro('') }}>Editar</button>
                  <button className="botao-sec botao-perigo" type="button" onClick={() => excluir(m)}>Excluir</button>
                </div></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
