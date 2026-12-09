// São Luiz Archive — ficha pública do equipamento (QR da etiqueta), sem login.
// Recebe o código aleatório do QR e devolve só o resumo: sem valores, NF, fornecedor nem conversas dos chamados.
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

  let codigo = "";
  try {
    const b = await req.json();
    codigo = String(b?.codigo ?? "").trim();
  } catch {
    return json({ erro: "Pedido inválido." }, 400);
  }
  if (!/^[0-9a-f]{12,32}$/i.test(codigo)) return json({ erro: "Código inválido." }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("ti_ficha_publica", { p_codigo: codigo.toLowerCase() });
  if (error) return json({ erro: "Não foi possível abrir a ficha." }, 500);
  if (!data) return json({ erro: "Equipamento não encontrado." }, 404);

  // fotos: links temporários (1 hora)
  const paths = (data.fotos ?? []) as string[];
  let fotos: string[] = [];
  if (paths.length) {
    const { data: links } = await admin.storage.from("ti-fotos").createSignedUrls(paths.slice(0, 30), 3600);
    fotos = (links ?? []).map((l) => l.signedUrl).filter(Boolean) as string[];
  }
  return json({ ...data, fotos });
});
