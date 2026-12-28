import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import Janela from '../components/Janela'

// São Luiz Email: ler e enviar e-mail (IMAP/SMTP) pelo Archive, como no Thunderbird.
// A senha é digitada aqui e vai cifrada para o servidor; os e-mails não são guardados no banco.
interface Conta { id: number; nome: string; email: string; usuario: string; imap_host: string; imap_porta: number; imap_seguro: boolean; smtp_host: string | null; smtp_porta: number | null; smtp_seguro: boolean | null }
interface Pasta { caminho: string; nome: string; especial: string | null; naoLidos: number }
interface Pessoa { nome: string; email: string }
interface Resumo { uid: number; assunto: string; data: string | null; de: Pessoa[]; para: Pessoa[]; lido: boolean; tamanho: number; anexo: boolean }
interface Mensagem { uid: number; assunto: string; data: string | null; idMensagem: string | null; de: Pessoa[]; para: Pessoa[]; cc: Pessoa[]; responderPara: Pessoa[]; html: string | null; texto: string; anexos: { indice: number; nome: string; tipo: string; tamanho: number }[] }
interface Rascunho { para: string; cc: string; assunto: string; texto: string; emResposta?: string; anexos: { nome: string; tipo: string; base64: string; tamanho: number }[] }

const ICONE_PASTA: Record<string, string> = { '\\Inbox': '📥', '\\Sent': '📤', '\\Drafts': '📝', '\\Trash': '🗑️', '\\Junk': '🚫', '\\Archive': '🗄️' }
const NOME_PASTA: Record<string, string> = { '\\Sent': 'Enviados', '\\Drafts': 'Rascunhos', '\\Trash': 'Lixeira', '\\Junk': 'Spam', '\\Archive': 'Arquivo' }
const nomePasta = (p: Pasta) => (p.caminho.toUpperCase() === 'INBOX' ? 'Caixa de entrada' : p.especial && NOME_PASTA[p.especial] ? NOME_PASTA[p.especial] : p.nome)
const pessoa = (p?: Pessoa) => (p ? p.nome || p.email : '')
const quando = (d: string | null) => {
  if (!d) return ''
  const x = new Date(d), hoje = new Date()
  return x.toDateString() === hoje.toDateString() ? x.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : x.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: x.getFullYear() === hoje.getFullYear() ? undefined : '2-digit' })
}
const tamanho = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

async function chamar<T>(corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('email', { body: corpo })
  if (error) {
    let msg = 'Não foi possível falar com o servidor de e-mail.'
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) msg = j.erro } catch { /* sem corpo */ }
    throw new Error(msg)
  }
  if ((data as { erro?: string })?.erro) throw new Error((data as { erro: string }).erro)
  return data as T
}

// envio: pela função da Vercel em São Paulo (a KingHost recusa SMTP vindo de fora do Brasil)
async function ponte<T>(corpo: Record<string, unknown>): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Faça login de novo.')
  let r: Response
  try { r = await fetch('/api/email-enviar', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Sem conexão com o servidor de envio.') }
  if (r.status === 413) throw new Error('Anexos grandes demais: o limite é de uns 3 MB por envio.')
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j?.erro) throw new Error(j?.erro ?? 'Não foi possível enviar.')
  return j as T
}

// provedores mais comuns: preenche servidor e porta
const PROVEDORES: Record<string, { nome: string; imap: string; imapPorta: number; smtp: string; smtpPorta: number; dica?: string }> = {
  gmail: { nome: 'Gmail / Google Workspace', imap: 'imap.gmail.com', imapPorta: 993, smtp: 'smtp.gmail.com', smtpPorta: 465, dica: 'No Google é preciso usar uma "senha de app" (Conta Google → Segurança → Senhas de app), não a senha normal.' },
  kinghost: { nome: 'KingHost (uni5.net)', imap: 'imap.uni5.net', imapPorta: 993, smtp: 'smtp.uni5.net', smtpPorta: 587, dica: 'No servidor de saída use o mesmo do Thunderbird (ex.: smtp.seudominio.com.br, porta 587).' },
  locaweb: { nome: 'Locaweb', imap: 'email-ssl.com.br', imapPorta: 993, smtp: 'email-ssl.com.br', smtpPorta: 465 },
  outro: { nome: 'Outro (copiar do Thunderbird)', imap: '', imapPorta: 993, smtp: '', smtpPorta: 465, dica: 'No Thunderbird: Configurações da conta → Servidor (entrada, IMAP) e Servidor de saída (SMTP). Use as portas com SSL/TLS: 993 e 465.' },
}

