import { useEffect, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { readSheet } from 'read-excel-file/browser'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { brl } from '../hort/comum'
import { FolhaTermo, cpfFmt, type Colaborador, type FilialTermo, type EmpresaRH } from '../rh/TermoAditivo'
import { linhasDoPdf, linhasComPosicao, lerRelatorio, lerSetores, ehRelatorioGeral, empresaDoRelatorio, detectarTipo, type ItemLido, type EmpresaLida } from '../rh/relatoriosFolha'
import { lerEscalaHtml, ehEscalaHtml, type EscalaHtml } from '../rh/escalaHtml'
import { lerEscalaPdf, ehEscalaPdf } from '../rh/escalaPdf'
import Janela from '../components/Janela'

// Recursos Humanos: cadastro de colaboradores (importado da folha) e termo aditivo 5x2 preenchido sozinho.
// pendente: entrou pela escala e ainda não veio nos relatórios da folha (sem matrícula e sem CPF)
const pendente = (c: { matricula?: string | null; cpf: string | null }) => !c.matricula && !c.cpf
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

// as planilhas da folha vêm separadas: cada tipo traz o nome e um ou mais dados
type Tipo = 'relacao' | 'setor' | 'cargos' | 'cpf' | 'ctps' | 'admissao' | 'escala'
const TIPOS: Record<Tipo, { nome: string; icone: string; campos: CampoId[] }> = {
  relacao: { nome: 'Relação cadastral (admissão, CPF e função)', icone: '📋', campos: ['admissao', 'cpf', 'cargo'] },
  setor: { nome: 'Setor e lotação (funcionários por setor)', icone: '🏷️', campos: ['setor', 'loja', 'cargo'] },
  cargos: { nome: 'Cargos e salários', icone: '💼', campos: ['cargo', 'salario', 'setor', 'loja'] },
  cpf: { nome: 'CPF', icone: '🪪', campos: ['cpf'] },
  ctps: { nome: 'CTPS', icone: '📘', campos: ['ctps', 'ctps_serie'] },
  admissao: { nome: 'Admissão', icone: '📅', campos: ['admissao'] },
  escala: { nome: 'Escala (horário e folgas)', icone: '🗓️', campos: ['setor', 'turno', 'dias_trabalho', 'dias_repouso', 'entrada', 'intervalo_inicio', 'intervalo_fim', 'saida', 'domingo_inicio', 'domingo_fim'] },
}
// colunas que o sistema reconhece sozinho pelo título
const CAMPOS = [
  { id: 'nome', nome: 'Nome', teste: (h: string) => /^nome|colaborador|funcionario|empregado/.test(h) && !/empresa|mae|pai|social|cargo|funcao/.test(h) },
  { id: 'matricula', nome: 'Matrícula / código (se tiver)', teste: (h: string) => /matric|^cod|^registro|^chapa/.test(h) },
  { id: 'cpf', nome: 'CPF', teste: (h: string) => /cpf/.test(h) },
  { id: 'ctps', nome: 'CTPS (nº)', teste: (h: string) => /ctps|carteira/.test(h) && !/serie|uf/.test(h) },
  { id: 'ctps_serie', nome: 'CTPS (série)', teste: (h: string) => /serie/.test(h) },
  { id: 'admissao', nome: 'Admissão', teste: (h: string) => /admiss/.test(h) },
  { id: 'cargo', nome: 'Cargo / função', teste: (h: string) => /cargo|funcao/.test(h) },
  { id: 'setor', nome: 'Setor', teste: (h: string) => /setor|departamento|secao|lotacao/.test(h) },
  { id: 'salario', nome: 'Salário', teste: (h: string) => /salario|remuneracao|valor/.test(h) },
  { id: 'loja', nome: 'Loja / filial', teste: (h: string) => /loja|filial|estabelecimento|unidade/.test(h) },
  { id: 'turno', nome: 'Turno', teste: (h: string) => /turno|periodo/.test(h) },
  { id: 'dias_trabalho', nome: 'Dias de trabalho', teste: (h: string) => /dias? (de )?trabalh|dias uteis|jornada/.test(h) },
  { id: 'dias_repouso', nome: 'Dias de repouso / folga', teste: (h: string) => /repouso|folga|dsr/.test(h) },
  { id: 'entrada', nome: 'Entrada', teste: (h: string) => /entrada|inicio jornada|^inicio$/.test(h) },
  { id: 'intervalo_inicio', nome: 'Intervalo (início)', teste: (h: string) => /(saida|inicio).*(intervalo|almoco|refeicao)|intervalo.*(inicio|de)$|^almoco$/.test(h) },
  { id: 'intervalo_fim', nome: 'Intervalo (fim)', teste: (h: string) => /(volta|retorno|fim).*(intervalo|almoco|refeicao)|intervalo.*(fim|ate)$/.test(h) },
  { id: 'saida', nome: 'Saída', teste: (h: string) => /^saida$|saida final|fim jornada/.test(h) },
  { id: 'domingo_inicio', nome: 'Domingo (início)', teste: (h: string) => /domingo.*(entrada|inicio|de)/.test(h) },
  { id: 'domingo_fim', nome: 'Domingo (fim)', teste: (h: string) => /domingo.*(saida|fim|ate)/.test(h) },
] as const
type CampoId = typeof CAMPOS[number]['id']
// nome para comparar: sem acento, pontuação e partículas (de, da, do, dos, das, e)
const PARTICULAS = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
const tokensNome = (s: string) => semAcento(s).replace(/[^a-z ]/g, ' ').split(/\s+/).filter((t) => t && !PARTICULAS.has(t))
const chaveNome = (s: string) => tokensNome(s).join(' ')
function distancia(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let ant = d[0]; d[0] = i
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, ant + (a[i - 1] === b[j - 1] ? 0 : 1)); ant = t }
  }
  return d[b.length]
}
// quase igual: até 2 letras diferentes, ou um nome contém o outro (mesmo primeiro nome, 3+ partes)
function nomeParecido(a: string, b: string) {
  const ta = tokensNome(a), tb = tokensNome(b), ka = ta.join(' '), kb = tb.join(' ')
  if (Math.abs(ka.length - kb.length) <= 3 && distancia(ka, kb) <= 2) return true
  const [ca, cb] = ka.length <= kb.length ? [ka, kb] : [kb, ka]
  if (ca.length >= 20 && cb.startsWith(ca)) return true // nome cortado no relatório
  const [men, mai] = ta.length <= tb.length ? [ta, tb] : [tb, ta]
  return men.length >= 3 && men[0] === mai[0] && men.every((t) => mai.includes(t))
}
// mesma pessoa com a mesma matrícula: nome igual ou um cortado do outro (o relatório corta em 39 letras)
function nomeCompativel(a: string, b: string) {
  const ka = chaveNome(a), kb = chaveNome(b)
  if (ka === kb) return true
  const [ca, cb] = ka.length <= kb.length ? [ka, kb] : [kb, ka]
  return (ca.length >= 12 && cb.startsWith(ca)) || nomeParecido(a, b)
}

