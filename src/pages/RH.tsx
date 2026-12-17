import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { readSheet } from 'read-excel-file/browser'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { brl } from '../hort/comum'
import { FolhaTermo, cpfFmt, type Colaborador, type FilialTermo } from '../rh/TermoAditivo'

// Recursos Humanos: cadastro de colaboradores (importado da folha) e termo aditivo 5x2 preenchido sozinho.
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) }
function cpfValido(c: string) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10])
}
const textoCel = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim())
function dataISO(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10)
  const s = textoCel(v)
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  if (/^\d{5}$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000); return d.toISOString().slice(0, 10) } // número de data do Excel
  return null
}
function valorBR(v: unknown): number | null {
  if (typeof v === 'number') return v
  const s = textoCel(v).replace(/[R$\s]/g, '')
  if (!s) return null
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) ? n : null
}
function lerCsv(txt: string): string[][] {
  const sep = (txt.split('\n')[0].match(/;/g)?.length ?? 0) >= (txt.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  return txt.split(/\r?\n/).filter((l) => l.trim()).map((l) => {
    const out: string[] = []; let cur = '', q = false
    for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = '' } else cur += ch }
    out.push(cur); return out.map((x) => x.trim())
  })
}

// colunas que o sistema reconhece sozinho pelo título
const CAMPOS = [
  { id: 'nome', nome: 'Nome', teste: (h: string) => /^nome|colaborador|funcionario|empregado/.test(h) && !/empresa|mae|pai|social/.test(h) },
  { id: 'cpf', nome: 'CPF', teste: (h: string) => /cpf/.test(h) },
  { id: 'ctps', nome: 'CTPS (nº)', teste: (h: string) => /ctps|carteira/.test(h) && !/serie|uf/.test(h) },
  { id: 'ctps_serie', nome: 'CTPS (série)', teste: (h: string) => /serie/.test(h) },
  { id: 'admissao', nome: 'Admissão', teste: (h: string) => /admiss/.test(h) },
  { id: 'cargo', nome: 'Cargo / função', teste: (h: string) => /cargo|funcao/.test(h) },
  { id: 'setor', nome: 'Setor', teste: (h: string) => /setor|departamento|secao|lotacao/.test(h) },
  { id: 'salario', nome: 'Salário', teste: (h: string) => /salario|remuneracao/.test(h) },
  { id: 'loja', nome: 'Loja / filial', teste: (h: string) => /loja|filial|estabelecimento|unidade/.test(h) },
] as const
type CampoId = typeof CAMPOS[number]['id']

export default function RH() {
  const { nivel } = useAuth()
  const gerenciar = nivel('rh') === 'gerenciar'
  const [aba, setAba] = useState<'colab' | 'termo'>('colab')
  const [lista, setLista] = useState<Colaborador[] | null>(null)
  const [filiais, setFiliais] = useState<FilialTermo[]>([])
  const carregar = async () => {
    const [c, f] = await Promise.all([
      supabase.from('rh_colaboradores').select('*').order('nome'),
      supabase.from('filiais').select('id, codigo, nome, cidade, endereco, cnpj, razao_social').order('codigo'),
    ])
    setLista((c.data as Colaborador[]) ?? []); setFiliais((f.data as FilialTermo[]) ?? [])
  }
  useEffect(() => { if (gerenciar) carregar() }, [gerenciar])

  if (!gerenciar) return (
    <>
      <header className="cabecalho"><span>Administrativo</span><h1>Recursos Humanos</h1></header>
      <div className="cartao"><p>Os dados do RH são restritos à equipe de RH e ao master.</p></div>
    </>
  )
  return (
    <>
      <header className="cabecalho">
        <span>Administrativo · acesso restrito ao RH</span>
        <h1>Recursos <em>Humanos</em></h1>
      </header>
      <div className="abas" role="tablist">
        <button type="button" role="tab" aria-selected={aba === 'colab'} className={`aba${aba === 'colab' ? ' ativo' : ''}`} onClick={() => setAba('colab')}>👥 Colaboradores{lista ? ` · ${lista.filter((c) => c.ativo).length}` : ''}</button>
        <button type="button" role="tab" aria-selected={aba === 'termo'} className={`aba${aba === 'termo' ? ' ativo' : ''}`} onClick={() => setAba('termo')}>📄 Termo aditivo 5x2</button>
      </div>
      {lista === null ? <p className="kpi-nota">Carregando…</p>
        : aba === 'colab' ? <Colaboradores lista={lista} filiais={filiais} recarregar={carregar} />
          : <Termo lista={lista.filter((c) => c.ativo)} filiais={filiais} recarregar={carregar} />}
    </>
  )
}

