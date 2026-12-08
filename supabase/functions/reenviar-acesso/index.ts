// São Luiz Archive — o master reenvia o link para a pessoa criar (ou trocar) a própria senha.
// O master nunca vê nem escolhe a senha.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quem, error: erroQuem } = await admin.auth.getUser(token);
  if (erroQuem || !quem?.user) return json({ erro: "Não autenticado." }, 401);
  const { data: perfil } = await admin.from("usuarios").select("papel, status").eq("id", quem.user.id).maybeSingle();
  if (!perfil || perfil.status !== "ativo" || perfil.papel !== "master") {
    return json({ erro: "Apenas o master pode reenviar o acesso." }, 403);
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ erro: "Requisição inválida." }, 400);
  }
  const id = String(b.usuario_id ?? "");
  const redirectTo = typeof b.redirect_to === "string" ? b.redirect_to : undefined;
  const { data: alvo } = await admin.from("usuarios").select("email, nome_completo").eq("id", id).maybeSingle();
  if (!alvo?.email) return json({ erro: "Usuário não encontrado." }, 404);

  const { error } = await admin.auth.resetPasswordForEmail(alvo.email, { redirectTo });
  if (error) {
    const limite = /rate|limit|seconds/i.test(error.message);
    return json({ erro: limite ? "Muitos e-mails enviados agora. Espere alguns minutos e tente de novo." : "Não foi possível enviar o e-mail." }, 400);
  }
  await admin.from("atividades").insert({
    usuario_id: quem.user.id, aplicacao: "portal", acao: "reenviou_acesso", detalhes: { usuario_id: id },
  });
  return json({ ok: true, email: alvo.email });
});