function FormConta({ atual, fechar, feito }: { atual?: Conta; fechar: () => void; feito: (id: number) => void }) {
  const [prov, setProv] = useState(atual ? 'outro' : 'outro')
  const [f, setF] = useState({
    nome: atual?.nome ?? '', email: atual?.email ?? '', usuario: atual?.usuario ?? '', senha: '',
    imap_host: atual?.imap_host ?? '', imap_porta: String(atual?.imap_porta ?? 993), imap_seguro: atual?.imap_seguro ?? true,
    smtp_host: atual?.smtp_host ?? '', smtp_porta: String(atual?.smtp_porta ?? 465), smtp_seguro: atual?.smtp_seguro ?? true,
  })
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'ok'; texto: string } | null>(null)
  const [salvando, setSalvando] = useState(false)
  const muda = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }))
  const escolher = (p: string) => {
    setProv(p); const d = PROVEDORES[p]
    if (d.imap) setF((x) => ({ ...x, imap_host: d.imap, imap_porta: String(d.imapPorta), imap_seguro: true, smtp_host: d.smtp, smtp_porta: String(d.smtpPorta), smtp_seguro: d.smtpPorta === 465 }))
  }
  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setMsg(null)
    if (!f.email.includes('@')) { setMsg({ tipo: 'erro', texto: 'Informe o e-mail.' }); return }
    if (!f.imap_host.trim()) { setMsg({ tipo: 'erro', texto: 'Informe o servidor de entrada (IMAP).' }); return }
    if (!atual && !f.senha) { setMsg({ tipo: 'erro', texto: 'Informe a senha do e-mail.' }); return }
    setSalvando(true)
    const { data, error } = await supabase.rpc('email_salvar_conta', {
      p_id: atual?.id ?? null, p_nome: f.nome.trim() || f.email.trim(), p_email: f.email.trim(), p_usuario: f.usuario.trim() || f.email.trim(),
      p_imap_host: f.imap_host.trim(), p_imap_porta: Number(f.imap_porta) || 993, p_imap_seguro: Number(f.imap_porta) === 993,
      p_smtp_host: f.smtp_host.trim(), p_smtp_porta: Number(f.smtp_porta) || 465, p_smtp_seguro: Number(f.smtp_porta) === 465, p_senha: f.senha || null,
    })
    if (error) { setSalvando(false); setMsg({ tipo: 'erro', texto: error.message.includes('unique') || error.code === '23505' ? 'Você já cadastrou este e-mail.' : 'Não foi possível salvar. Confira os dados.' }); return }
    setF((x) => ({ ...x, senha: '' }))
    // testa a conexão logo depois de salvar
    try {
      await chamar<{ imap: string }>({ acao: 'testar', conta: data })
      if (f.smtp_host.trim()) {
        const t = await ponte<{ ok: boolean; erro?: string }>({ acao: 'testar', conta: data }).catch((e) => ({ ok: false, erro: (e as Error).message }))
        if (!t.ok) { setSalvando(false); setMsg({ tipo: 'erro', texto: `Leitura OK, mas o envio falhou: ${t.erro}` }); return }
      }
      setSalvando(false)
      feito(Number(data))
    } catch (err) { setSalvando(false); setMsg({ tipo: 'erro', texto: `Conta salva, mas a conexão falhou: ${(err as Error).message}` }) }
  }
  return (
    <form className="cartao form" onSubmit={salvar} style={{ border: '2px solid var(--acento)', gap: 10 }}>
      <h3 style={{ margin: 0 }}>{atual ? '✏️ Editar conta' : '➕ Adicionar conta de e-mail'}</h3>
      {!atual && (
        <div className="campo"><label htmlFor="em-prov">Onde é o seu e-mail?</label>
          <select id="em-prov" value={prov} onChange={(e) => escolher(e.target.value)}>
            {Object.entries(PROVEDORES).map(([k, p]) => <option key={k} value={k}>{p.nome}</option>)}
          </select></div>
      )}
      {PROVEDORES[prov]?.dica && <p className="kpi-nota">💡 {PROVEDORES[prov].dica}</p>}
      <div className="form-linha">
        <div className="campo"><label htmlFor="em-email">E-mail</label><input id="em-email" type="email" autoComplete="off" value={f.email} onChange={(e) => muda('email', e.target.value)} placeholder="nome@saoluiz.com.br" /></div>
        <div className="campo"><label htmlFor="em-nome">Nome da conta</label><input id="em-nome" value={f.nome} onChange={(e) => muda('nome', e.target.value)} placeholder="Ex.: TI, Compras, Pessoal" /></div>
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="em-usuario">Usuário (se for diferente do e-mail)</label><input id="em-usuario" autoComplete="off" value={f.usuario} onChange={(e) => muda('usuario', e.target.value)} placeholder="normalmente é o próprio e-mail" /></div>
        <div className="campo"><label htmlFor="em-senha">Senha do e-mail{atual ? ' (deixe em branco para manter)' : ''}</label><input id="em-senha" type="password" autoComplete="new-password" value={f.senha} onChange={(e) => muda('senha', e.target.value)} /></div>
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="em-imap">Servidor de entrada (IMAP)</label><input id="em-imap" value={f.imap_host} onChange={(e) => muda('imap_host', e.target.value)} placeholder="imap.seudominio.com.br" /></div>
        <div className="campo" style={{ maxWidth: 110 }}><label htmlFor="em-imap-p">Porta</label><input id="em-imap-p" inputMode="numeric" value={f.imap_porta} onChange={(e) => muda('imap_porta', e.target.value)} /></div>
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="em-smtp">Servidor de saída (SMTP)</label><input id="em-smtp" value={f.smtp_host} onChange={(e) => muda('smtp_host', e.target.value)} placeholder="smtp.seudominio.com.br" /></div>
        <div className="campo" style={{ maxWidth: 110 }}><label htmlFor="em-smtp-p">Porta</label><input id="em-smtp-p" inputMode="numeric" value={f.smtp_porta} onChange={(e) => { muda('smtp_porta', e.target.value); muda('smtp_seguro', e.target.value !== '587') }} /></div>
      </div>
      <p className="kpi-nota">🔒 A senha vai cifrada para o servidor do Archive e não aparece para ninguém, nem para o master. Entrada: porta 993 (SSL). Envio: a mesma configuração do Thunderbird (porta 587 ou 465).</p>
      {msg && <div className={msg.tipo === 'erro' ? 'aviso-alerta' : 'linha-tom tom-ok'}>{msg.texto}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="submit" className="botao" disabled={salvando}>{salvando ? 'Salvando e testando…' : 'Salvar e testar'}</button>
        <button type="button" className="botao-sec" onClick={fechar}>Cancelar</button>
      </div>
    </form>
  )
}

