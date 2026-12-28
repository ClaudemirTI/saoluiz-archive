import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../supabase'
import { useAuth } from '../auth'

// 🗺️ Mapa das lojas: pinos por cidade (afastado) e no local exato de cada loja (perto).
// Cores dos pinos e do painel seguem o tema; o mapa de fundo fica neutro (claro ou escuro conforme o tema).
// O local de cada loja é marcado uma vez: o master localiza pelo endereço e pode ajustar clicando no mapa.

interface Loja {
  id: number; codigo: string; nome: string; cidade: string | null; endereco: string | null; telefone: string | null
  latitude: number | null; longitude: number | null; local_aproximado: boolean; logo: string
}
interface Numeros { chamados?: number; alerta?: boolean; equipamentos?: number; colaboradores?: number }
const ABERTOS = ['aberto', 'em_andamento', 'aguardando']
const ZOOM_LOJAS = 13
const temLocal = (l: Loja) => l.latitude != null && l.longitude != null
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))
const LOGO: Record<string, { src: string; larga: boolean; nome: string }> = {
  bomdia: { src: '/marcas/bomdia.png', larga: false, nome: 'Bom Dia Supermercados' },
  atacadista: { src: '/marcas/atacadista.png', larga: true, nome: 'São Luiz Atacadista' },
  utilidades: { src: '/marcas/utilidades.png', larga: true, nome: 'São Luiz Utilidades' },
}
// pino da loja: mini logo da bandeira + selinho com o código; CD/sem logo fica o pino redondo com o código
function pinLoja(l: { codigo: string; logo: string }, sel: boolean, alerta: boolean) {
  const lg = LOGO[l.logo]
  if (!lg) return `<div class="ml-pin ml-loja${alerta ? ' alerta' : ''}${sel ? ' sel' : ''}"><b>${l.logo === 'cd' ? '📦' : ''}${l.codigo}</b></div>`
  return `<div class="ml-marca${lg.larga ? ' larga' : ''}${alerta ? ' alerta' : ''}${sel ? ' sel' : ''}"><img src="${lg.src}" alt="" /><b class="ml-cod">${l.codigo}</b></div>`
}
// cidade com várias lojas: mostra a logo da bandeira principal (Bom Dia primeiro, depois a mais comum)
function logoDaCidade(ls: { logo: string }[]) {
  if (ls.some((l) => l.logo === 'bomdia')) return 'bomdia'
  const c: Record<string, number> = {}
  for (const l of ls) if (LOGO[l.logo]) c[l.logo] = (c[l.logo] ?? 0) + 1
  return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'nenhuma'
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

async function geocodificar(l: Loja): Promise<{ lat: number; lng: number; aprox: boolean } | null> {
  const base = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&accept-language=pt-BR'
  const tentar = async (q: string) => {
    const r = await fetch(`${base}&${q}`)
    if (!r.ok) return null
    const d = (await r.json()) as { lat: string; lon: string }[]
    return d[0] ? { lat: Number(d[0].lat), lng: Number(d[0].lon) } : null
  }
  const cidade = encodeURIComponent(l.cidade ?? '')
  if (l.endereco) {
    const rua = encodeURIComponent(l.endereco.replace(/\bAV\b\.?/i, 'Avenida').replace(/\bR\b\.?/i, 'Rua'))
    const p = await tentar(`street=${rua}&city=${cidade}&state=Paran%C3%A1&country=Brasil`)
    if (p) return { ...p, aprox: false }
    await esperar(1100)
  }
  const c = await tentar(`city=${cidade}&state=Paran%C3%A1&country=Brasil`)
  return c ? { ...c, aprox: true } : null
}

export default function MapaLojas() {
  const { usuario, nivel, simulando } = useAuth()
  const master = usuario?.papel === 'master' && !simulando
  const caixa = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const camada = useRef<L.LayerGroup | null>(null)
  const novoPino = useRef<L.Marker | null>(null)
  const [lojas, setLojas] = useState<Loja[]>([])
  const [nums, setNums] = useState<Record<number, Numeros>>({})
  const [zoom, setZoom] = useState(10)
  const [cidade, setCidade] = useState<string | null>(null)
  const [lojaSel, setLojaSel] = useState<number | null>(null)
  const [ajustando, setAjustando] = useState<number | null>(null)
  const [posNova, setPosNova] = useState<L.LatLng | null>(null)
  const [aviso, setAviso] = useState('')
  const [escuro, setEscuro] = useState(false)

  const carregar = async () => {
    const { data } = await supabase.from('filiais').select('id, codigo, nome, cidade, endereco, telefone, latitude, longitude, local_aproximado, logo').eq('ativa', true).order('codigo')
    setLojas((data as Loja[]) ?? [])
  }
  useEffect(() => { carregar() }, [])

  // números rápidos por loja, só do que a pessoa tem acesso
  useEffect(() => {
    if (!lojas.length) return
    const n: Record<number, Numeros> = Object.fromEntries(lojas.map((l) => [l.id, {}]))
    const tarefas: PromiseLike<unknown>[] = []
    if (nivel('chamados') === 'gerenciar' || nivel('ti') === 'gerenciar') {
      tarefas.push(supabase.from('chamados').select('filial_id, prioridade, atualizado_em').in('status', ABERTOS).then(({ data, error }) => {
        if (error) return
        for (const l of lojas) n[l.id].chamados = 0
        for (const c of (data as { filial_id: number | null; prioridade: string; atualizado_em: string }[]) ?? []) {
          if (c.filial_id == null || !n[c.filial_id]) continue
          n[c.filial_id].chamados = (n[c.filial_id].chamados ?? 0) + 1
          if (['alta', 'urgente'].includes(c.prioridade) || Date.now() - new Date(c.atualizado_em).getTime() > 48 * 3600000) n[c.filial_id].alerta = true
        }
      }))
    }
    if (nivel('patrimonio') !== 'sem_acesso') {
      tarefas.push(supabase.from('ti_equipamentos').select('filial_id').in('situacao', ['em_uso', 'manutencao', 'reserva']).then(({ data, error }) => {
        if (error) return
        for (const l of lojas) n[l.id].equipamentos = 0
        for (const e of (data as { filial_id: number | null }[]) ?? []) if (e.filial_id != null && n[e.filial_id]) n[e.filial_id].equipamentos! += 1
      }))
    }
    if (nivel('rh') !== 'sem_acesso') {
      for (const l of lojas) tarefas.push(supabase.from('rh_colaboradores').select('id', { count: 'exact', head: true }).eq('filial_id', l.id).eq('ativo', true)
        .then(({ count, error }) => { if (!error && count != null) n[l.id].colaboradores = count }))
    }
    Promise.all(tarefas).then(() => setNums({ ...n }))
  }, [lojas]) // eslint-disable-line react-hooks/exhaustive-deps

  // master: lojas sem local são localizadas pelo endereço (OpenStreetMap), uma por segundo
  useEffect(() => {
    if (!master) return
    const faltam = lojas.filter((l) => !temLocal(l))
    if (!faltam.length) return
    let parar = false
    ;(async () => {
      for (const [i, l] of faltam.entries()) {
        if (parar) return
        setAviso(`Localizando lojas pelo endereço… ${i + 1} de ${faltam.length}`)
        try {
          const p = await geocodificar(l)
          if (p) await supabase.from('filiais').update({ latitude: p.lat, longitude: p.lng, local_aproximado: p.aprox }).eq('id', l.id)
        } catch { /* sem internet ou serviço fora: tenta na próxima visita */ }
        await esperar(1100)
      }
      if (!parar) { setAviso('Locais marcados. Confira cada loja e use "📍 Ajustar local" se o pino não estiver na porta.'); carregar() }
    })()
    return () => { parar = true }
  }, [master, lojas.filter((l) => !temLocal(l)).length]) // eslint-disable-line react-hooks/exhaustive-deps

  // tema claro/escuro: o mapa de fundo acompanha
  useEffect(() => {
    const ver = () => setEscuro(getComputedStyle(document.documentElement).colorScheme.includes('dark'))
    ver()
    const obs = new MutationObserver(ver)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] })
    return () => obs.disconnect()
  }, [])

  // cria o mapa uma vez
  useEffect(() => {
    if (!caixa.current || mapa.current) return
    const m = L.map(caixa.current, { center: [-23.85, -52.25], zoom: 10, scrollWheelZoom: false, attributionControl: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m)
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>')
    camada.current = L.layerGroup().addTo(m)
    m.on('zoomend', () => setZoom(m.getZoom()))
    // a roda do mouse só dá zoom depois de clicar no mapa (para não atrapalhar a rolagem da página)
    m.on('click', () => m.scrollWheelZoom.enable())
    m.on('mouseout', () => m.scrollWheelZoom.disable())
    mapa.current = m
    return () => { m.remove(); mapa.current = null }
  }, [])

  const comLocal = useMemo(() => lojas.filter(temLocal), [lojas])
  const cidades = useMemo(() => {
    const g: Record<string, Loja[]> = {}
    for (const l of lojas) (g[l.cidade ?? 'Sem cidade'] ??= []).push(l)
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  }, [lojas])

  // enquadra todas as lojas na primeira carga
  const enquadrou = useRef(false)
  useEffect(() => {
    if (enquadrou.current || !mapa.current || !comLocal.length) return
    enquadrou.current = true
    mapa.current.fitBounds(L.latLngBounds(comLocal.map((l) => [l.latitude!, l.longitude!])), { padding: [40, 40], maxZoom: 12 })
  }, [comLocal])

  const irPara = (ls: Loja[]) => {
    const pts = ls.filter(temLocal)
    if (!mapa.current || !pts.length) return
    if (pts.length === 1) mapa.current.flyTo([pts[0].latitude!, pts[0].longitude!], 17, { duration: 0.8 })
    else mapa.current.flyToBounds(L.latLngBounds(pts.map((l) => [l.latitude!, l.longitude!])), { padding: [50, 50], maxZoom: 17, duration: 0.8 })
  }
  const abrirCidade = (c: string) => { setCidade(c); setLojaSel(null); irPara(lojas.filter((l) => (l.cidade ?? 'Sem cidade') === c)) }
  const abrirLoja = (l: Loja) => { setCidade(l.cidade ?? 'Sem cidade'); setLojaSel(l.id); irPara([l]) }

  // desenha os pinos: por cidade quando afastado, por loja quando perto
  useEffect(() => {
    const g = camada.current
    if (!g) return
    g.clearLayers()
    if (zoom < ZOOM_LOJAS) {
      for (const [c, ls] of cidades) {
        const pts = ls.filter(temLocal)
        if (!pts.length) continue
        const lat = pts.reduce((t, l) => t + l.latitude!, 0) / pts.length, lng = pts.reduce((t, l) => t + l.longitude!, 0) / pts.length
        const alerta = ls.some((l) => nums[l.id]?.alerta)
        const icone = L.divIcon({ className: 'ml-icone', iconSize: [0, 0],
          html: ls.length === 1
            ? `${pinLoja(ls[0], cidade === c, alerta)}<span class="ml-rotulo">${esc(c)}</span>`
            : `${pinLoja({ codigo: `${ls.length} lojas`, logo: logoDaCidade(ls) }, cidade === c, alerta)}<span class="ml-rotulo">${esc(c)}</span>` })
        L.marker([lat, lng], { icon: icone, title: `${c}: ${ls.length} loja(s)`, keyboard: true }).on('click', () => abrirCidade(c)).addTo(g)
      }
    } else {
      for (const l of comLocal) {
        const icone = L.divIcon({ className: 'ml-icone', iconSize: [0, 0],
          html: `${pinLoja({ codigo: esc(l.codigo), logo: l.logo }, lojaSel === l.id, !!nums[l.id]?.alerta)}<span class="ml-rotulo">${esc(l.nome)}</span>` })
        L.marker([l.latitude!, l.longitude!], { icon: icone, title: `${l.codigo} · ${l.nome}`, keyboard: true }).on('click', () => abrirLoja(l)).addTo(g)
      }
    }
  }, [zoom, cidades, comLocal, nums, cidade, lojaSel])

  // ajustar local (master): clique no mapa ou arraste o pino
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    novoPino.current?.remove(); novoPino.current = null
    if (ajustando == null) return
    const l = lojas.find((x) => x.id === ajustando)
    const ini = posNova ?? (l && temLocal(l) ? L.latLng(l.latitude!, l.longitude!) : m.getCenter())
    const p = L.marker(ini, { draggable: true, icon: L.divIcon({ className: 'ml-icone', iconSize: [0, 0], html: '<div class="ml-pin ml-novo"><b>📍</b></div><span class="ml-rotulo">Novo local</span>' }) }).addTo(m)
    p.on('dragend', () => setPosNova(p.getLatLng()))
    novoPino.current = p
    const clique = (e: L.LeafletMouseEvent) => setPosNova(e.latlng)
    m.on('click', clique)
    m.getContainer().style.cursor = 'crosshair'
    return () => { m.off('click', clique); m.getContainer().style.cursor = ''; p.remove() }
  }, [ajustando, posNova]) // eslint-disable-line react-hooks/exhaustive-deps

  const salvarLocal = async () => {
    if (ajustando == null || !posNova) return
    const { error } = await supabase.from('filiais').update({ latitude: posNova.lat, longitude: posNova.lng, local_aproximado: false }).eq('id', ajustando)
    if (error) { setAviso('Não foi possível salvar o local.'); return }
    setAviso('Local da loja salvo.'); setAjustando(null); setPosNova(null); carregar()
  }

  const daCidade = cidade ? lojas.filter((l) => (l.cidade ?? 'Sem cidade') === cidade) : []
  const n = (id: number) => nums[id] ?? {}

  return (
    <div className="mapa-lojas">
      <div className={`ml-mapa${escuro ? ' escuro' : ''}`}>
        <div ref={caixa} className="ml-caixa" aria-label="Mapa das lojas" />
        {comLocal.length === 0 && <div className="ml-vazio">{master ? 'Localizando as lojas…' : 'As lojas ainda não foram marcadas no mapa.'}</div>}
      </div>
      <aside className="cartao ml-painel" aria-live="polite">
        {aviso && <div className="aviso" style={{ fontSize: 13 }}>{aviso}</div>}
        {!cidade ? (
          <>
            <h3 style={{ margin: 0 }}>Cidades com lojas</h3>
            <p className="kpi-nota" style={{ margin: 0 }}>Clique numa cidade (aqui ou no mapa) para ver onde fica cada loja.</p>
            <ul className="ml-lista">
              {cidades.map(([c, ls]) => (
                <li key={c}><button type="button" onClick={() => abrirCidade(c)}>
                  <span className={`ml-bolinha${ls.some((l) => n(l.id).alerta) ? ' alerta' : ''}`}>{ls.length}</span>
                  <span style={{ flex: 1, textAlign: 'left' }}>{c}</span>
                  {[...new Set(ls.map((l) => l.logo))].filter((g) => LOGO[g]).map((g) => <img key={g} className={`ml-mini${LOGO[g].larga ? ' larga' : ''}`} src={LOGO[g].src} alt={LOGO[g].nome} />)}
                  <span className="kpi-nota">{ls.map((l) => l.codigo).join(', ')}</span>
                </button></li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <button type="button" className="link-linha" style={{ justifySelf: 'start' }} onClick={() => { setCidade(null); setLojaSel(null); setAjustando(null); if (mapa.current && comLocal.length) mapa.current.flyToBounds(L.latLngBounds(comLocal.map((l) => [l.latitude!, l.longitude!])), { padding: [40, 40], maxZoom: 12, duration: 0.8 }) }}>← Todas as cidades</button>
            <h3 style={{ margin: 0 }}>📍 {cidade}</h3>
            {daCidade.map((l) => {
              const x = n(l.id)
              return (
                <div key={l.id} className={`ml-loja-cartao${lojaSel === l.id ? ' sel' : ''}`}>
                  <button type="button" className="ml-loja-titulo" onClick={() => abrirLoja(l)}>
                    {LOGO[l.logo] && <img className={`ml-mini${LOGO[l.logo].larga ? ' larga' : ''}`} src={LOGO[l.logo].src} alt={LOGO[l.logo].nome} />}
                    <span><strong>{l.codigo}</strong> · {l.nome}</span>
                  </button>
                  {l.endereco && <span className="kpi-nota">{l.endereco}{l.telefone ? ` · ${l.telefone}` : ''}</span>}
                  {!temLocal(l) && <span className="kpi-nota">Ainda sem local no mapa.</span>}
                  {temLocal(l) && l.local_aproximado && <span className="kpi-nota" style={{ color: 'var(--alerta)' }}>Local aproximado (centro da cidade){master ? ' · ajuste no mapa' : ''}</span>}
                  {(x.chamados != null || x.equipamentos != null || x.colaboradores != null) && (
                    <div className="ml-kpis">
                      {x.chamados != null && <div><span>Chamados abertos</span><b style={{ color: x.alerta ? 'var(--alerta)' : undefined }}>{x.chamados}</b></div>}
                      {x.equipamentos != null && <div><span>Equipamentos</span><b>{x.equipamentos}</b></div>}
                      {x.colaboradores != null && <div><span>Colaboradores</span><b>{x.colaboradores}</b></div>}
                    </div>
                  )}
                  <div className="ml-botoes">
                    {temLocal(l) && <a className="botao-sec" href={`https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}`} target="_blank" rel="noreferrer">🧭 Como chegar</a>}
                    {nivel('chamados') !== 'sem_acesso' && <Link className="botao-sec" to="/area/chamados">Chamados</Link>}
                    {nivel('patrimonio') !== 'sem_acesso' && <Link className="botao-sec" to="/area/patrimonio">Patrimônio</Link>}
                    {master && ajustando !== l.id && <button type="button" className="botao-sec" onClick={() => { setAjustando(l.id); setPosNova(null); abrirLoja(l) }}>📍 Ajustar local</button>}
                  </div>
                  {master && ajustando === l.id && (
                    <div className="aviso" style={{ display: 'grid', gap: 8 }}>
                      <span>Clique no mapa na porta da loja (ou arraste o pino 📍).</span>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" className="botao" onClick={salvarLocal} disabled={!posNova}>Salvar local</button>
                        <button type="button" className="botao-sec" onClick={() => { setAjustando(null); setPosNova(null) }}>Cancelar</button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </>
        )}
      </aside>
    </div>
  )
}