function Colaboradores({ lista, filiais, recarregar }: { lista: Colaborador[]; filiais: FilialTermo[]; recarregar: () => void }) {
  const [busca, setBusca] = useState('')
  const [loja, setLoja] = useState('')
  const [modo, setModo] = useState<'' | 'importar' | 'novo' | number>('')
  const nomeF = (id: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : 'Sem loja' }
  const b = semAcento(busca)
  const vis = lista.filter((c) => (!loja || String(c.filial_id ?? '') === loja) && (!b || semAcento(`${c.nome} ${c.cpf} ${c.cargo ?? ''} ${c.setor ?? ''}`).includes(b)))
  const editando = typeof modo === 'number' ? lista.find((c) => c.id === modo) : undefined
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="botao" onClick={() => setModo('importar')}>📥 Importar planilha</button>
        <button type="button" className="botao-sec" onClick={() => setModo('novo')}>+ Colaborador</button>
      </div>
      {modo === 'importar' && <Importar filiais={filiais} lista={lista} fechar={() => setModo('')} feito={() => { setModo(''); recarregar() }} />}
      {(modo === 'novo' || editando) && <FormColab atual={editando} filiais={filiais} fechar={() => setModo('')} feito={() => { setModo(''); recarregar() }} />}
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <div className="campo"><label htmlFor="rh-busca">Buscar</label><input id="rh-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, CPF, cargo ou setor" /></div>
        <div className="campo"><label htmlFor="rh-loja">Loja</label>
          <select id="rh-loja" value={loja} onChange={(e) => setLoja(e.target.value)}>
            <option value="">Todas</option>
            {filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
          </select></div>
      </div>
      {lista.length === 0 ? <div className="cartao"><p>Nenhum colaborador ainda. Use <strong>📥 Importar planilha</strong> com a lista da folha (nome, CPF, CTPS, admissão, cargo, setor, salário e loja).</p></div> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
          {vis.map((c) => (
            <li key={c.id} className={`linha-tom${c.ativo ? '' : ' tom-recusa'}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span>
                <strong>{c.nome}</strong>{!c.ativo && ' · inativo'}<br />
                <span className="kpi-nota">{[c.cargo, c.setor, nomeF(c.filial_id)].filter(Boolean).join(' · ')} · CPF {cpfFmt(c.cpf)}{c.salario != null ? ` · ${brl(Number(c.salario))}` : ''}</span>
              </span>
              <button type="button" className="botao-sec" onClick={() => setModo(c.id)}>✏️ Editar</button>
            </li>
          ))}
          {vis.length === 0 && <li className="kpi-nota">Ninguém encontrado.</li>}
        </ul>
      )}
    </>
  )
}

function FormColab({ atual, filiais, fechar, feito }: { atual?: Colaborador; filiais: FilialTermo[]; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const v = (x: string | null | undefined) => x ?? ''
  const [f, setF] = useState({
    nome: v(atual?.nome), cpf: atual ? cpfFmt(atual.cpf) : '', ctps: v(atual?.ctps), admissao: v(atual?.admissao), cargo: v(atual?.cargo), setor: v(atual?.setor),
    salario: atual?.salario != null ? String(atual.salario).replace('.', ',') : '', filial_id: atual?.filial_id ? String(atual.filial_id) : '',
    turno: v(atual?.turno), dias_trabalho: v(atual?.dias_trabalho), dias_repouso: v(atual?.dias_repouso), entrada: v(atual?.entrada),
    intervalo_inicio: v(atual?.intervalo_inicio), intervalo_fim: v(atual?.intervalo_fim), saida: v(atual?.saida), domingo_inicio: v(atual?.domingo_inicio), domingo_fim: v(atual?.domingo_fim),
    ativo: atual?.ativo ?? true,
  })
  const [erro, setErro] = useState('')
  const campo = (k: keyof typeof f, rot: string, props: Record<string, unknown> = {}, curto = false) => (
    <div className={`campo${curto ? ' curto' : ''}`}><label htmlFor={`rh-${k}`}>{rot}</label>
      <input id={`rh-${k}`} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></div>
  )
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const cpf = f.cpf.replace(/\D/g, '')
    if (f.nome.trim().length < 3) { setErro('Informe o nome.'); return }
    if (!cpfValido(cpf)) { setErro('CPF inválido.'); return }
    const sal = f.salario.trim() ? valorBR(f.salario) : null
    if (f.salario.trim() && (sal == null || sal < 0)) { setErro('Salário inválido. Ex.: 1.850,00'); return }
    const n = (s: string) => s.trim() || null
    const dados = {
      nome: f.nome.trim().toUpperCase(), cpf, ctps: n(f.ctps), admissao: f.admissao || null, cargo: n(f.cargo), setor: n(f.setor), salario: sal,
      filial_id: f.filial_id ? Number(f.filial_id) : null, turno: n(f.turno), dias_trabalho: n(f.dias_trabalho), dias_repouso: n(f.dias_repouso),
      entrada: n(f.entrada), intervalo_inicio: n(f.intervalo_inicio), intervalo_fim: n(f.intervalo_fim), saida: n(f.saida), domingo_inicio: n(f.domingo_inicio), domingo_fim: n(f.domingo_fim), ativo: f.ativo,
    }
    const { error } = atual ? await supabase.from('rh_colaboradores').update(dados).eq('id', atual.id) : await supabase.from('rh_colaboradores').insert(dados)
    if (error) { setErro(error.code === '23505' ? 'Já existe colaborador com este CPF.' : 'Não foi possível salvar.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate style={{ border: '2px solid var(--acento)' }}>
      <h3>{atual ? `✏️ ${atual.nome}` : '+ Novo colaborador'}</h3>
      {campo('nome', 'Nome completo')}
      <div className="form-linha">{campo('cpf', 'CPF', { inputMode: 'numeric' }, true)}{campo('ctps', 'CTPS nº / série', {}, true)}{campo('admissao', 'Admissão', { type: 'date' }, true)}</div>
      <div className="form-linha">{campo('cargo', 'Cargo / função')}{campo('setor', 'Setor')}</div>
      <div className="form-linha">
        {campo('salario', 'Salário (R$)', { inputMode: 'decimal', placeholder: '0,00' }, true)}
        <div className="campo"><label htmlFor="rh-filial">Loja</label>
          <select id="rh-filial" value={f.filial_id} onChange={(e) => setF({ ...f, filial_id: e.target.value })}>
            <option value="">—</option>{filiais.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nome}</option>)}
          </select></div>
      </div>
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>🕒 Horário inicial (cláusula quarta do termo) · opcional</summary>
        <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          {campo('turno', 'Turno', { placeholder: 'Ex.: Manhã' })}
          <div className="form-linha">{campo('dias_trabalho', 'Dias de trabalho', { placeholder: 'Ex.: segunda a sexta' })}{campo('dias_repouso', 'Dias de repouso', { placeholder: 'Ex.: sábado e domingo' })}</div>
          <div className="form-linha">{campo('entrada', 'Entrada', { placeholder: '07:00' }, true)}{campo('intervalo_inicio', 'Intervalo das', { placeholder: '11:00' }, true)}{campo('intervalo_fim', 'às', { placeholder: '12:00' }, true)}{campo('saida', 'Saída', { placeholder: '16:24' }, true)}</div>
          <div className="form-linha">{campo('domingo_inicio', 'Domingos das', { placeholder: '07:00' }, true)}{campo('domingo_fim', 'às', { placeholder: '13:00' }, true)}</div>
          <p className="kpi-nota">O que ficar em branco sai no termo com a linha para preencher à mão.</p>
        </div>
      </details>
      {atual && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Colaborador ativo</label>}
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="botao">Salvar</button><button type="button" className="botao-sec" onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

interface Linha { ok: boolean; erro?: string; dados?: Record<string, unknown>; nome: string; existe: boolean }
function Importar({ filiais, lista, fechar, feito }: { filiais: FilialTermo[]; lista: Colaborador[]; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const [tabela, setTabela] = useState<unknown[][] | null>(null)
  const [mapa, setMapa] = useState<Record<CampoId, number>>({} as Record<CampoId, number>)
  const [lojaPadrao, setLojaPadrao] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null)
  const [salvando, setSalvando] = useState(false)

  async function ler(arquivo: File) {
    setMsg(null)
    let t: unknown[][]
    try { t = /\.xlsx$/i.test(arquivo.name) ? (await readSheet(arquivo)) as unknown[][] : lerCsv(await arquivo.text()) }
    catch { setMsg({ tipo: 'erro', texto: 'Não consegui ler o arquivo. Use .xlsx ou .csv.' }); return }
    // acha a linha de títulos (a primeira que tem "nome" e "cpf")
    const ini = t.findIndex((l) => { const h = l.map((x) => semAcento(textoCel(x))); return h.some((x) => /nome|colaborador|funcionario/.test(x)) && h.some((x) => /cpf/.test(x)) })
    if (ini < 0) { setMsg({ tipo: 'erro', texto: 'Não achei a linha de títulos com "Nome" e "CPF".' }); return }
    const cab = t[ini].map((x) => semAcento(textoCel(x)))
    const m = {} as Record<CampoId, number>
    for (const c of CAMPOS) { const i = cab.findIndex((h, idx) => c.teste(h) && !Object.values(m).includes(idx)); if (i >= 0) m[c.id] = i }
    setMapa(m); setTabela(t.slice(ini))
  }
  const cab = tabela?.[0].map(textoCel) ?? []
  const linhas: Linha[] = (tabela?.slice(1) ?? []).filter((l) => l.some((x) => textoCel(x))).map((l) => {
    const pega = (k: CampoId) => (mapa[k] != null ? l[mapa[k]] : undefined)
    const nome = textoCel(pega('nome')).replace(/\s+/g, ' ').toUpperCase()
    const cpf = textoCel(pega('cpf')).replace(/\D/g, '').padStart(11, '0')
    if (nome.length < 3) return { ok: false, erro: 'sem nome', nome: nome || '(sem nome)', existe: false }
    if (!cpfValido(cpf)) return { ok: false, erro: 'CPF inválido', nome, existe: false }
    const lj = semAcento(textoCel(pega('loja')))
    const fil = lj ? filiais.find((f) => lj === semAcento(f.codigo) || lj === String(Number(f.codigo)) || lj.includes(semAcento(f.nome)) || (f.cidade && lj.includes(semAcento(f.cidade)))) : undefined
    const ctps = [textoCel(pega('ctps')), textoCel(pega('ctps_serie'))].filter(Boolean).join(' / série ')
    const dados: Record<string, unknown> = { nome, cpf }
    if (ctps) dados.ctps = ctps
    const adm = dataISO(pega('admissao')); if (adm) dados.admissao = adm
    const cargo = textoCel(pega('cargo')); if (cargo) dados.cargo = cargo.toUpperCase()
    const setor = textoCel(pega('setor')); if (setor) dados.setor = setor.toUpperCase()
    const sal = valorBR(pega('salario')); if (sal != null) dados.salario = sal
    const filialId = fil?.id ?? (lojaPadrao ? Number(lojaPadrao) : null); if (filialId) dados.filial_id = filialId
    return { ok: true, dados, nome, existe: lista.some((c) => c.cpf === cpf) }
  })
  const validas = linhas.filter((l) => l.ok)

  async function gravar() {
    if (simulando) { setMsg({ tipo: 'erro', texto: 'Modo "Ver como": nada é gravado.' }); return }
    setSalvando(true)
    // um CPF por linha; repetido na planilha vale o último
    const porCpf = new Map(validas.map((l) => [l.dados!.cpf as string, l.dados!]))
    const { error } = await supabase.from('rh_colaboradores').upsert([...porCpf.values()], { onConflict: 'cpf' })
    setSalvando(false)
    if (error) { setMsg({ tipo: 'erro', texto: 'Não foi possível gravar. Confira a planilha.' }); return }
    feito()
  }

  return (
    <section className="cartao form" style={{ border: '2px solid var(--acento)', gap: 10 }}>
      <h3 style={{ margin: 0 }}>📥 Importar colaboradores</h3>
      <p className="kpi-nota">Planilha .xlsx ou .csv da folha com uma linha por colaborador. O sistema reconhece as colunas pelo título (Nome, CPF, CTPS, Série, Admissão, Cargo/Função, Setor, Salário, Loja). Quem já está cadastrado (mesmo CPF) é atualizado.</p>
      <input type="file" accept=".xlsx,.csv" onChange={(e) => { const a = e.target.files?.[0]; if (a) ler(a); e.target.value = '' }} />
      {msg && <div className={`aviso ${msg.tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'}`}>{msg.texto}</div>}
      {tabela && (
        <>
          <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
            {CAMPOS.map((c) => (
              <div key={c.id} className="campo"><label htmlFor={`map-${c.id}`}>{c.nome}</label>
                <select id={`map-${c.id}`} value={mapa[c.id] ?? ''} onChange={(e) => setMapa({ ...mapa, [c.id]: e.target.value === '' ? undefined as unknown as number : Number(e.target.value) })}>
                  <option value="">— não tem —</option>{cab.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}
                </select></div>
            ))}
            {mapa.loja == null && (
              <div className="campo"><label htmlFor="map-loja-padrao">Loja de todos (sem coluna loja)</label>
                <select id="map-loja-padrao" value={lojaPadrao} onChange={(e) => setLojaPadrao(e.target.value)}>
                  <option value="">—</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
                </select></div>
            )}
          </div>
          <p><strong>{validas.length}</strong> pronto(s) para gravar ({validas.filter((l) => l.existe).length} atualização(ões)) · <strong>{linhas.length - validas.length}</strong> com problema</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4, maxHeight: 320, overflow: 'auto' }}>
            {linhas.map((l, i) => (
              <li key={i} className={`linha-tom ${l.ok ? 'tom-ok' : 'tom-recusa'}`} style={{ fontSize: 14 }}>
                {l.ok ? '✔' : '✖'} {l.nome}{l.ok ? ` · ${[l.dados!.cargo, l.dados!.salario != null ? brl(Number(l.dados!.salario)) : null].filter(Boolean).join(' · ')}${l.existe ? ' · atualiza' : ''}` : ` · ${l.erro}`}
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="botao" disabled={!validas.length || salvando} onClick={gravar}>{salvando ? 'Gravando…' : `Gravar ${validas.length} colaborador(es)`}</button>
            <button type="button" className="botao-sec" onClick={fechar}>Cancelar</button>
          </div>
        </>
      )}
      {!tabela && <button type="button" className="botao-sec" style={{ justifySelf: 'start' }} onClick={fechar}>Cancelar</button>}
    </section>
  )
}

function Termo({ lista, filiais, recarregar }: { lista: Colaborador[]; filiais: FilialTermo[]; recarregar: () => void }) {
  const { usuario, simulando } = useAuth()
  const master = usuario?.papel === 'master'
  const [loja, setLoja] = useState('')
  const [busca, setBusca] = useState('')
  const [data, setData] = useState(hojeISO())
  const [imprimir, setImprimir] = useState<Colaborador[] | null>(null)
  const [editLoja, setEditLoja] = useState<FilialTermo | null>(null)
  const b = semAcento(busca)
  const vis = lista.filter((c) => (!loja || String(c.filial_id ?? '') === loja) && (!b || semAcento(`${c.nome} ${c.cpf}`).includes(b)))
  const lojasUsadas = filiais.filter((f) => lista.some((c) => c.filial_id === f.id))
  const faltaLoja = lojasUsadas.filter((f) => !f.endereco || !f.cnpj)

  useEffect(() => {
    if (!imprimir) return
    document.body.classList.add('com-termo')
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setImprimir(null) }
    window.addEventListener('keydown', esc)
    return () => { document.body.classList.remove('com-termo'); window.removeEventListener('keydown', esc) }
  }, [imprimir])

  async function salvarLoja(e: FormEvent) {
    e.preventDefault()
    if (!editLoja || simulando) return
    await supabase.from('filiais').update({ razao_social: editLoja.razao_social?.trim() || null, endereco: editLoja.endereco?.trim() || null, cnpj: editLoja.cnpj?.replace(/\D/g, '') || null, cidade: editLoja.cidade?.trim() || null }).eq('id', editLoja.id)
    setEditLoja(null); recarregar()
  }

  return (
    <>
      {faltaLoja.length > 0 && (
        <div className="aviso aviso-alerta">
          ⚠️ Falta endereço ou CNPJ de: {faltaLoja.map((f) => `${f.codigo} · ${f.nome}`).join(', ')}. No termo esses campos saem em branco.
          {master ? ' Toque na loja abaixo para completar.' : ' Peça ao master para completar.'}
        </div>
      )}
      {master && lojasUsadas.length > 0 && (
        <details className="cartao">
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>🏪 Dados das lojas no termo (razão social, cidade, endereço, CNPJ)</summary>
          <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 6 }}>
            {lojasUsadas.map((f) => (
              <li key={f.id} className="linha-tom" style={{ display: 'grid', gap: 6 }}>
                {editLoja?.id === f.id ? (
                  <form className="form" onSubmit={salvarLoja} style={{ display: 'grid', gap: 6 }}>
                    <strong>{f.codigo} · {f.nome}</strong>
                    <div className="form-linha">
                      <div className="campo curto"><label htmlFor="lj-cid">Cidade</label><input id="lj-cid" value={editLoja.cidade ?? ''} onChange={(e) => setEditLoja({ ...editLoja, cidade: e.target.value })} /></div>
                      <div className="campo curto"><label htmlFor="lj-cnpj">CNPJ</label><input id="lj-cnpj" inputMode="numeric" value={editLoja.cnpj ?? ''} onChange={(e) => setEditLoja({ ...editLoja, cnpj: e.target.value })} /></div>
                    </div>
                    <div className="campo"><label htmlFor="lj-rz">Razão social</label><input id="lj-rz" value={editLoja.razao_social ?? ''} onChange={(e) => setEditLoja({ ...editLoja, razao_social: e.target.value })} placeholder="VENDRAMINI FILHOS LTDA" /></div>
                    <div className="campo"><label htmlFor="lj-end">Endereço</label><input id="lj-end" value={editLoja.endereco ?? ''} onChange={(e) => setEditLoja({ ...editLoja, endereco: e.target.value })} placeholder="Rua, número, bairro" /></div>
                    <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="botao">Salvar</button><button type="button" className="botao-sec" onClick={() => setEditLoja(null)}>Cancelar</button></div>
                  </form>
                ) : (
                  <button type="button" className="link-linha" style={{ textAlign: 'left' }} onClick={() => setEditLoja(f)}>
                    <strong>{f.codigo} · {f.nome}</strong> · {f.razao_social ?? <em>razão social do modelo</em>} · {f.cidade ?? 'sem cidade'} · {f.endereco ?? <em>sem endereço</em>} · {f.cnpj ? `CNPJ ${f.cnpj}` : <em>sem CNPJ</em>} ✏️
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <section className="cartao form" style={{ gap: 10 }}>
        <div className="form-linha" style={{ alignItems: 'end' }}>
          <div className="campo"><label htmlFor="tm-loja">Loja</label>
            <select id="tm-loja" value={loja} onChange={(e) => setLoja(e.target.value)}>
              <option value="">Todas</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
            </select></div>
          <div className="campo"><label htmlFor="tm-busca">Colaborador</label><input id="tm-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou CPF" /></div>
          <div className="campo curto"><label htmlFor="tm-data">Data do termo</label><input id="tm-data" type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
        </div>
        <button type="button" className="botao" disabled={!vis.length} onClick={() => setImprimir(vis)} style={{ justifySelf: 'start' }}>🖨️ Imprimir {vis.length === lista.length ? 'todos' : 'os da lista'} ({vis.length})</button>
      </section>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {vis.map((c) => (
          <li key={c.id} className="linha-tom" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span><strong>{c.nome}</strong><br /><span className="kpi-nota">{[c.cargo, c.setor].filter(Boolean).join(' · ')}{!c.turno ? ' · horário em branco' : ''}</span></span>
            <button type="button" className="botao-sec" onClick={() => setImprimir([c])}>🖨️ Imprimir</button>
          </li>
        ))}
      </ul>
      {imprimir && createPortal(
        <div className="termo-fundo" role="dialog" aria-label="Termo aditivo">
          <div className="os-barra">
            <strong>{imprimir.length === 1 ? imprimir[0].nome : `${imprimir.length} termos`}</strong>
            <span style={{ flex: 1 }} />
            <button type="button" className="botao" onClick={() => window.print()}>🖨️ Imprimir / salvar PDF</button>
            <button type="button" className="botao-sec" onClick={() => setImprimir(null)}>✕ Fechar</button>
          </div>
          {imprimir.map((c) => <FolhaTermo key={c.id} c={c} filial={filiais.find((f) => f.id === c.filial_id)} data={data} />)}
        </div>,
        document.body,
      )}
    </>
  )
}