function arquivoBase64(a: File): Promise<string> {
  return new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = falha; r.readAsDataURL(a) })
}

function Escrever({ conta, inicial, fechar, enviado }: { conta: Conta; inicial: Rascunho; fechar: () => void; enviado: (via?: string) => void }) {
  const [r, setR] = useState<Rascunho>(inicial)
  const [msg, setMsg] = useState('')
  const [enviando, setEnviando] = useState(false)
  const total = r.anexos.reduce((s, a) => s + a.tamanho, 0)
  async function anexar(arqs: FileList | null) {
    if (!arqs) return
    const novos = await Promise.all(Array.from(arqs).map(async (a) => ({ nome: a.name, tipo: a.type || 'application/octet-stream', tamanho: a.size, base64: await arquivoBase64(a) })))
    setR((x) => ({ ...x, anexos: [...x.anexos, ...novos] }))
  }
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setMsg('')
    if (!r.para.trim()) { setMsg('Informe o destinatário.'); return }
    if (total > 3 * 1024 * 1024) { setMsg('Anexos acima de 3 MB no total. Tire algum (ou mande um link).'); return }
    setEnviando(true)
    try { const ok = await ponte<{ via?: string }>({ acao: 'enviar', conta: conta.id, para: r.para, cc: r.cc, assunto: r.assunto, texto: r.texto, emResposta: r.emResposta, anexos: r.anexos.map(({ nome, tipo, base64 }) => ({ nome, tipo, base64 })) }); enviado(ok.via) }
    catch (err) { setMsg((err as Error).message) }
    setEnviando(false)
  }
  return (
    <form className="cartao form" onSubmit={enviar} style={{ border: '2px solid var(--acento)', gap: 10 }}>
      <h3 style={{ margin: 0 }}>✉️ {r.emResposta ? 'Responder' : 'Nova mensagem'} <span className="kpi-nota">de {conta.email}</span></h3>
      <div className="campo"><label htmlFor="es-para">Para</label><input id="es-para" value={r.para} onChange={(e) => setR({ ...r, para: e.target.value })} placeholder="email@exemplo.com, outro@exemplo.com" /></div>
      <div className="campo"><label htmlFor="es-cc">Cc</label><input id="es-cc" value={r.cc} onChange={(e) => setR({ ...r, cc: e.target.value })} /></div>
      <div className="campo"><label htmlFor="es-assunto">Assunto</label><input id="es-assunto" value={r.assunto} onChange={(e) => setR({ ...r, assunto: e.target.value })} /></div>
      <div className="campo"><label htmlFor="es-texto">Mensagem</label><textarea id="es-texto" rows={10} value={r.texto} onChange={(e) => setR({ ...r, texto: e.target.value })} /></div>
      <div className="campo"><label htmlFor="es-anexo">📎 Anexos</label><input id="es-anexo" type="file" multiple onChange={(e) => { anexar(e.target.files); e.target.value = '' }} /></div>
      {r.anexos.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{r.anexos.map((a, i) => <li key={i}>{a.nome} · {tamanho(a.tamanho)} <button type="button" className="link-linha" onClick={() => setR((x) => ({ ...x, anexos: x.anexos.filter((_, j) => j !== i) }))}>tirar</button></li>)}</ul>}
      {msg && <div className="aviso-alerta">{msg}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="botao" disabled={enviando}>{enviando ? 'Enviando…' : '📤 Enviar'}</button>
        <button type="button" className="botao-sec" onClick={fechar}>Descartar</button>
      </div>
    </form>
  )
}

