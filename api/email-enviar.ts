// São Luiz Archive — envio de e-mail pela Vercel em São Paulo (região gru1).
// A KingHost recusa SMTP vindo de servidores fora do Brasil; daqui o envio sai com endereço brasileiro, como no Thunderbird.
// Os dados da conta (com a senha) vêm da função "email" do Supabase, só com a chave EMAIL_PONTE_CHAVE + o login da pessoa.
// Nada é guardado aqui.
import nodemailer from 'nodemailer'
import { ImapFlow } from 'imapflow'

export const config = { maxDuration: 60 }

interface Cred {
  email: string; usuario: string; imap_host: string; imap_porta: number
  smtp_host: string | null; smtp_porta: number | null; senha: string
}
interface Req { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown }
interface Res { status(n: number): Res; json(b: unknown): void; setHeader(k: string, v: string): void }

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://biegtsflczhvnwtuqbru.supabase.co'
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''

function detalhe(e: unknown) {
  const x = e as { message?: string; code?: string; response?: string; responseCode?: number }
  return JSON.stringify({ m: x?.message, code: x?.code, resp: x?.response, rc: x?.responseCode })
}
function erroAmigavel(e: unknown) {
  const x = e as { code?: string; responseCode?: number; message?: string }
  if (x?.code === 'EAUTH' || x?.responseCode === 535) return 'Usuário ou senha do e-mail não aceitos pelo servidor de envio.'
  if (/ENOTFOUND|getaddrinfo/i.test(String(x?.message))) return 'Servidor de envio não encontrado. Confira o endereço.'
  if (/timeout|ETIMEDOUT|ECONNREFUSED|ECONNRESET/i.test(`${x?.code} ${x?.message}`)) return 'O servidor de envio não respondeu. Confira o endereço e a porta.'
  return 'Não foi possível enviar.'
}

// tenta AUTH LOGIN e, se recusar, AUTH PLAIN
async function comSmtp<T>(c: Cred, fazer: (t: nodemailer.Transporter) => Promise<T>): Promise<T> {
  let ultimo: unknown
  for (const authMethod of ['LOGIN', 'PLAIN']) {
    const porta = c.smtp_porta ?? 587
    const t = nodemailer.createTransport({
      host: c.smtp_host!, port: porta, secure: porta === 465, authMethod,
      auth: { user: c.usuario, pass: c.senha }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 40000,
    })
    try { return await fazer(t) } catch (e) {
      ultimo = e; console.error('smtp', authMethod, detalhe(e))
      if ((e as { code?: string })?.code !== 'EAUTH') throw e
    } finally { t.close() }
  }
  throw ultimo
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ erro: 'Método não permitido' })
  const chave = process.env.EMAIL_PONTE_CHAVE
  if (!chave) return res.status(500).json({ erro: 'Envio ainda não configurado (falta a chave EMAIL_PONTE_CHAVE na Vercel).' })
  const auth = String(req.headers.authorization ?? '')
  if (!/^Bearer\s+\S+/.test(auth)) return res.status(401).json({ erro: 'Faça login de novo.' })
  const b = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {}) as Record<string, unknown>
  const conta = Number(b.conta)
  if (!Number.isInteger(conta)) return res.status(400).json({ erro: 'Conta inválida.' })

  // dados da conta pela função do Supabase (confere login, acesso e a chave)
  let c: Cred
  try {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/email`, {
      method: 'POST',
      headers: { Authorization: auth, apikey: SUPABASE_KEY, 'Content-Type': 'application/json', 'x-ponte-chave': chave },
      body: JSON.stringify({ acao: 'ponte', conta }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j?.cred) return res.status(r.status === 200 ? 502 : r.status).json({ erro: j?.erro ?? 'Não foi possível ler a conta.' })
    c = j.cred as Cred
  } catch (e) {
    console.error('ponte', detalhe(e))
    return res.status(502).json({ erro: 'Não foi possível falar com o Archive.' })
  }
  if (!c.smtp_host) return res.status(400).json({ erro: 'Esta conta não tem servidor de envio (SMTP) configurado.' })

  if (b.acao === 'testar') {
    try { await comSmtp(c, (t) => t.verify()); return res.status(200).json({ ok: true }) }
    catch (e) { return res.status(200).json({ ok: false, erro: erroAmigavel(e) }) }
  }

  const para = String(b.para ?? '').trim()
  if (!para) return res.status(400).json({ erro: 'Informe o destinatário.' })
  const anexos = (Array.isArray(b.anexos) ? b.anexos : []).slice(0, 10).map((a: { nome?: string; tipo?: string; base64?: string }) => ({
    filename: String(a.nome ?? 'anexo'), contentType: String(a.tipo ?? 'application/octet-stream'), content: Buffer.from(String(a.base64 ?? ''), 'base64'),
  }))
  const msg = {
    from: c.email, to: para, cc: String(b.cc ?? '').trim() || undefined,
    subject: String(b.assunto ?? ''), text: String(b.texto ?? ''),
    inReplyTo: b.emResposta ? String(b.emResposta) : undefined, references: b.emResposta ? String(b.emResposta) : undefined,
    attachments: anexos,
  }
  try { await comSmtp(c, (t) => t.sendMail(msg)) }
  catch (e) { return res.status(502).json({ erro: `Não enviado: ${erroAmigavel(e)}` }) }

  // cópia em "Enviados" (o e-mail já foi; se falhar, só registra)
  try {
    const bruto: Buffer = await new Promise((ok, falha) =>
      nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(msg, (err, info) => (err ? falha(err) : ok(info.message as Buffer))))
    const cl = new ImapFlow({ host: c.imap_host, port: c.imap_porta, secure: c.imap_porta === 993, auth: { user: c.usuario, pass: c.senha }, logger: false })
    await cl.connect()
    const enviados = (await cl.list()).find((p) => p.specialUse === '\\Sent')
    if (enviados) await cl.append(enviados.path, bruto, ['\\Seen'])
    await cl.logout()
  } catch (e) { console.error('enviados', detalhe(e)) }
  return res.status(200).json({ ok: true })
}