// lotação: uma loja (filial) ou a própria empresa (ex.: SANTOS E VENDRAMINI) — valor 'f:ID' / 'e:ID'
const lotacaoDe = (c: Colaborador) => (c.lotacao_empresa && c.empresa_id ? `e:${c.empresa_id}` : c.filial_id ? `f:${c.filial_id}` : '')
const nomeLotacao = (c: Colaborador, filiais: FilialTermo[], empresas: EmpresaRH[]) => {
  if (c.lotacao_empresa && c.empresa_id) return empresas.find((e) => e.id === c.empresa_id)?.razao_social ?? 'Empresa'
  const f = filiais.find((x) => x.id === c.filial_id); return f ? `${f.codigo} · ${f.nome}` : null
}
const dadosLotacao = (v: string): { filial_id: number | null; empresa_id?: number; lotacao_empresa: boolean } => (v.startsWith('e:') ? { filial_id: null, empresa_id: Number(v.slice(2)), lotacao_empresa: true } : v.startsWith('f:') ? { filial_id: Number(v.slice(2)), lotacao_empresa: false } : { filial_id: null, lotacao_empresa: false })
function OpcoesLotacao({ filiais, empresas }: { filiais: FilialTermo[]; empresas: EmpresaRH[] }) {
  return (
    <>
      <optgroup label="Lojas">{filiais.map((x) => <option key={x.id} value={`f:${x.id}`}>{x.codigo} · {x.nome}</option>)}</optgroup>
      {empresas.length > 0 && <optgroup label="Empresas">{empresas.map((x) => <option key={x.id} value={`e:${x.id}`}>{x.razao_social}</option>)}</optgroup>}
    </>
  )
}

