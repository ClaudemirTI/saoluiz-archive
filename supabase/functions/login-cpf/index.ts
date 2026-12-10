// São Luiz Archive — login por CPF + senha.
// O CPF é traduzido para o e-mail aqui no servidor (nunca no navegador),
// e a resposta de erro é sempre a mesma, para não revelar se um CPF existe.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const ERRO = { erro: "CPF ou senha incorretos, ou cadastro ainda não aprovado." };
const LIMITE = 5; // erros seguidos
const JANELA_MIN = 15; // minutos de bloqueio

async function hashCpf(cpf: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`saoluiz:${cpf}`));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405);

  let body: { cpf?: unknown; senha?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ erro: "Requisição inválida" }, 400);
  }

  const cpf = String(body?.cpf ?? "").replace(/\D/g, "");
  const senha = String(body?.senha ?? "");
  if (cpf.length !== 11 || senha.length === 0) return json(ERRO, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // limite de tentativas por CPF (vale também para CPF que não existe, para não revelar nada)
  const h = await hashCpf(cpf);
  const desde = new Date(Date.now() - JANELA_MIN * 60_000).toISOString();
  const { count } = await admin.from("login_tentativas").select("id", { count: "exact", head: true }).eq("cpf_hash", h).gte("em", desde);
  if ((count ?? 0) >= LIMITE) {
    return json({ erro: `Muitas tentativas erradas. Aguarde ${JANELA_MIN} minutos e tente de novo, ou peça ao master um link de senha.`, bloqueado: true }, 429);
  }
  const falhou = async () => {
    await admin.from("login_tentativas").insert({ cpf_hash: h });
    return json(ERRO, 401);
  };

  const { data: email, error } = await admin.rpc("email_por_cpf", { p_cpf: cpf });
  if (error || !email) return await falhou();

  const publico = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: erroLogin } = await publico.auth.signInWithPassword({
    email: email as string,
    password: senha,
  });
  if (erroLogin || !data.session) return await falhou();
  await admin.from("login_tentativas").delete().eq("cpf_hash", h);

  await admin.from("atividades").insert({
    usuario_id: data.user.id,
    aplicacao: "portal",
    acao: "login",
  });

  return json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_at: data.session.expires_at,
  });
});
