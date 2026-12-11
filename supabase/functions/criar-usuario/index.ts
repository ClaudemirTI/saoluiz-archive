// São Luiz Archive — o master adiciona um usuário.
// A pessoa recebe um convite por e-mail e define a própria senha (o master nunca vê nem escolhe a senha).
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

const PAPEIS = ["master", "diretor", "gestor", "financeiro", "contabilidade", "controladoria", "gerente_loja", "rh", "dp", "ti", "comprador", "lider_hort", "lancador_nf", "conferente", "chamados"];

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Quem está pedindo? Precisa ser master ativo.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quem, error: erroQuem } = await admin.auth.getUser(token);
  if (erroQuem || !quem?.user) return json({ erro: "Não autenticado." }, 401);
  const { data: perfil } = await admin
    .from("usuarios")
    .select("papel, status")
    .eq("id", quem.user.id)
    .maybeSingle();
  if (!perfil || perfil.status !== "ativo" || perfil.papel !== "master") {
    return json({ erro: "Apenas o master pode adicionar usuários." }, 403);
  }

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json({ erro: "Requisição inválida." }, 400);
  }

  const nome = String(b.nome_completo ?? "").trim().replace(/\s+/g, " ");
  const cpf = String(b.cpf ?? "").replace(/\D/g, "");
  const nascimento = String(b.data_nascimento ?? "");
  const email = String(b.email ?? "").trim().toLowerCase();
  const papel = String(b.papel ?? "");
  const filiais = Array.isArray(b.filiais) ? (b.filiais as unknown[]).map(Number).filter(Number.isInteger) : [];
  const redirectTo = typeof b.redirect_to === "string" ? b.redirect_to : undefined;
  const permissoes = b.permissoes && typeof b.permissoes === "object" ? b.permissoes : null;

  if (nome.split(" ").length < 2) return json({ erro: "Informe o nome completo." }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) return json({ erro: "Informe a data de nascimento." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ erro: "E-mail inválido." }, 400);
  if (!PAPEIS.includes(papel)) return json({ erro: "Perfil inválido." }, 400);

  const { data: cpfOk } = await admin.rpc("cpf_valido", { p_cpf: cpf });
  if (!cpfOk) return json({ erro: "CPF inválido." }, 400);

  const [porCpf, porEmail] = await Promise.all([
    admin.from("usuarios").select("id").eq("cpf", cpf).limit(1),
    admin.from("usuarios").select("id").eq("email", email).limit(1),
  ]);
  if ((porCpf.data?.length ?? 0) > 0 || (porEmail.data?.length ?? 0) > 0) {
    return json({ erro: "Já existe um usuário com esse CPF ou e-mail." }, 409);
  }

  const meta = { nome_completo: nome, cpf, data_nascimento: nascimento };
  let novoId = "";
  let link: string | null = null;
  const { data: convite, error: erroConvite } = await admin.auth.admin.inviteUserByEmail(email, { data: meta, redirectTo });
  if (!erroConvite && convite?.user) {
    novoId = convite.user.id;
  } else {
    // e-mail bloqueado (limite de envios): cria o usuário e devolve o link para o master mandar (ex.: WhatsApp)
    const { data: gerado, error: erroLink } = await admin.auth.admin.generateLink({ type: "invite", email, options: { data: meta, redirectTo } });
    if (erroLink || !gerado?.user) {
      return json({ erro: "Não foi possível criar o convite. Tente de novo em alguns minutos." }, 400);
    }
    novoId = gerado.user.id;
    link = gerado.properties?.action_link ?? null;
  }

  await admin
    .from("usuarios")
    .update({ status: "ativo", papel, aprovado_por: quem.user.id, aprovado_em: new Date().toISOString() })
    .eq("id", novoId);
  // Acessos: os escolhidos na tela ou, se não vierem, o modelo do perfil
  let acessos = permissoes;
  if (!acessos) {
    const { data: padrao } = await admin.rpc("permissoes_padrao", { p_papel: papel });
    acessos = padrao ?? {};
  }
  await admin.rpc("gravar_permissoes", { p_usuario: novoId, p_permissoes: acessos });
  if (filiais.length > 0) {
    await admin.from("usuario_filiais").insert(filiais.map((f) => ({ usuario_id: novoId, filial_id: f })));
  }
  await admin.from("atividades").insert({
    usuario_id: quem.user.id,
    aplicacao: "portal",
    acao: "adicionou_usuario",
    detalhes: { usuario_id: novoId, papel, filiais, permissoes: acessos },
  });

  return json({ ok: true, link });
});