// filtros de setor e cargo (os relatórios da folha não trazem setor: o RH preenche em "Turno e dias")
function FiltroSetorCargo({ lista, setor, setSetor, cargo, setCargo, id }: { lista: Colaborador[]; setor: string; setSetor: (v: string) => void; cargo: string; setCargo: (v: string) => void; id: string }) {
  const setores = [...new Set(lista.map((c) => c.setor).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const cargos = [...new Set(lista.map((c) => c.cargo).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const conta = (k: 'setor' | 'cargo', v: string) => lista.filter((c) => (v === '__sem' ? !c[k] : c[k] === v)).length
  return (
    <>
      <div className="campo"><label htmlFor={`${id}-setor`}>Setor</label>
        <select id={`${id}-setor`} value={setor} onChange={(e) => setSetor(e.target.value)}>
          <option value="">Todos</option>
          {setores.map((x) => <option key={x} value={x}>{x} · {conta('setor', x)}</option>)}
          {lista.some((c) => !c.setor) && <option value="__sem">Sem setor · {conta('setor', '__sem')}</option>}
        </select></div>
      <div className="campo"><label htmlFor={`${id}-cargo`}>Cargo / função</label>
        <select id={`${id}-cargo`} value={cargo} onChange={(e) => setCargo(e.target.value)}>
          <option value="">Todos</option>
          {cargos.map((x) => <option key={x} value={x}>{x} · {conta('cargo', x)}</option>)}
        </select></div>
    </>
  )
}
const passaSetorCargo = (c: Colaborador, setor: string, cargo: string) => (!setor || (setor === '__sem' ? !c.setor : c.setor === setor)) && (!cargo || c.cargo === cargo)

export default function RH() {
  const { nivel } = useAuth()
  const gerenciar = nivel('rh') === 'gerenciar'
  const [aba, setAba] = useState<'colab' | 'termo'>('colab')
  const [lista, setLista] = useState<Colaborador[] | null>(null)
  const [filiais, setFiliais] = useState<FilialTermo[]>([])
  const [empresas, setEmpresas] = useState<EmpresaRH[]>([])
  const carregar = async () => {
    const [c, f, e] = await Promise.all([
      supabase.from('rh_colaboradores').select('*').order('nome'),
      supabase.from('filiais').select('id, codigo, nome, cidade, endereco, cnpj, razao_social').order('codigo'),
      supabase.from('rh_empresas').select('id, codigo, razao_social, cnpj, cidade, endereco').order('razao_social'),
    ])
    setLista((c.data as Colaborador[]) ?? []); setFiliais((f.data as FilialTermo[]) ?? []); setEmpresas((e.data as EmpresaRH[]) ?? [])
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
        : aba === 'colab' ? <Colaboradores lista={lista} filiais={filiais} empresas={empresas} recarregar={carregar} />
          : <Termo lista={lista.filter((c) => c.ativo)} filiais={filiais} empresas={empresas} recarregar={carregar} />}
    </>
  )
}

function Colaboradores({ lista, filiais, empresas, recarregar }: { lista: Colaborador[]; filiais: FilialTermo[]; empresas: EmpresaRH[]; recarregar: () => void }) {
  const [busca, setBusca] = useState('')
  const [loja, setLoja] = useState('')
  const [setor, setSetor] = useState('')
  const [cargo, setCargo] = useState('')
  const [modo, setModo] = useState<'' | 'importar' | 'novo' | number>('')
  const nomeF = (id: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : 'Sem loja' }
  const b = semAcento(busca)
  const [soPend, setSoPend] = useState(false)
  const nPend = lista.filter(pendente).length
  const vis = lista.filter((c) => (!soPend || pendente(c)) && (!loja || (loja === '__sem' ? !lotacaoDe(c) : lotacaoDe(c) === loja)) && passaSetorCargo(c, setor, cargo) && (!b || semAcento(`${c.nome} ${c.cpf ?? ''} ${c.cargo ?? ''} ${c.setor ?? ''}`).includes(b)))
  const editando = typeof modo === 'number' ? lista.find((c) => c.id === modo) : undefined
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="botao" onClick={() => setModo('importar')}>📥 Importar planilha</button>
        <button type="button" className="botao-sec" onClick={() => setModo('novo')}>+ Colaborador</button>
      </div>
      {modo === 'importar' && <Janela fechar={() => setModo('')} rotulo="Importar arquivo do RH" largura={1000}><Importar filiais={filiais} lista={lista} empresas={empresas} fechar={() => setModo('')} feito={() => { setModo(''); recarregar() }} recarregarLista={recarregar} /></Janela>}
      {(modo === 'novo' || editando) && <Janela fechar={() => setModo('')} rotulo="Colaborador" largura={980}><FormColab atual={editando} filiais={filiais} empresas={empresas} fechar={() => setModo('')} feito={() => { setModo(''); recarregar() }} /></Janela>}
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <div className="campo"><label htmlFor="rh-busca">Buscar</label><input id="rh-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, CPF, cargo ou setor" /></div>
        <div className="campo"><label htmlFor="rh-loja">Loja</label>
          <select id="rh-loja" value={loja} onChange={(e) => setLoja(e.target.value)}>
            <option value="">Todas</option><OpcoesLotacao filiais={filiais} empresas={empresas} /><option value="__sem">Sem loja definida</option>
          </select></div>
        <FiltroSetorCargo lista={lista} setor={setor} setSetor={setSetor} cargo={cargo} setCargo={setCargo} id="rh" />
      </div>
      {nPend > 0 && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={soPend} onChange={(e) => setSoPend(e.target.checked)} /> ⏳ Só os pendentes ({nPend}): vieram da escala e ainda não têm matrícula nem CPF</label>}
      {lista.length === 0 ? <div className="cartao"><p>Nenhum colaborador ainda. Use <strong>📥 Importar planilha</strong> com as listas da folha: cargos e salários, CPF, CTPS e admissão.</p></div> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
          {vis.map((c) => (
            <li key={c.id} className={`linha-tom${c.ativo ? '' : ' tom-recusa'}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span>
                <strong>{c.nome}</strong>{!c.ativo && ' · inativo'}{pendente(c) && <span className="aviso-alerta" style={{ marginLeft: 6, padding: '1px 6px', fontSize: 12 }}>⏳ pendente</span>}<br />
                <span className="kpi-nota">{[c.matricula && `mat. ${c.matricula}`, c.cargo, c.setor, nomeLotacao(c, filiais, empresas) ?? 'sem loja', !c.lotacao_empresa && empresas.find((e) => e.id === c.empresa_id) ? `empresa ${empresas.find((e) => e.id === c.empresa_id)!.razao_social}` : null].filter(Boolean).join(' · ')} · {c.cpf ? `CPF ${cpfFmt(c.cpf)}` : 'sem CPF'}{c.salario != null ? ` · ${brl(Number(c.salario))}` : ''}</span>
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

function FormColab({ atual, filiais, empresas, fechar, feito }: { atual?: Colaborador; filiais: FilialTermo[]; empresas: EmpresaRH[]; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const v = (x: string | null | undefined) => x ?? ''
  const [f, setF] = useState({
    nome: v(atual?.nome), cpf: atual?.cpf ? cpfFmt(atual.cpf) : '', ctps: v(atual?.ctps), admissao: v(atual?.admissao), cargo: v(atual?.cargo), setor: v(atual?.setor),
    salario: atual?.salario != null ? String(atual.salario).replace('.', ',') : '', filial_id: atual ? lotacaoDe(atual) : '',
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
    if (cpf && !cpfValido(cpf)) { setErro('CPF inválido.'); return }
    const sal = f.salario.trim() ? valorBR(f.salario) : null
    if (f.salario.trim() && (sal == null || sal < 0)) { setErro('Salário inválido. Ex.: 1.850,00'); return }
    const n = (s: string) => s.trim() || null
    const dados: Record<string, unknown> = {
      nome: f.nome.trim().toUpperCase(), cpf: cpf || null, ctps: n(f.ctps), admissao: f.admissao || null, cargo: n(f.cargo), setor: n(f.setor), salario: sal,
      ...dadosLotacao(f.filial_id), turno: n(f.turno), dias_trabalho: n(f.dias_trabalho), dias_repouso: n(f.dias_repouso),
      entrada: n(f.entrada), intervalo_inicio: n(f.intervalo_inicio), intervalo_fim: n(f.intervalo_fim), saida: n(f.saida), domingo_inicio: n(f.domingo_inicio), domingo_fim: n(f.domingo_fim), ativo: f.ativo,
    }
    const { error } = atual ? await supabase.from('rh_colaboradores').update(dados).eq('id', atual.id) : await supabase.from('rh_colaboradores').insert(dados)
    if (error) { setErro(error.code === '23505' ? 'Já existe colaborador com este CPF ou matrícula.' : 'Não foi possível salvar.'); return }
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
            <option value="">—</option><OpcoesLotacao filiais={filiais} empresas={empresas} />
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

interface Linha { ok: boolean; erro?: string; dados?: Record<string, unknown>; nome: string; existe: boolean; resumo?: string; parecido?: string; outra?: boolean }
function Importar({ filiais, lista, empresas, fechar, feito, recarregarLista }: { filiais: FilialTermo[]; lista: Colaborador[]; empresas: EmpresaRH[]; fechar: () => void; feito: () => void; recarregarLista: () => void }) {
  const [pulados, setPulados] = useState<string[]>([])
  const { simulando } = useAuth()
  const [tipo, setTipo] = useState<Tipo | null>(null)
  const [tabela, setTabela] = useState<unknown[][] | null>(null)
  const [pdf, setPdf] = useState<{ itens: ItemLido[]; empresa: EmpresaLida; geral?: boolean } | null>(null)
  // relatório GERAL: código da empresa na folha (0004…) → loja (id em texto; '' = não mudar a loja)
  const [codigos, setCodigos] = useState<Record<string, string>>({})
  useEffect(() => {
    supabase.from('rh_folha_codigos').select('codigo, filial_id').then(({ data }) =>
      setCodigos(Object.fromEntries(((data as { codigo: string; filial_id: number | null }[]) ?? []).map((x) => [x.codigo, x.filial_id ? String(x.filial_id) : '']))))
  }, [])
  const [mapa, setMapa] = useState<Partial<Record<CampoId, number>>>({})
  const [lojaPadrao, setLojaPadrao] = useState('')
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null)
  const [escalaHtml, setEscalaHtml] = useState<{ titulo: string; periodo: string; total: number } | null>(null)
  const [salvando, setSalvando] = useState(false)
  // linhas que o RH marcou como "é outra pessoa" (nome parecido com alguém do cadastro)
  const [outras, setOutras] = useState<Set<number>>(new Set())

  // escala semanal (do .html novo ou do PDF da versão antiga): mesma tabela, mesmo importador
  function usarEscala(e: EscalaHtml, arquivo: File) {
    if (tipo !== 'escala') setTipo('escala')
    setEscalaHtml({ titulo: e.titulo, periodo: e.periodo, total: e.total })
    // loja pelo número no nome do arquivo (ex.: "..._66.pdf" = loja 66), só para quem entrar como novo
    const cod = arquivo.name.match(/(\d{2})\D*\.\w+$/)?.[1]
    const fil = cod ? filiais.find((f) => f.codigo === cod) : undefined
    setLojaPadrao(fil ? String(fil.id) : '')
    const cabE = e.linhas[0].map(semAcento)
    const mE: Partial<Record<CampoId, number>> = {}
    for (const c of CAMPOS.filter((c) => c.id === 'nome' || TIPOS.escala.campos.includes(c.id))) {
      const i = cabE.findIndex((h, idx) => c.teste(h) && !Object.values(mE).includes(idx)); if (i >= 0) mE[c.id] = i
    }
    setMapa(mE); setTabela(e.linhas)
  }

  async function ler(arquivo: File) {
    setMsg(null); setPdf(null); setTabela(null); setEscalaHtml(null); setOutras(new Set())
    // relatório da folha em PDF (Admissão, Cargos e salários, CPF, CTPS)
    if (/\.pdf$/i.test(arquivo.name)) {
      try {
        const bytes = await arquivo.arrayBuffer()
        const linhas = await linhasDoPdf(bytes.slice(0))
        // escala da versão antiga do sistema de Escalas (folgas pela cor de cada dia)
        if (ehEscalaPdf(linhas)) {
          const e = await lerEscalaPdf(bytes.slice(0))
          if (!e.total) { setMsg({ tipo: 'erro', texto: 'Não encontrei colaboradores nesta escala.' }); return }
          usarEscala(e, arquivo); return
        }
        const det = detectarTipo(linhas)
        const t = det ?? tipo!
        if (t === 'escala') { setMsg({ tipo: 'erro', texto: 'Este PDF não parece a escala semanal do sistema de Escalas. Use o PDF "Escala semanal · Todos os setores" ou o .html da escala.' }); return }
        if (det && det !== tipo) { setTipo(det); setMsg({ tipo: 'ok', texto: `Este PDF é o relatório de ${TIPOS[det].nome}. Troquei o tipo para ele.` }) }
        // por setor: lê de novo separando as colunas (nome | função)
        const itens = t === 'setor' ? lerSetores(await linhasComPosicao(bytes.slice(0))) : lerRelatorio(t, linhas)
        if (!itens.length) { setMsg({ tipo: 'erro', texto: 'Não encontrei colaboradores neste PDF. Ele é um dos relatórios da folha (Admissão, Cargos e salários, CPF ou CTPS)?' }); return }
        const geral = t === 'setor' && ehRelatorioGeral(linhas)
        if (geral) {
          // código sem loja definida: sugere a loja onde está a maioria dessas pessoas no cadastro
          const sug: Record<string, string> = {}
          for (const cod of new Set(itens.map((i) => i.empresa_codigo).filter(Boolean) as string[])) {
            if (codigos[cod] !== undefined) continue
            const conta = new Map<number, number>()
            for (const it of itens.filter((i) => i.empresa_codigo === cod)) {
              const c = lista.find((x) => x.matricula === it.matricula && nomeCompativel(x.nome, it.nome))
              if (c?.filial_id) conta.set(c.filial_id, (conta.get(c.filial_id) ?? 0) + 1)
            }
            const top = [...conta.entries()].sort((a, b) => b[1] - a[1])[0]
            sug[cod] = top ? String(top[0]) : ''
          }
          if (Object.keys(sug).length) setCodigos((c) => ({ ...sug, ...c }))
        }
        setPdf({ itens, empresa: empresaDoRelatorio(linhas), geral })
      } catch { setMsg({ tipo: 'erro', texto: 'Não consegui ler o PDF.' }) }
      return
    }
    let t: unknown[][]
    // escala semanal exportada pelo sistema de Escalas (.html): só o arquivo, nada é consultado lá
    if (/\.html?$/i.test(arquivo.name)) {
      const txt = await arquivo.text()
      if (!ehEscalaHtml(txt)) { setMsg({ tipo: 'erro', texto: 'Este .html não parece a escala exportada do sistema de Escalas.' }); return }
      const e = lerEscalaHtml(txt)
      if (!e.total) { setMsg({ tipo: 'erro', texto: 'Não encontrei colaboradores nesta escala.' }); return }
      usarEscala(e, arquivo); return
    }
    try { t = /\.xlsx$/i.test(arquivo.name) ? (await readSheet(arquivo)) as unknown[][] : lerCsv(await arquivo.text()) }
    catch { setMsg({ tipo: 'erro', texto: 'Não consegui ler o arquivo. Use PDF da folha, .xlsx ou .csv.' }); return }
    // linha de títulos: a primeira que tem uma coluna de nome
    const ini = t.findIndex((l) => l.some((x) => CAMPOS[0].teste(semAcento(textoCel(x)))))
    if (ini < 0) { setMsg({ tipo: 'erro', texto: 'Não achei a linha de títulos com a coluna do nome do colaborador.' }); return }
    const cab = t[ini].map((x) => semAcento(textoCel(x)))
    const m: Partial<Record<CampoId, number>> = {}
    for (const c of CAMPOS.filter((c) => c.id === 'nome' || c.id === 'matricula' || TIPOS[tipo!].campos.includes(c.id))) {
      const i = cab.findIndex((h, idx) => c.teste(h) && !Object.values(m).includes(idx)); if (i >= 0) m[c.id] = i
    }
    setMapa(m); setTabela(t.slice(ini))
  }

  // cada linha (da planilha ou do PDF) vira um registro com o nome, a matrícula e o dado do tipo
  interface Reg { nome: string; matricula: string; empresa_codigo?: string; cpf?: string; ctps?: string; admissao?: string | null; cargo?: string; setor?: string; salario?: number | null; filial_id?: number | null; erro?: string; horario?: Record<string, string> }
  const cab = tabela?.[0].map(textoCel) ?? []
  const registros: Reg[] = !tipo ? [] : pdf
    ? pdf.itens.map((it) => ({ nome: it.nome, matricula: it.matricula, empresa_codigo: it.empresa_codigo, cpf: it.cpf, ctps: it.ctps, admissao: it.admissao, cargo: it.cargo, setor: it.setor, salario: it.salario, erro: it.erro, filial_id: lojaPadrao ? Number(lojaPadrao) : null }))
    : (tabela?.slice(1) ?? []).filter((l) => l.some((x) => textoCel(x))).map((l) => {
      const pega = (k: CampoId) => (mapa[k] != null ? l[mapa[k]!] : undefined)
      const lj = semAcento(textoCel(pega('loja')))
      const fil = lj ? filiais.find((f) => lj === semAcento(f.codigo) || lj === String(Number(f.codigo)) || lj.includes(semAcento(f.nome)) || (f.cidade && lj.includes(semAcento(f.cidade)))) : undefined
      return {
        nome: textoCel(pega('nome')), matricula: textoCel(pega('matricula')),
        cpf: textoCel(pega('cpf')).replace(/\D/g, '') ? textoCel(pega('cpf')).replace(/\D/g, '').padStart(11, '0') : '',
        ctps: [textoCel(pega('ctps')), textoCel(pega('ctps_serie'))].filter(Boolean).join(' / série '),
        admissao: dataISO(pega('admissao')), cargo: textoCel(pega('cargo')), setor: textoCel(pega('setor')), salario: valorBR(pega('salario')),
        filial_id: fil?.id ?? (lojaPadrao ? Number(lojaPadrao) : null),
        horario: Object.fromEntries((['turno', 'dias_trabalho', 'dias_repouso', 'entrada', 'intervalo_inicio', 'intervalo_fim', 'saida', 'domingo_inicio', 'domingo_fim'] as const).map((k) => [k, textoCel(pega(k))])),
      }
    })

  // acha o colaborador: matrícula (da mesma empresa) → CPF → nome igual (sem acento)
  // relatório com o CNPJ de uma filial (ex.: 78.455.607/0002-34 = loja 18): a loja vem do CNPJ e a matrícula é procurada nela
  const filialRel = pdf?.empresa.cnpj ? filiais.find((f) => (f.cnpj ?? '').replace(/\D/g, '') === pdf.empresa.cnpj) : undefined
  const empresaId = !filialRel && pdf?.empresa.cnpj ? empresas.find((e) => e.cnpj === pdf.empresa.cnpj)?.id ?? null : null
  const porNome = new Map<string, Colaborador[]>()
  for (const c of lista) { const k = chaveNome(c.nome); porNome.set(k, [...(porNome.get(k) ?? []), c]) }
  // CPF que aparece mais de uma vez no arquivo: só a primeira linha vale, as outras ficam de fora com aviso
  const primeiroCpf = new Map<string, number>()
  registros.forEach((r, i) => { if (r.cpf && !primeiroCpf.has(r.cpf)) primeiroCpf.set(r.cpf, i) })
  const linhas: Linha[] = registros.map((r, i) => {
    const nome = r.nome.replace(/\s+/g, ' ').trim().toUpperCase()
    if (nome.length < 3) return { ok: false, erro: 'sem nome', nome: nome || '(linha sem nome)', existe: false }
    if (r.erro) return { ok: false, erro: r.erro, nome, existe: false }
    if ((tipo === 'cpf' || tipo === 'relacao') && r.cpf && primeiroCpf.get(r.cpf) !== i) return { ok: false, erro: `⚠️ CPF repetido no arquivo (também em ${registros[primeiroCpf.get(r.cpf)!].nome.toUpperCase()})`, nome, existe: false }
    const dados: Record<string, unknown> = { nome }
    if (r.matricula) dados.matricula = r.matricula
    if (tipo === 'cpf') {
      if (!r.cpf || !cpfValido(r.cpf)) return { ok: false, erro: 'CPF inválido', nome, existe: false }
      dados.cpf = r.cpf
    } else if (tipo === 'ctps') {
      if (!r.ctps) return { ok: false, erro: 'sem CTPS', nome, existe: false }
      dados.ctps = r.ctps
    } else if (tipo === 'admissao') {
      if (!r.admissao) return { ok: false, erro: 'data inválida', nome, existe: false }
      dados.admissao = r.admissao
    } else if (tipo === 'relacao') {
      if (!r.cpf || !cpfValido(r.cpf)) return { ok: false, erro: 'CPF inválido', nome, existe: false }
      dados.cpf = r.cpf
      if (r.admissao) dados.admissao = r.admissao
      if (r.cargo) dados.cargo = r.cargo.toUpperCase()
      const fil = filialRel?.id ?? (lojaPadrao ? Number(lojaPadrao) : null)
      if (fil) dados.filial_id = fil
    } else if (tipo === 'setor') {
      if (!r.setor?.trim()) return { ok: false, erro: 'sem setor', nome, existe: false }
      dados.setor = r.setor.trim().toUpperCase()
      if (r.cargo) dados.cargo = r.cargo.toUpperCase()
      const fil = pdf?.geral ? (r.empresa_codigo && codigos[r.empresa_codigo] ? Number(codigos[r.empresa_codigo]) : null) : filialRel?.id ?? r.filial_id ?? (lojaPadrao ? Number(lojaPadrao) : null)
      if (fil) dados.filial_id = fil
    } else if (tipo === 'escala') {
      const hr = (v: string) => { const m = v.trim().match(/^(\d{1,2})[:h]?(\d{2})/); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : v.trim() }
      if (r.setor) dados.setor = r.setor.toUpperCase()
      for (const [k, v] of Object.entries(r.horario ?? {})) if (v) dados[k] = ['turno', 'dias_trabalho', 'dias_repouso'].includes(k) ? v : hr(v)
      if (Object.keys(dados).length <= (r.matricula ? 2 : 1)) return { ok: false, erro: 'sem setor e sem horário', nome, existe: false }
      if (escalaHtml && lojaPadrao) dados.filial_id = Number(lojaPadrao) // só vale para quem entra como novo ou está sem loja
    } else {
      if (r.cargo) dados.cargo = r.cargo.toUpperCase()
      if (r.setor) dados.setor = r.setor.toUpperCase()
      if (r.salario != null) dados.salario = r.salario
      if (filialRel || r.filial_id) dados.filial_id = filialRel?.id ?? r.filial_id
      if (!dados.cargo && dados.salario == null) return { ok: false, erro: 'sem cargo e sem salário', nome, existe: false }
    }
    // ligação: matrícula → CPF → nome. Pelo nome, nunca liga a alguém que já tem OUTRO CPF.
    const cpfOk = (c: Colaborador) => !r.cpf || !c.cpf || c.cpf === r.cpf
    const porMatric = tipo === 'setor' && r.matricula ? lista.filter((c) => c.matricula === r.matricula && nomeCompativel(c.nome, nome)) : r.matricula ? lista.filter((c) => c.matricula === r.matricula && (filialRel ? (c.filial_id === filialRel.id || (c.filial_id == null && c.empresa_id == null)) : (empresaId == null || c.empresa_id == null || c.empresa_id === empresaId))) : []
    const candidatos = porMatric.length ? porMatric : r.cpf && lista.some((c) => c.cpf === r.cpf) ? lista.filter((c) => c.cpf === r.cpf) : (porNome.get(chaveNome(nome)) ?? []).filter(cpfOk)
    if (candidatos.length > 1) return { ok: false, erro: `${candidatos.length} colaboradores com este nome — use a coluna de matrícula`, nome, existe: true }
    let parecido: Colaborador | undefined
    if (candidatos[0]) dados.id = candidatos[0].id
    else {
      // nome quase igual (erro de digitação, sobrenome a mais): o RH confirma se é a mesma pessoa
      const par = lista.filter((c) => cpfOk(c) && !(r.matricula && c.matricula && c.matricula !== r.matricula) && nomeParecido(nome, c.nome))
      if (par.length > 1) return { ok: false, erro: `parecido com ${par.length} do cadastro (${par.map((c) => c.nome).join(', ')}) — confira o nome`, nome, existe: false }
      if (par[0]) { parecido = par[0]; if (!outras.has(i)) dados.id = par[0].id }
    }
    if ((tipo === 'cpf' || tipo === 'relacao') && r.cpf) {
      const dono = lista.find((c) => c.cpf === r.cpf && c.id !== dados.id)
      if (dono) return { ok: false, erro: `⚠️ CPF já é de ${dono.nome}${dono.matricula ? ` (mat. ${dono.matricula})` : ''}`, nome, existe: false }
    }
    const lojaTxt = (id: unknown) => { const f = filiais.find((x) => x.id === Number(id)); return f ? `loja ${f.codigo}` : null }
    const resumo = tipo === 'setor' ? [dados.setor, lojaTxt(dados.filial_id), dados.cargo].filter(Boolean).join(' · ') : tipo === 'relacao' ? [dados.cargo, cpfFmt(r.cpf ?? ''), dados.admissao ? new Date(`${dados.admissao}T12:00`).toLocaleDateString('pt-BR') : null].filter(Boolean).join(' · ') : tipo === 'escala' ? [dados.setor, dados.turno, dados.dias_trabalho, dados.entrada && `${dados.entrada}–${dados.saida ?? '?'}`].filter(Boolean).join(' · ') : tipo === 'cargos' ? [dados.cargo, dados.salario != null ? brl(Number(dados.salario)) : null].filter(Boolean).join(' · ')
      : tipo === 'cpf' ? cpfFmt(r.cpf ?? '') : tipo === 'ctps' ? String(dados.ctps) : new Date(`${dados.admissao}T12:00`).toLocaleDateString('pt-BR')
    return { ok: true, dados, nome: r.matricula ? `${r.matricula} · ${nome}` : nome, existe: !!dados.id, resumo, parecido: parecido?.nome, outra: outras.has(i) }
  })
  const validas = linhas.filter((l) => l.ok)

  async function gravar() {
    if (simulando) { setMsg({ tipo: 'erro', texto: 'Modo "Ver como": nada é gravado.' }); return }
    setSalvando(true)
    if (pdf?.geral) {
      const usados = Object.fromEntries([...new Set(pdf.itens.map((i) => i.empresa_codigo).filter(Boolean) as string[])].map((k) => [k, codigos[k] ?? '']))
      await supabase.rpc('rh_salvar_codigos_folha', { p_codigos: usados })
    }
    const { data: res, error } = await supabase.rpc('rh_importar', { p_tipo: tipo, p_linhas: validas.map((l) => l.dados), p_empresa: pdf?.empresa.razao_social && !filialRel && !pdf.geral ? pdf.empresa : null })
    setSalvando(false)
    if (error) { setMsg({ tipo: 'erro', texto: error.message.includes('duplicate') || error.code === '23505' ? 'Algum CPF ou matrícula já pertence a outro colaborador. Confira a planilha.' : 'Não foi possível gravar. Confira a planilha.' }); return }
    const r = res as { novos: number; atualizados: number; pulados?: { nome: string; motivo: string }[] }
    const fora = (r.pulados ?? []).length + (linhas.length - validas.length)
    if (fora) {
      // grava o resto e deixa os avisos na tela
      setPulados([...(r.pulados ?? []).map((p) => `${p.nome}: ${p.motivo}`), ...linhas.filter((l) => !l.ok).map((l) => `${l.nome}: ${l.erro}`)])
      setMsg({ tipo: 'ok', texto: `✔ Gravado: ${r.novos} novo(s) e ${r.atualizados} atualizado(s). ⚠️ ${fora} ficaram de fora — veja abaixo.` })
      setTabela(null); setPdf(null); recarregarLista()
      return
    }
    feito()
  }

  if (!tipo) return (
    <section className="cartao" style={{ border: '2px solid var(--acento)', gap: 10 }}>
      <h3 style={{ margin: 0 }}>📥 Qual planilha você vai importar?</h3>
      <p className="kpi-nota">Cada relatório da folha (PDF) traz a matrícula, o nome e um dado. O sistema junta tudo na ficha de cada um pela matrícula. Se tiver a <strong>Relação cadastral</strong> (admissão, CPF e função numa linha), comece por ela.</p>
      <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {(Object.keys(TIPOS) as Tipo[]).map((t) => <button key={t} type="button" className="botao-sec" style={{ minHeight: 64, fontSize: 16 }} onClick={() => setTipo(t)}>{TIPOS[t].icone} {TIPOS[t].nome}</button>)}
      </div>
      <button type="button" className="botao-sec" style={{ justifySelf: 'start' }} onClick={fechar}>Cancelar</button>
    </section>
  )

  return (
    <section className="cartao form" style={{ border: '2px solid var(--acento)', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>📥 Importar · {TIPOS[tipo].icone} {TIPOS[tipo].nome}</h3>
        <button type="button" className="link-linha" onClick={() => { setTipo(null); setTabela(null); setMsg(null) }}>trocar tipo</button>
      </div>
      <p className="kpi-nota"><strong>PDF do relatório da folha</strong> ou planilha .xlsx/.csv com a coluna do <strong>nome</strong> e {tipo === 'escala' ? 'turno, dias e horários (o setor só entra em quem ainda está sem)' : tipo === 'setor' ? 'o setor (a loja e a função, se tiver)' : TIPOS[tipo].campos.filter((c) => c !== 'loja' && c !== 'setor' && c !== 'ctps_serie').map((c) => CAMPOS.find((x) => x.id === c)!.nome.toLowerCase()).join(' e ')}. Quem já está cadastrado é atualizado; quem não está é criado.</p>
      <input type="file" accept={tipo === 'escala' ? '.html,.htm,.pdf,.xlsx,.csv' : '.pdf,.xlsx,.csv'} onChange={(e) => { const a = e.target.files?.[0]; if (a) ler(a); e.target.value = '' }} />
      {tipo === 'setor' && !tabela && !pdf && <p className="kpi-nota">🏷️ Use o PDF <strong>"Relação funcionários por setor"</strong> da folha (um por loja). O <strong>setor</strong> e a <strong>lotação</strong> (loja, pelo CNPJ do relatório) de cada um passam a vir dele e valem mais que a escala. A função só é preenchida em quem ainda está sem.</p>}
      {tipo === 'escala' && !tabela && <p className="kpi-nota">🗓️ Da escala semanal, use o <strong>.html</strong> do sistema de Escalas novo ou o <strong>PDF</strong> "Escala semanal · Todos os setores" da versão antiga. Cada setor e loja vem num arquivo; importe um de cada vez. Quem não está no cadastro entra como <strong>⏳ pendente</strong> (sem matrícula e CPF) e é completado quando vier nos relatórios da folha.</p>}
      {escalaHtml && (
        <div className="campo"><label htmlFor="esc-loja">Loja desta escala (só para quem entrar como novo ou estiver sem loja)</label>
          <select id="esc-loja" value={lojaPadrao} onChange={(e) => setLojaPadrao(e.target.value)}>
            <option value="">— não definir —</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
          </select></div>
      )}
      {escalaHtml && <div className="linha-tom"><strong>🗓️ {escalaHtml.titulo}</strong> · {escalaHtml.periodo} · {escalaHtml.total} colaborador(es). A ligação é pelo nome; os dias vêm das folgas da semana.</div>}
      {pdf?.geral && (
        <div className="cartao" style={{ gap: 8, background: 'var(--cartao-2)' }}>
          <strong>🏢 Relatório GERAL: cada linha traz o código da empresa na folha. Confira a loja de cada código:</strong>
          <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            {[...new Set(pdf.itens.map((i) => i.empresa_codigo).filter(Boolean) as string[])].sort().map((cod) => (
              <div key={cod} className="campo"><label htmlFor={`cod-${cod}`}>Código {cod} · {pdf.itens.filter((i) => i.empresa_codigo === cod).length} pessoa(s)</label>
                <select id={`cod-${cod}`} value={codigos[cod] ?? ''} onChange={(e) => setCodigos({ ...codigos, [cod]: e.target.value })}>
                  <option value="">— não mudar a loja —</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
                </select></div>
            ))}
          </div>
          <span className="kpi-nota">{pdf.itens.length} colaborador(es). A ligação é pela matrícula e o nome. Fica guardado para os próximos relatórios. Sem loja escolhida, só o setor é atualizado.</span>
        </div>
      )}
      {pdf && !pdf.geral && <div className="linha-tom"><strong>📄 Relatório da folha · {pdf.empresa.razao_social ?? 'empresa não identificada'}</strong>{pdf.empresa.cnpj ? ` · CNPJ ${pdf.empresa.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}` : ''} · {pdf.itens.length} colaborador(es). A ligação é pela matrícula.</div>}
      {msg && <div className={`aviso ${msg.tipo === 'erro' ? 'aviso-erro' : 'aviso-ok'}`}>{msg.texto}</div>}
      {pulados.length > 0 && (
        <div className="aviso-alerta" style={{ display: 'grid', gap: 4 }}>
          <strong>⚠️ Ficaram de fora ({pulados.length}) — confira na folha:</strong>
          <ul style={{ margin: 0, paddingLeft: 18, maxHeight: 240, overflow: 'auto' }}>{pulados.map((p, i) => <li key={i}>{p}</li>)}</ul>
          <button type="button" className="link-linha" style={{ justifySelf: 'start' }} onClick={() => setPulados([])}>ok, entendi</button>
        </div>
      )}
      {(tabela || pdf) && (
        <>
          {tabela && <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
            {CAMPOS.filter((c) => c.id === 'nome' || c.id === 'matricula' || TIPOS[tipo].campos.includes(c.id)).map((c) => (
              <div key={c.id} className="campo"><label htmlFor={`map-${c.id}`}>{c.nome}</label>
                <select id={`map-${c.id}`} value={mapa[c.id] ?? ''} onChange={(e) => setMapa({ ...mapa, [c.id]: e.target.value === '' ? undefined : Number(e.target.value) })}>
                  <option value="">— não tem —</option>{cab.map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}</option>)}
                </select></div>
            ))}
            {(tipo === 'cargos' || tipo === 'setor') && mapa.loja == null && (
              <div className="campo"><label htmlFor="map-loja-padrao">Loja de todos (sem coluna loja)</label>
                <select id="map-loja-padrao" value={lojaPadrao} onChange={(e) => setLojaPadrao(e.target.value)}>
                  <option value="">—</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
                </select></div>
            )}
          </div>}
          {pdf && (tipo === 'relacao' || tipo === 'cargos' || tipo === 'setor') && filialRel && <div className="linha-tom tom-ok">🏪 Loja pelo CNPJ do relatório: <strong>{filialRel.codigo} · {filialRel.nome}</strong></div>}
          {pdf && !pdf.geral && (tipo === 'cargos' || tipo === 'relacao' || tipo === 'setor') && !filialRel && (
            <div className="campo"><label htmlFor="map-loja-pdf">Loja desses colaboradores (opcional)</label>
              <select id="map-loja-pdf" value={lojaPadrao} onChange={(e) => setLojaPadrao(e.target.value)}>
                <option value="">— não definir —</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}
              </select></div>
          )}
          <p><strong>{validas.filter((l) => l.existe).length}</strong> atualização(ões) · <strong>{validas.filter((l) => !l.existe).length}</strong> novo(s) · <strong>{linhas.length - validas.length}</strong> com problema</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4, maxHeight: 340, overflow: 'auto' }}>
            {linhas.map((l, i) => (
              <li key={i} className={`linha-tom ${l.ok ? (l.existe ? 'tom-ok' : 'tom-espera') : 'tom-recusa'}`} style={{ fontSize: 14 }}>
                {l.ok ? (l.existe ? '✔' : '＋') : '✖'} {l.nome}{l.ok ? ` · ${l.resumo}${l.existe ? (l.parecido ? ` · ⚠️ nome parecido: vai atualizar ${l.parecido}` : '') : escalaHtml ? ' · ⏳ não está no cadastro: entra como pendente' : ' · novo'}` : ` · ${l.erro}`}
                {l.ok && l.parecido && <> {' '}<button type="button" className="link-linha" onClick={() => setOutras((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n })}>{l.outra ? `é ${l.parecido}` : 'é outra pessoa'}</button>{l.outra && ` (não é ${l.parecido})`}</>}
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="botao" disabled={!validas.length || salvando} onClick={gravar}>{salvando ? 'Gravando…' : `Gravar ${validas.length}`}</button>
            <button type="button" className="botao-sec" onClick={fechar}>Cancelar</button>
          </div>
        </>
      )}
    </section>
  )
}

function Termo({ lista, filiais, empresas, recarregar }: { lista: Colaborador[]; filiais: FilialTermo[]; empresas: EmpresaRH[]; recarregar: () => void }) {
  const { usuario, simulando } = useAuth()
  const master = usuario?.papel === 'master'
  const [loja, setLoja] = useState('')
  const [setor, setSetor] = useState('')
  const [cargo, setCargo] = useState('')
  const [busca, setBusca] = useState('')
  const [data, setData] = useState('')
  const [imprimir, setImprimir] = useState<Colaborador[] | null>(null)
  const [editLoja, setEditLoja] = useState<FilialTermo | null>(null)
  const b = semAcento(busca)
  const vis = lista.filter((c) => (!loja || (loja === '__sem' ? !lotacaoDe(c) : lotacaoDe(c) === loja)) && passaSetorCargo(c, setor, cargo) && (!b || semAcento(`${c.nome} ${c.cpf ?? ''}`).includes(b)))
  const lojasUsadas = filiais.filter((f) => lista.some((c) => !c.empresa_id && c.filial_id === f.id))
  const empresasUsadas = empresas.filter((e) => lista.some((c) => c.empresa_id === e.id))
  const faltaLoja = [...lojasUsadas.filter((f) => !f.endereco || !f.cnpj).map((f) => `${f.codigo} · ${f.nome}`), ...empresasUsadas.filter((e) => !e.cidade || !e.endereco).map((e) => e.razao_social)]
  const [editEmp, setEditEmp] = useState<EmpresaRH | null>(null)
  const [horario, setHorario] = useState<number | 'lote' | null>(null)
  async function salvarEmpresa(e: FormEvent) {
    e.preventDefault()
    if (!editEmp || simulando) return
    await supabase.from('rh_empresas').update({ razao_social: editEmp.razao_social.trim(), cidade: editEmp.cidade?.trim() || null, endereco: editEmp.endereco?.trim() || null, cnpj: editEmp.cnpj?.replace(/\D/g, '') || null }).eq('id', editEmp.id)
    setEditEmp(null); recarregar()
  }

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
          ⚠️ Falta cidade, endereço ou CNPJ de: {faltaLoja.join(', ')}. No termo esses campos saem em branco. Complete logo abaixo.
        </div>
      )}
      {empresasUsadas.length > 0 && (
        <details className="cartao" open={empresasUsadas.some((e) => !e.cidade || !e.endereco)}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>🏢 Dados das empresas no termo (dos relatórios da folha)</summary>
          <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'grid', gap: 6 }}>
            {empresasUsadas.map((em) => (
              <li key={em.id} className="linha-tom" style={{ display: 'grid', gap: 6 }}>
                {editEmp?.id === em.id ? (
                  <form className="form" onSubmit={salvarEmpresa} style={{ display: 'grid', gap: 6 }}>
                    <div className="campo"><label htmlFor="em-rz">Razão social</label><input id="em-rz" value={editEmp.razao_social} onChange={(e) => setEditEmp({ ...editEmp, razao_social: e.target.value })} /></div>
                    <div className="form-linha">
                      <div className="campo curto"><label htmlFor="em-cid">Cidade (estabelecimento)</label><input id="em-cid" value={editEmp.cidade ?? ''} onChange={(e) => setEditEmp({ ...editEmp, cidade: e.target.value })} /></div>
                      <div className="campo curto"><label htmlFor="em-cnpj">CNPJ</label><input id="em-cnpj" inputMode="numeric" value={editEmp.cnpj ?? ''} onChange={(e) => setEditEmp({ ...editEmp, cnpj: e.target.value })} /></div>
                    </div>
                    <div className="campo"><label htmlFor="em-end">Endereço</label><input id="em-end" value={editEmp.endereco ?? ''} onChange={(e) => setEditEmp({ ...editEmp, endereco: e.target.value })} placeholder="Rua, número" /></div>
                    <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="botao">Salvar</button><button type="button" className="botao-sec" onClick={() => setEditEmp(null)}>Cancelar</button></div>
                  </form>
                ) : (
                  <button type="button" className="link-linha" style={{ textAlign: 'left' }} onClick={() => setEditEmp(em)}>
                    <strong>{em.razao_social}</strong> · {em.cnpj ? `CNPJ ${em.cnpj}` : <em>sem CNPJ</em>} · {em.cidade ?? <em>sem cidade</em>} · {em.endereco ?? <em>sem endereço</em>} ✏️
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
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
              <option value="">Todas</option><OpcoesLotacao filiais={filiais} empresas={empresas} /><option value="__sem">Sem loja definida</option>
            </select></div>
          <FiltroSetorCargo lista={lista} setor={setor} setSetor={setSetor} cargo={cargo} setCargo={setCargo} id="tm" />
          <div className="campo"><label htmlFor="tm-busca">Colaborador</label><input id="tm-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou CPF" /></div>
          <div className="campo curto"><label htmlFor="tm-data">Data do termo (rodapé)</label><input id="tm-data" type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
        </div>
        <p className="kpi-nota">{data ? `O termo sai com a data de ${new Date(`${data}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}.` : 'Sem data escolhida, o termo sai com "____ de ______________ de ______" para preencher à mão.'}{data && <> <button type="button" className="link-linha" onClick={() => setData('')}>limpar data</button></>}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="botao" disabled={!vis.some((c) => !pendente(c))} onClick={() => setImprimir(vis.filter((c) => !pendente(c)))}>🖨️ Imprimir {vis.length === lista.length ? 'todos' : 'os da lista'} ({vis.filter((c) => !pendente(c)).length})</button>
          <button type="button" className="botao-sec" disabled={!vis.length} onClick={() => setHorario('lote')}>🕒 Turno e dias para os da lista ({vis.length})</button>
        </div>
        {vis.some(pendente) && <p className="kpi-nota">⏳ {vis.filter(pendente).length} pendente(s) não entram na impressão: falta matrícula e CPF (vêm dos relatórios da folha).</p>}
      </section>
      {horario === 'lote' && <Janela fechar={() => setHorario(null)} rotulo="Turno e dias" largura={820}><FormHorario filiais={filiais} empresas={empresas} titulo={`🕒 Turno e dias para ${vis.length} colaborador(es)${setor ? ` · setor ${setor === '__sem' ? 'sem setor' : setor}` : ''}${cargo ? ` · ${cargo}` : ''}`} lote={vis} fechar={() => setHorario(null)} feito={() => { setHorario(null); recarregar() }} /></Janela>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {vis.map((c) => (
          <li key={c.id} className="linha-tom" style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span><strong>{c.nome}</strong>{pendente(c) && <span className="aviso-alerta" style={{ marginLeft: 6, padding: '1px 6px', fontSize: 12 }}>⏳ pendente</span>}<br /><span className="kpi-nota">{[c.cargo, c.setor, c.turno && `${c.turno}${c.dias_trabalho ? ` (${c.dias_trabalho})` : ''}`].filter(Boolean).join(' · ')}{[!c.cpf && 'sem CPF', !c.ctps && 'sem CTPS', !c.admissao && 'sem admissão', c.salario == null && 'sem salário', !c.turno && 'horário em branco'].filter(Boolean).map((x) => ` · ${x}`).join('')}</span></span>
            <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="botao-sec" onClick={() => setHorario(horario === c.id ? null : c.id)}>🕒 Turno e dias</button>
              {!pendente(c) && <button type="button" className="botao-sec" onClick={() => setImprimir([c])}>🖨️ Imprimir</button>}
            </span>
            {horario === c.id && <div style={{ flexBasis: '100%' }}><FormHorario filiais={filiais} empresas={empresas} titulo={`🕒 ${c.nome}`} lote={[c]} fechar={() => setHorario(null)} feito={() => { setHorario(null); recarregar() }} /></div>}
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
          {imprimir.map((c) => <FolhaTermo key={c.id} c={c} filial={filiais.find((f) => f.id === c.filial_id)} empresa={empresas.find((e) => e.id === c.empresa_id)} data={data} />)}
        </div>,
        document.body,
      )}
    </>
  )
}

// Turno, dias de trabalho/repouso e horários (cláusula quarta do termo): um colaborador ou todos da lista
const CAMPOS_HORARIO = ['setor', 'turno', 'dias_trabalho', 'dias_repouso', 'entrada', 'intervalo_inicio', 'intervalo_fim', 'saida', 'domingo_inicio', 'domingo_fim'] as const
type CampoHorario = typeof CAMPOS_HORARIO[number]
function FormHorario({ titulo, lote, filiais, empresas, fechar, feito }: { titulo: string; lote: Colaborador[]; filiais: FilialTermo[]; empresas: EmpresaRH[]; fechar: () => void; feito: () => void }) {
  const { simulando } = useAuth()
  const um = lote.length === 1 ? lote[0] : null
  const [f, setF] = useState<Record<CampoHorario, string>>(() => Object.fromEntries(CAMPOS_HORARIO.map((k) => [k, um?.[k] ?? ''])) as Record<CampoHorario, string>)
  const [soVazios, setSoVazios] = useState(true)
  const [lotacao, setLotacao] = useState(lote.length === 1 ? lotacaoDe(lote[0]) : '__manter')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const hora = (v: string) => !v.trim() || /^([01]?\d|2[0-3])[:h]?[0-5]\d$/.test(v.trim())
  const fmtHora = (v: string) => { const m = v.trim().match(/^(\d{1,2})[:h]?(\d{2})$/); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : v.trim() }
  const campo = (k: CampoHorario, rot: string, ph: string, curto = false) => (
    <div className={`campo${curto ? ' curto' : ''}`}><label htmlFor={`hr-${k}-${um?.id ?? 'lote'}`}>{rot}</label>
      <input id={`hr-${k}-${um?.id ?? 'lote'}`} value={f[k]} placeholder={ph} inputMode={curto ? 'numeric' : undefined} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
  )
  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    const horas: CampoHorario[] = ['entrada', 'intervalo_inicio', 'intervalo_fim', 'saida', 'domingo_inicio', 'domingo_fim']
    if (horas.some((k) => !hora(f[k]))) { setErro('Horário inválido. Use o formato 07:00.'); return }
    const dados = Object.fromEntries(CAMPOS_HORARIO.map((k) => [k, horas.includes(k) ? (f[k].trim() ? fmtHora(f[k]) : null) : k === 'setor' ? (f[k].trim().toUpperCase() || null) : (f[k].trim() || null)]))
    const alvo = um ? lote : soVazios && CAMPOS_HORARIO.some((k) => k !== 'setor' && f[k].trim()) ? lote.filter((c) => !c.turno && !c.dias_trabalho) : lote
    if (!um && !CAMPOS_HORARIO.some((k) => f[k].trim()) && lotacao === '__manter') { setErro('Preencha pelo menos um campo.'); return }
    if (!alvo.length) { setErro('Todos da lista já têm horário. Desmarque "só para quem está sem horário" para trocar de todos.'); return }
    setSalvando(true); setErro('')
    // no lote, campo em branco não apaga o que a pessoa já tem
    const atualizar = { ...(um ? dados : Object.fromEntries(Object.entries(dados).filter(([, v]) => v != null))), ...(lotacao !== '__manter' ? dadosLotacao(lotacao) : {}) }
    const { error } = await supabase.from('rh_colaboradores').update(atualizar).in('id', alvo.map((c) => c.id))
    setSalvando(false)
    if (error) { setErro('Não foi possível salvar.'); return }
    feito()
  }
  return (
    <form className="cartao form" onSubmit={salvar} noValidate style={{ border: '2px solid var(--acento)', marginTop: 6 }}>
      <h3 style={{ margin: 0 }}>{titulo}</h3>
      <div className="form-linha">
        <div className="campo"><label htmlFor={`hr-loja-${um?.id ?? 'lote'}`}>Loja</label>
          <select id={`hr-loja-${um?.id ?? 'lote'}`} value={lotacao} onChange={(e) => setLotacao(e.target.value)}>
            {!um && <option value="__manter">— não mudar —</option>}
            <option value="">Sem loja</option><OpcoesLotacao filiais={filiais} empresas={empresas} />
          </select></div>
        {campo('setor', 'Setor (sai no termo)', 'Ex.: DEPÓSITO')}
      </div>
      <div className="form-linha">{campo('turno', 'Turno', 'Ex.: Manhã')}</div>
      <div className="form-linha">{campo('dias_trabalho', 'Dias de trabalho', 'Ex.: segunda a sexta')}{campo('dias_repouso', 'Dias de repouso', 'Ex.: sábado e domingo')}</div>
      <div className="form-linha">{campo('entrada', 'Entrada', '07:00', true)}{campo('intervalo_inicio', 'Intervalo das', '11:00', true)}{campo('intervalo_fim', 'às', '12:00', true)}{campo('saida', 'Saída', '16:24', true)}</div>
      <div className="form-linha">{campo('domingo_inicio', 'Domingos das', '07:00', true)}{campo('domingo_fim', 'às', '13:00', true)}</div>
      {!um && <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={soVazios} onChange={(e) => setSoVazios(e.target.checked)} /> Só para quem está sem horário ({lote.filter((c) => !c.turno && !c.dias_trabalho).length} de {lote.length})</label>}
      <p className="kpi-nota">{um ? 'Campo em branco sai no termo com a linha para preencher à mão.' : 'Campo em branco não muda o que cada um já tem.'}</p>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="botao" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar'}</button><button type="button" className="botao-sec" onClick={fechar}>Cancelar</button></div>
    </form>
  )
}
