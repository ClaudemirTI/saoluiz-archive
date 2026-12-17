// São Luiz Archive — São Luiz Email: ponte entre o Archive e o servidor de e-mail (IMAP para ler, SMTP para enviar).
// A senha fica no Vault e só é lida aqui, com a chave de serviço, para a conta do próprio usuário logado.
// Nada dos e-mails é guardado no banco: cada pedido conecta, busca e devolve.
import { createClient } from "npm:@supabase/supabase-js@2";
import { ImapFlow } from "npm:imapflow@1.0.171";
import { simpleParser } from "npm:mailparser@3.7.1";
import nodemailer from "npm:nodemailer@6.9.16";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

interface Cred {
  email: string; usuario: string; imap_host: string; imap_porta: number; imap_seguro: boolean;
  smtp_host: string | null; smtp_porta: number | null; smtp_seguro: boolean | null; senha: string;
}

const POR_PAGINA = 30;
// SSL direto só nas portas 993 (IMAP) e 465 (SMTP); nas outras (143, 587) começa sem e sobe para TLS (STARTTLS)
const imapSeguro = (c: Cred) => c.imap_porta === 993;
const smtpSeguro = (c: Cred) => (c.smtp_porta ?? 465) === 465;
// alguns provedores (ex.: KingHost) só aceitam AUTH LOGIN; tenta LOGIN e depois PLAIN
async function comSmtp<T>(c: Cred, fazer: (t: ReturnType<typeof nodemailer.createTransport>) => Promise<T>): Promise<T> {
  let ultimo: unknown;
  for (const authMethod of ["LOGIN", "PLAIN"]) {
    const t = nodemailer.createTransport({
      host: c.smtp_host!, port: c.smtp_porta ?? 465, secure: smtpSeguro(c), authMethod,
      auth: { user: c.usuario, pass: c.senha }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 40000,
    });
    try { return await fazer(t); } catch (e) {
      ultimo = e; console.error("smtp", authMethod, detalhe(e));
      if ((e as { code?: string })?.code !== "EAUTH") throw e;
    } finally { t.close(); }
  }
  throw ultimo;
}

function imap(c: Cred) {
  return new ImapFlow({
    host: c.imap_host, port: c.imap_porta, secure: imapSeguro(c),
    auth: { user: c.usuario, pass: c.senha }, logger: false,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 40000,
  });
}

function detalhe(e: unknown) {
  const x = e as { message?: string; responseText?: string; serverResponseCode?: string; authenticationFailed?: boolean; code?: string; response?: string };
  return JSON.stringify({ m: x?.message, rt: x?.responseText, src: x?.serverResponseCode, auth: x?.authenticationFailed, code: x?.code, resp: x?.response });
}
function erroAmigavel(e: unknown): string {
  const x = e as { authenticationFailed?: boolean; serverResponseCode?: string; responseCode?: number; code?: string };
  if (x?.authenticationFailed || x?.serverResponseCode === "AUTHENTICATIONFAILED" || x?.code === "EAUTH" || x?.responseCode === 535) return "Usuário ou senha do e-mail não aceitos pelo servidor.";
  const m = String((e as { responseText?: string; message?: string })?.responseText ?? (e as Error)?.message ?? e);
  if (/upgrade connection/i.test(m)) return "Esta porta pede STARTTLS, que não funciona aqui. Use a porta 993 (entrada) e 465 (envio).";
  if (/auth|login|credential|password|senha|invalid/i.test(m)) return "Usuário ou senha do e-mail não aceitos pelo servidor.";
  if (/ENOTFOUND|getaddrinfo|dns/i.test(m)) return "Servidor de e-mail não encontrado. Confira o endereço.";
  if (/timeout|timed out|ETIMEDOUT|ECONNREFUSED|ECONNRESET/i.test(m)) return "O servidor de e-mail não respondeu. Confira o endereço e a porta.";
  if (/certificate|self.signed|TLS|SSL/i.test(m)) return "Problema de segurança (certificado) ao conectar no servidor.";
  return "Não foi possível falar com o servidor de e-mail.";
}

const endereco = (a: unknown) => {
  const v = (a as { value?: { name?: string; address?: string }[] })?.value ?? [];
  return v.map((x) => ({ nome: x.name ?? "", email: x.address ?? "" }));
};

