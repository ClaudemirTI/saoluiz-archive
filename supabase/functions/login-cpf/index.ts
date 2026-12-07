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

  const { data: email, error } = await admin.rpc("email_por_cpf", { p_cpf: cpf });
  if (error || !email) return json(ERRO, 401);

  const publico = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error: erroLogin } = await publico.auth.signInWithPassword({
    email: email as string,
    password: senha,
  });
  if (erroLogin || !data.session) return json(ERRO, 401);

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