// corpo HTML do e-mail num quadro isolado: sem scripts e sem acesso ao Archive; links abrem em outra aba
function CorpoHtml({ html }: { html: string }) {
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'; frame-src 'none'"><base target="_blank"><style>body{font-family:Arial,sans-serif;font-size:14px;margin:8px;color:#1b2320;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}</style></head><body>${html}</body></html>`
  const [altura, setAltura] = useState(400)
  return <iframe title="Conteúdo do e-mail" sandbox="allow-popups allow-popups-to-escape-sandbox allow-same-origin" srcDoc={doc} style={{ width: '100%', height: altura, border: '1px solid var(--borda, #ddd)', borderRadius: 8, background: '#fff' }}
    onLoad={(e) => { try { const h = (e.target as HTMLIFrameElement).contentDocument?.body.scrollHeight; if (h) setAltura(Math.min(Math.max(h + 30, 200), 4000)) } catch { /* sem acesso */ } }} />
}

export default function Email() {
  const { simulando } = useAuth()
  const [contas, setContas] = useState<Conta[] | null>(null)
  const [contaId, setContaId] = useState<number | null>(null)
  const [modo, setModo] = useState<'' | 'nova' | 'editar'>('')
  const [pastas, setPastas] = useState<Pasta[]>([])
  const [pasta, setPasta] = useState('INBOX')
  const [lista, setLista] = useState<{ total: number; pagina: number; porPagina: number; mensagens: Resumo[] } | null>(null)
  const [busca, setBusca] = useState('')
  const [buscaAtiva, setBuscaAtiva] = useState('')
  const [aberta, setAberta] = useState<Mensagem | null>(null)
  const [escrevendo, setEscrevendo] = useState<Rascunho | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const conta = contas?.find((c) => c.id === contaId)

  const carregarContas = async (escolher?: number) => {
    const { data } = await supabase.from('email_contas').select('id, nome, email, usuario, imap_host, imap_porta, imap_seguro, smtp_host, smtp_porta, smtp_seguro').order('nome')
    const cs = (data as Conta[]) ?? []
    setContas(cs)
    const salvo = Number(localStorageSeguro('email_conta'))
    setContaId(escolher ?? (cs.find((c) => c.id === salvo) ? salvo : cs[0]?.id ?? null))
  }
  useEffect(() => { if (!simulando) carregarContas() }, [simulando])

  async function carregarLista(pagina = 1, termo = buscaAtiva) {
    if (!contaId) return
    setCarregando(true); setErro('')
    try { setLista(await chamar({ acao: 'lista', conta: contaId, pasta, pagina, busca: termo })) } catch (e) { setErro((e as Error).message); setLista(null) }
    setCarregando(false)
  }
  useEffect(() => {
    if (!contaId) return
    gravarLocal('email_conta', String(contaId))
    setAberta(null); setLista(null); setPastas([])
    chamar<{ pastas: Pasta[] }>({ acao: 'pastas', conta: contaId }).then((r) => setPastas(r.pastas)).catch((e) => setErro((e as Error).message))
  }, [contaId])
  useEffect(() => { setAberta(null); carregarLista(1) }, [contaId, pasta, buscaAtiva]) // eslint-disable-line react-hooks/exhaustive-deps

  async function abrir(m: Resumo) {
    setCarregando(true); setErro('')
    try {
      setAberta(await chamar({ acao: 'ler', conta: contaId, pasta, uid: m.uid }))
      if (!m.lido) setLista((l) => l && { ...l, mensagens: l.mensagens.map((x) => (x.uid === m.uid ? { ...x, lido: true } : x)) })
    } catch (e) { setErro((e as Error).message) }
    setCarregando(false)
  }
  async function baixar(indice: number) {
    if (!aberta) return
    try {
      const a = await chamar<{ nome: string; tipo: string; base64: string }>({ acao: 'anexo', conta: contaId, pasta, uid: aberta.uid, indice })
      const bin = Uint8Array.from(atob(a.base64), (ch) => ch.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bin], { type: a.tipo }))
      const link = document.createElement('a'); link.href = url; link.download = a.nome; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    } catch (e) { setErro((e as Error).message) }
  }
  async function excluir() {
    if (!aberta || !window.confirm('Mover esta mensagem para a lixeira?')) return
    try { await chamar({ acao: 'excluir', conta: contaId, pasta, uid: aberta.uid }); setAberta(null); carregarLista(lista?.pagina ?? 1) } catch (e) { setErro((e as Error).message) }
  }
  async function naoLida() {
    if (!aberta) return
    try { await chamar({ acao: 'lido', conta: contaId, pasta, uid: aberta.uid, lido: false }); setLista((l) => l && { ...l, mensagens: l.mensagens.map((x) => (x.uid === aberta.uid ? { ...x, lido: false } : x)) }); setAberta(null) } catch (e) { setErro((e as Error).message) }
  }
  const citar = (m: Mensagem) => `\n\n\nEm ${m.data ? new Date(m.data).toLocaleString('pt-BR') : ''}, ${pessoa(m.de[0])} <${m.de[0]?.email ?? ''}> escreveu:\n${(m.texto || '').split('\n').map((l) => `> ${l}`).join('\n')}`
  const responder = (todos: boolean) => aberta && setEscrevendo({
    para: (aberta.responderPara[0] ?? aberta.de[0])?.email ?? '',
    cc: todos ? [...aberta.para, ...aberta.cc].map((p) => p.email).filter((e) => e && e.toLowerCase() !== conta?.email).join(', ') : '',
    assunto: /^re:/i.test(aberta.assunto) ? aberta.assunto : `Re: ${aberta.assunto}`, texto: citar(aberta), emResposta: aberta.idMensagem ?? undefined, anexos: [],
  })
  const encaminhar = () => aberta && setEscrevendo({ para: '', cc: '', assunto: /^enc:|^fwd?:/i.test(aberta.assunto) ? aberta.assunto : `Enc: ${aberta.assunto}`, texto: `\n\n\n---------- Mensagem encaminhada ----------\nDe: ${pessoa(aberta.de[0])} <${aberta.de[0]?.email ?? ''}>\nData: ${aberta.data ? new Date(aberta.data).toLocaleString('pt-BR') : ''}\nAssunto: ${aberta.assunto}\n\n${aberta.texto}`, anexos: [] })

  const cab = <header className="cabecalho"><span>Administrativo</span><h1>São Luiz <em>Email</em></h1></header>
  if (simulando) return <>{cab}<div className="cartao"><p>No modo "Ver como" o e-mail não abre: cada pessoa vê só as próprias contas.</p></div></>
  if (contas === null) return <>{cab}<p className="kpi-nota">Carregando…</p></>
  if (!contas.length || modo === 'nova') return (
    <>{cab}
      {!contas.length && <div className="cartao"><p>Leia e envie seus e-mails aqui dentro do Archive, como no Thunderbird. Comece cadastrando sua conta: use os mesmos dados do Thunderbird.</p></div>}
      <FormConta fechar={() => setModo('')} feito={(id) => { setModo(''); carregarContas(id) }} />
    </>
  )
  const pastaAtual = pastas.find((p) => p.caminho === pasta)
  const paginas = lista ? Math.max(1, Math.ceil(lista.total / lista.porPagina)) : 1

  return (
    <>
      {cab}
      <div className="form-linha" style={{ alignItems: 'end' }}>
        <div className="campo"><label htmlFor="em-conta">Conta</label>
          <select id="em-conta" value={contaId ?? ''} onChange={(e) => { setContaId(Number(e.target.value)); setPasta('INBOX'); setBusca(''); setBuscaAtiva('') }}>
            {contas.map((c) => <option key={c.id} value={c.id}>{c.nome} · {c.email}</option>)}
          </select></div>
        <div className="campo"><label htmlFor="em-pasta">Pasta</label>
          <select id="em-pasta" value={pasta} onChange={(e) => { setPasta(e.target.value); setBusca(''); setBuscaAtiva('') }}>
            {!pastas.length && <option value="INBOX">Caixa de entrada</option>}
            {pastas.map((p) => <option key={p.caminho} value={p.caminho}>{ICONE_PASTA[p.especial ?? ''] ?? (p.caminho.toUpperCase() === 'INBOX' ? '📥' : '📁')} {nomePasta(p)}{p.naoLidos ? ` (${p.naoLidos})` : ''}</option>)}
          </select></div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="botao" onClick={() => setEscrevendo({ para: '', cc: '', assunto: '', texto: '', anexos: [] })}>✉️ Escrever</button>
        <button type="button" className="botao-sec" onClick={() => { carregarLista(1); if (contaId) chamar<{ pastas: Pasta[] }>({ acao: 'pastas', conta: contaId }).then((r) => setPastas(r.pastas)).catch(() => {}) }}>🔄 Atualizar</button>
        <button type="button" className="botao-sec" onClick={() => setModo('nova')}>➕ Conta</button>
        <button type="button" className="botao-sec" onClick={() => setModo(modo === 'editar' ? '' : 'editar')}>⚙️ Esta conta</button>
      </div>
      {modo === 'editar' && conta && (
        <Janela fechar={() => setModo('')} rotulo="Esta conta" largura={820}>
        <>
          <FormConta atual={conta} fechar={() => setModo('')} feito={(id) => { setModo(''); carregarContas(id); setAviso('Conta atualizada.') }} />
          <button type="button" className="link-linha" style={{ color: 'var(--perigo, #a1262f)' }} onClick={async () => {
            if (!window.confirm(`Tirar a conta ${conta.email} do Archive? Os e-mails continuam no servidor.`)) return
            await supabase.rpc('email_excluir_conta', { p_id: conta.id }); setModo(''); carregarContas()
          }}>Tirar esta conta do Archive</button>
        </>
              </Janela>
      )}
      {escrevendo && conta && <Janela fechar={() => setEscrevendo(null)} rotulo="Escrever e-mail" largura={900}><Escrever conta={conta} inicial={escrevendo} fechar={() => setEscrevendo(null)} enviado={(via) => { setEscrevendo(null); setAviso(`✔ E-mail enviado${via ? ` (por ${via})` : ''}.`); setTimeout(() => setAviso(''), 6000) }} /></Janela>}
      {aviso && <div className="linha-tom tom-ok">{aviso}</div>}
      {erro && <div className="aviso-alerta">{erro}</div>}

      {aberta ? (
        <section className="cartao" style={{ gap: 10 }}>
          <button type="button" className="link-linha" style={{ justifySelf: 'start' }} onClick={() => setAberta(null)}>← {pastaAtual ? nomePasta(pastaAtual) : 'Voltar'}</button>
          <h2 style={{ margin: 0, fontSize: 20 }}>{aberta.assunto || '(sem assunto)'}</h2>
          <div className="kpi-nota">
            <strong>{pessoa(aberta.de[0])}</strong> {aberta.de[0]?.email && `<${aberta.de[0].email}>`}<br />
            Para: {aberta.para.map((p) => p.email).join(', ')}{aberta.cc.length ? ` · Cc: ${aberta.cc.map((p) => p.email).join(', ')}` : ''}<br />
            {aberta.data && new Date(aberta.data).toLocaleString('pt-BR')}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao-sec" onClick={() => responder(false)}>↩️ Responder</button>
            <button type="button" className="botao-sec" onClick={() => responder(true)}>↩️ Todos</button>
            <button type="button" className="botao-sec" onClick={encaminhar}>➡️ Encaminhar</button>
            <button type="button" className="botao-sec" onClick={naoLida}>✉️ Não lida</button>
            <button type="button" className="botao-sec" onClick={excluir}>🗑️ Excluir</button>
          </div>
          {aberta.anexos.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {aberta.anexos.map((a) => <button key={a.indice} type="button" className="botao-sec" style={{ fontSize: 13 }} onClick={() => baixar(a.indice)}>📎 {a.nome} · {tamanho(a.tamanho)}</button>)}
            </div>
          )}
          {aberta.html ? <CorpoHtml html={aberta.html} /> : <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', margin: 0 }}>{aberta.texto}</pre>}
        </section>
      ) : (
        <>
          <form className="form-linha" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); setBuscaAtiva(busca.trim()) }}>
            <div className="campo"><label htmlFor="em-busca">Buscar (assunto, remetente ou destinatário)</label><input id="em-busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            <button type="submit" className="botao-sec">🔎</button>
            {buscaAtiva && <button type="button" className="link-linha" onClick={() => { setBusca(''); setBuscaAtiva('') }}>limpar</button>}
          </form>
          {carregando && !lista && <p className="kpi-nota">Buscando e-mails…</p>}
          {lista && (
            <>
              <p className="kpi-nota">{lista.total} mensagem(ns){buscaAtiva ? ` com "${buscaAtiva}"` : ''}{carregando ? ' · atualizando…' : ''}</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
                {lista.mensagens.map((m) => {
                  const enviados = pastaAtual?.especial === '\\Sent'
                  return (
                    <li key={m.uid}>
                      <button type="button" className="linha-tom" onClick={() => abrir(m)} style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 2, cursor: 'pointer', fontWeight: m.lido ? 'normal' : 'bold', borderLeft: m.lido ? undefined : '4px solid var(--acento)' }}>
                        <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{enviados ? `Para: ${pessoa(m.para[0])}` : pessoa(m.de[0]) || '(sem remetente)'}</span>
                          <span className="kpi-nota" style={{ whiteSpace: 'nowrap' }}>{m.anexo ? '📎 ' : ''}{quando(m.data)}</span>
                        </span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.assunto || '(sem assunto)'}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {paginas > 1 && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                  <button type="button" className="botao-sec" disabled={lista.pagina <= 1 || carregando} onClick={() => carregarLista(lista.pagina - 1)}>‹ Mais novas</button>
                  <span className="kpi-nota">{lista.pagina} de {paginas}</span>
                  <button type="button" className="botao-sec" disabled={lista.pagina >= paginas || carregando} onClick={() => carregarLista(lista.pagina + 1)}>Mais antigas ›</button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </>
  )
}

function localStorageSeguro(k: string) { try { return localStorage.getItem(k) } catch { return null } }
function gravarLocal(k: string, v: string) { try { localStorage.setItem(k, v) } catch { /* sem armazenamento */ } }