// erro de conexão que escapa das promessas não pode derrubar a função
globalThis.addEventListener("unhandledrejection", (e) => { e.preventDefault(); console.error("rejeição solta", String((e as PromiseRejectionEvent).reason)); });
globalThis.addEventListener("error", (e) => { e.preventDefault(); console.error("erro solto", String((e as ErrorEvent).message)); });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  const url = Deno.env.get("SUPABASE_URL")!;
  const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u } = await usuario.auth.getUser();
  if (!u?.user) return json({ erro: "Faça login de novo." }, 401);
  const { data: pode } = await usuario.rpc("tem_acesso", { p_aplicacao: "email", p_minimo: "ver" });
  if (!pode) return json({ erro: "Sem acesso ao São Luiz Email." }, 403);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ erro: "Pedido inválido." }, 400); }
  const acao = String(b.acao ?? "");
  const contaId = Number(b.conta);
  if (!Number.isInteger(contaId)) return json({ erro: "Conta inválida." }, 400);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: credRows, error: credErr } = await admin.rpc("email_credenciais", { p_id: contaId, p_user: u.user.id });
  const c = (credRows as Cred[] | null)?.[0];
  if (credErr || !c) return json({ erro: "Conta de e-mail não encontrada." }, 404);

  // ponte de envio: a função da Vercel em São Paulo pede os dados de envio (a KingHost recusa SMTP vindo de fora do Brasil).
  // Exige a chave combinada EMAIL_PONTE_CHAVE (Supabase e Vercel) além do login da própria pessoa.
  if (acao === "ponte") {
    const esperada = Deno.env.get("EMAIL_PONTE_CHAVE") ?? "";
    const veio = req.headers.get("x-ponte-chave") ?? "";
    let igual = esperada.length >= 16 && veio.length === esperada.length;
    for (let i = 0; i < esperada.length && i < veio.length; i++) igual = igual && esperada.charCodeAt(i) === veio.charCodeAt(i);
    if (!igual) return json({ erro: "Ponte de envio não autorizada." }, 403);
    return json({ cred: c });
  }

  const pasta = String(b.pasta ?? "INBOX");
  const uid = b.uid != null ? String(b.uid) : "";

  // ---------- enviar (SMTP) ----------
  if (acao === "enviar") {
    if (!c.smtp_host) return json({ erro: "Esta conta não tem servidor de envio (SMTP) configurado." }, 400);
    const para = String(b.para ?? "").trim();
    if (!para) return json({ erro: "Informe o destinatário." }, 400);
    const anexos = (Array.isArray(b.anexos) ? b.anexos : []).slice(0, 10).map((a: { nome?: string; tipo?: string; base64?: string }) => ({
      filename: String(a.nome ?? "anexo"), contentType: String(a.tipo ?? "application/octet-stream"), content: String(a.base64 ?? ""), encoding: "base64",
    }));
    const msg = {
      from: c.email, to: para, cc: String(b.cc ?? "").trim() || undefined,
      subject: String(b.assunto ?? ""), text: String(b.texto ?? ""),
      inReplyTo: b.emResposta ? String(b.emResposta) : undefined, references: b.emResposta ? String(b.emResposta) : undefined,
      attachments: anexos,
    };
    try {
      await comSmtp(c, (t) => t.sendMail(msg));
    } catch (e) {
      console.error("smtp", detalhe(e));
      return json({ erro: `Não enviado: ${erroAmigavel(e)}` }, 502);
    }
    // guarda uma cópia em "Enviados" (se der; o e-mail já foi enviado)
    try {
      const raw: Buffer = await new Promise((ok, falha) =>
        nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(msg, (err, info) => (err ? falha(err) : ok(info.message as Buffer))));
      const cl = imap(c); await cl.connect();
      const enviados = (await cl.list()).find((p) => p.specialUse === "\\Sent");
      if (enviados) await cl.append(enviados.path, raw, ["\\Seen"]);
      await cl.logout();
    } catch (e) { console.error("append enviados", String((e as Error)?.message ?? e)); }
    return json({ ok: true });
  }

  // ---------- demais ações (IMAP) ----------
  const cl = imap(c);
  try {
    await cl.connect();
  } catch (e) {
    console.error("imap connect", detalhe(e));
    return json({ erro: erroAmigavel(e) }, 502);
  }
  try {
    if (acao === "testar") {
      // o envio é testado pela ponte da Vercel (São Paulo)
      const smtp = "pela ponte";
      return json({ ok: true, imap: "ok", smtp });
    }

    if (acao === "pastas") {
      const lista = await cl.list({ statusQuery: { unseen: true } });
      return json({
        pastas: lista.filter((p) => !p.flags?.has("\\Noselect")).map((p) => ({
          caminho: p.path, nome: p.name, especial: p.specialUse ?? null, naoLidos: p.status?.unseen ?? 0,
        })),
      });
    }

    if (acao === "lista") {
      const lock = await cl.getMailboxLock(pasta, { readOnly: true });
      try {
        const busca = String(b.busca ?? "").trim();
        const pagina = Math.max(1, Number(b.pagina) || 1);
        let uids: number[];
        if (busca) uids = ((await cl.search({ or: [{ subject: busca }, { from: busca }, { to: busca }] }, { uid: true })) || []) as number[];
        else uids = ((await cl.search({ all: true }, { uid: true })) || []) as number[];
        uids.sort((a, z) => z - a);
        const total = uids.length;
        const pag = uids.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
        const msgs: unknown[] = [];
        if (pag.length) {
          for await (const m of cl.fetch(pag.join(","), { uid: true, envelope: true, flags: true, internalDate: true, size: true, bodyStructure: true }, { uid: true })) {
            const temAnexo = JSON.stringify(m.bodyStructure ?? {}).includes('"disposition":"attachment"');
            msgs.push({
              uid: m.uid, assunto: m.envelope?.subject ?? "", data: m.internalDate ?? m.envelope?.date ?? null,
              de: (m.envelope?.from ?? []).map((x) => ({ nome: x.name ?? "", email: x.address ?? "" })),
              para: (m.envelope?.to ?? []).map((x) => ({ nome: x.name ?? "", email: x.address ?? "" })),
              lido: m.flags?.has("\\Seen") ?? false, tamanho: m.size ?? 0, anexo: temAnexo,
            });
          }
        }
        msgs.sort((a, z) => Number((z as { uid: number }).uid) - Number((a as { uid: number }).uid));
        return json({ total, pagina, porPagina: POR_PAGINA, mensagens: msgs });
      } finally { lock.release(); }
    }

    if (acao === "ler" || acao === "anexo") {
      if (!/^\d+$/.test(uid)) return json({ erro: "Mensagem inválida." }, 400);
      const lock = await cl.getMailboxLock(pasta);
      try {
        const d = await cl.download(uid, undefined, { uid: true });
        if (!d?.content) return json({ erro: "Mensagem não encontrada." }, 404);
        const p = await simpleParser(d.content);
        const anexos = (p.attachments ?? []).filter((a) => a.contentDisposition === "attachment" || !a.related);
        if (acao === "anexo") {
          const a = anexos[Number(b.indice)];
          if (!a) return json({ erro: "Anexo não encontrado." }, 404);
          if (a.size > 15 * 1024 * 1024) return json({ erro: "Anexo grande demais para abrir aqui (acima de 15 MB)." }, 413);
          return json({ nome: a.filename ?? "anexo", tipo: a.contentType, base64: a.content.toString("base64") });
        }
        try { await cl.messageFlagsAdd(uid, ["\\Seen"], { uid: true }); } catch { /* pasta só leitura */ }
        return json({
          uid: Number(uid), assunto: p.subject ?? "", data: p.date ?? null, idMensagem: p.messageId ?? null,
          de: endereco(p.from), para: endereco(p.to), cc: endereco(p.cc), responderPara: endereco(p.replyTo),
          html: typeof p.html === "string" ? p.html : null, texto: p.text ?? "",
          anexos: anexos.map((a, i) => ({ indice: i, nome: a.filename ?? `anexo-${i + 1}`, tipo: a.contentType, tamanho: a.size })),
        });
      } finally { lock.release(); }
    }

    if (acao === "lido") {
      if (!/^\d+$/.test(uid)) return json({ erro: "Mensagem inválida." }, 400);
      const lock = await cl.getMailboxLock(pasta);
      try {
        if (b.lido) await cl.messageFlagsAdd(uid, ["\\Seen"], { uid: true });
        else await cl.messageFlagsRemove(uid, ["\\Seen"], { uid: true });
        return json({ ok: true });
      } finally { lock.release(); }
    }

    if (acao === "excluir") {
      if (!/^\d+$/.test(uid)) return json({ erro: "Mensagem inválida." }, 400);
      const lixeira = (await cl.list()).find((p) => p.specialUse === "\\Trash");
      const lock = await cl.getMailboxLock(pasta);
      try {
        if (lixeira && lixeira.path !== pasta) await cl.messageMove(uid, lixeira.path, { uid: true });
        else await cl.messageDelete(uid, { uid: true });
        return json({ ok: true });
      } finally { lock.release(); }
    }

    return json({ erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error("imap", acao, detalhe(e));
    return json({ erro: erroAmigavel(e) }, 502);
  } finally {
    try { await cl.logout(); } catch { /* já fechada */ }
  }
});
