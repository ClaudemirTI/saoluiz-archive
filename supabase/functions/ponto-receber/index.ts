// Coleta automática do ponto: o script do PC da TI (Agendador do Windows, a cada 10 min) lê os arquivos AFD/AUX
// da pasta dos relógios e manda aqui só as linhas novas. Protegido pela chave PONTO_CHAVE (cabeçalho x-ponto-chave),
// que o TI cadastra nos segredos do Supabase e no arquivo chave.txt ao lado do script.
// acao "status": devolve o último NSR gravado de cada relógio. acao "enviar": { cabecalho, linhas[] } → grava.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { lerAFD } from './afd.ts'

const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ erro: 'use POST' }, 405)
  const chave = Deno.env.get('PONTO_CHAVE') ?? ''
  const veio = req.headers.get('x-ponto-chave') ?? ''
  if (chave.length < 16 || veio.length !== chave.length) return json({ erro: 'chave inválida' }, 401)
  let dif = 0
  for (let i = 0; i < chave.length; i++) dif |= chave.charCodeAt(i) ^ veio.charCodeAt(i)
  if (dif) return json({ erro: 'chave inválida' }, 401)

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  let corpo: { acao?: string; cabecalho?: string; linhas?: string[] }
  try { corpo = await req.json() } catch { return json({ erro: 'corpo inválido' }, 400) }

  if (corpo.acao === 'status') {
    const { data, error } = await sb.from('ponto_relogios').select('numero_serie, ultimo_nsr')
    if (error) return json({ erro: 'falha ao ler' }, 500)
    return json({ relogios: Object.fromEntries((data ?? []).map((r) => [r.numero_serie, r.ultimo_nsr])) })
  }
  if (corpo.acao === 'enviar') {
    const linhas = Array.isArray(corpo.linhas) ? corpo.linhas.filter((l) => typeof l === 'string') : []
    if (typeof corpo.cabecalho !== 'string' || linhas.length > 5000) return json({ erro: 'envie o cabeçalho e até 5000 linhas' }, 400)
    let lido
    try { lido = lerAFD([corpo.cabecalho, ...linhas].join('\n')) } catch (e) { return json({ erro: (e as Error).message }, 400) }
    const { data, error } = await sb.rpc('ponto_gravar', { p_relogio: { ...lido.cabecalho, ultimo_nsr: lido.ultimoNsr }, p_pessoas: lido.pessoas, p_batidas: lido.batidas })
    if (error) return json({ erro: 'falha ao gravar' }, 500)
    return json({ ok: true, numero_serie: lido.cabecalho.numero_serie, lidas: lido.batidas.length, ...(data as object) })
  }
  return json({ erro: 'ação desconhecida' }, 400)
})
