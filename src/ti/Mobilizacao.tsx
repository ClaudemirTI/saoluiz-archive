import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { rotuloProduto } from './EstoqueProdutos'

// Reserva mobilizada: equipamento de reserva enviado para cobrir outro, ligado a um chamado
interface Res {
  id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null
  filial_id: number; mobilizado_chamado_id: number | null; mobilizado_em: string | null; origem_filial_id: number | null
}
const CAMPOS = 'id, plaqueta, tipo, marca, modelo, filial_id, mobilizado_chamado_id, mobilizado_em, origem_filial_id'
export const nomeRes = (r: Pick<Res, 'plaqueta' | 'tipo' | 'marca' | 'modelo'>) =>
  `${r.plaqueta} · ${[r.marca, r.modelo].filter(Boolean).join(' ') || r.tipo}`
export const diasDesde = (iso: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)) : 0)

async function devolver(id: number, simulando: boolean) {
  if (simulando) { window.alert('Modo "Ver como": nada é gravado.'); return false }
  if (!window.confirm('Devolver esta reserva? Ela volta para onde estava, como Reserva.')) return false
  const { error } = await supabase.rpc('ti_devolver_reserva', { p_equipamento: id })
  if (error) { window.alert('Não foi possível devolver.'); return false }
  return true
}

// Dentro do chamado: reservas que estão cobrindo este chamado + mobilizar outra
export function ReservaNoChamado({ chamado, tipoEquip, encerrado, onMudou }: { chamado: number; tipoEquip?: string; encerrado: boolean; onMudou: () => void }) {
  const { nivel, simulando } = useAuth()
  const ti = nivel('patrimonio') === 'gerenciar'
  const [aqui, setAqui] = useState<Res[]>([])
  const [reservas, setReservas] = useState<Res[]>([])
  const [escolha, setEscolha] = useState('')
  const [abrir, setAbrir] = useState(false)
  const [erro, setErro] = useState('')

  async function carregar() {
    const [a, r] = await Promise.all([
      supabase.from('ti_equipamentos').select(CAMPOS).eq('mobilizado_chamado_id', chamado),
      ti ? supabase.from('ti_equipamentos').select(CAMPOS).eq('situacao', 'reserva').order('plaqueta') : Promise.resolve({ data: [] }),
    ])
    setAqui((a.data as Res[]) ?? [])
    // mesmo tipo do equipamento do chamado primeiro
    const lista = ((r.data as Res[]) ?? []).sort((x, y) => Number(y.tipo === tipoEquip) - Number(x.tipo === tipoEquip))
    setReservas(lista)
  }
  useEffect(() => { carregar() }, [chamado])

  async function mobilizar() {
    if (!escolha) return
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    setErro('')
    const { error } = await supabase.rpc('ti_mobilizar', { p_equipamento: Number(escolha), p_chamado: chamado })
    if (error) { setErro('Não foi possível mobilizar. Confira se ela ainda está como Reserva.'); return }
    setAbrir(false); setEscolha(''); carregar(); onMudou()
  }

  if (aqui.length === 0 && (!ti || encerrado)) return null
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {aqui.map((r) => (
        <div key={r.id} className={`linha-tom ${encerrado ? 'tom-recusa' : 'tom-espera'}`} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 22 }}>🔁</span>
          <span style={{ flex: 1, minWidth: 180 }}>
            <strong>Reserva cobrindo:</strong> <Link to={`/area/patrimonio?eq=${encodeURIComponent(r.plaqueta)}`}>{nomeRes(r)}</Link>
            <br /><span className="kpi-nota">{encerrado ? '⚠️ Chamado encerrado e a reserva ainda não voltou. ' : ''}há {diasDesde(r.mobilizado_em)} dia(s)</span>
          </span>
          {ti && <button type="button" className="botao-sec" onClick={async () => { if (await devolver(r.id, simulando)) { carregar(); onMudou() } }}>↩️ Devolver ao TI</button>}
        </div>
      ))}
      {ti && !encerrado && (abrir ? (
        <div className="form-linha" style={{ alignItems: 'flex-end' }}>
          <div className="campo" style={{ flex: 1, minWidth: 220 }}>
            <label htmlFor={`res-${chamado}`}>Reserva para cobrir este chamado</label>
            <select id={`res-${chamado}`} value={escolha} onChange={(e) => setEscolha(e.target.value)}>
              <option value="">{reservas.length ? 'Escolha a reserva…' : 'Nenhum equipamento como Reserva'}</option>
              {reservas.map((r) => <option key={r.id} value={r.id}>{r.tipo === tipoEquip ? '★ ' : ''}{nomeRes(r)}</option>)}
            </select>
          </div>
          <button type="button" className="botao" disabled={!escolha} onClick={mobilizar}>Mobilizar</button>
          <button type="button" className="botao-sec" onClick={() => setAbrir(false)}>Cancelar</button>
        </div>
      ) : (
        <button type="button" className="botao-sec" style={{ justifySelf: 'start' }} onClick={() => setAbrir(true)}>🔁 Mobilizar reserva</button>
      ))}
      {erro && <span className="kpi-nota" style={{ color: 'var(--alerta)' }}>{erro}</span>}
    </div>
  )
}

// Na ficha do equipamento mobilizado
export function CoberturaFicha({ id, chamado, desde, origem, onMudou }: { id: number; chamado: number | null; desde: string | null; origem: string; onMudou: () => void }) {
  const { nivel, simulando } = useAuth()
  return (
    <div className="linha-tom tom-espera" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 22 }}>🔁</span>
      <span style={{ flex: 1, minWidth: 180 }}>
        <strong>Mobilizado</strong>{chamado ? <> para o <Link to={`/area/chamados?chamado=${chamado}`}>chamado #{chamado}</Link></> : ''} há {diasDesde(desde)} dia(s)
        <br /><span className="kpi-nota">Volta para: {origem}</span>
      </span>
      {nivel('patrimonio') === 'gerenciar' && <button type="button" className="botao-sec" onClick={async () => { if (await devolver(id, simulando)) onMudou() }}>↩️ Devolver ao TI</button>}
    </div>
  )
}

// Painel da TI: o que está emprestado agora
export function MobilizadosAgora({ filiais }: { filiais: { id: number; codigo: string; nome: string }[] }) {
  const [lista, setLista] = useState<Res[]>([])
  useEffect(() => {
    supabase.from('ti_equipamentos').select(CAMPOS).eq('situacao', 'mobilizado').order('mobilizado_em').then(({ data }) => setLista((data as Res[]) ?? []))
  }, [])
  if (lista.length === 0) return null
  const fil = (id: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : '—' }
  return (
    <div className="cartao">
      <div><h3>🔁 Reservas mobilizadas agora ({lista.length})</h3><p>Equipamentos do TI emprestados para cobrir chamados</p></div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {lista.map((r) => (
          <li key={r.id} className={`linha-tom ${diasDesde(r.mobilizado_em) > 15 ? 'tom-recusa' : 'tom-espera'}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <Link to={`/area/patrimonio?eq=${encodeURIComponent(r.plaqueta)}`} style={{ color: 'var(--texto)' }}><strong>{nomeRes(r)}</strong><br /><span className="kpi-nota">em {fil(r.filial_id)}{r.mobilizado_chamado_id ? ` · chamado #${r.mobilizado_chamado_id}` : ''}</span></Link>
            <span className="kpi-nota">há {diasDesde(r.mobilizado_em)} dia(s)</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Painel da TI: resumo do Estoque TI (reservas disponíveis por tipo)
export function EstoqueTIResumo() {
  const [r, setR] = useState<{ tipo: string; situacao: string }[]>([])
  const [baixos, setBaixos] = useState<string[]>([])
  useEffect(() => {
    supabase.from('ti_equipamentos').select('tipo, situacao').in('situacao', ['reserva', 'mobilizado', 'manutencao']).then(({ data }) => setR((data as { tipo: string; situacao: string }[]) ?? []))
    supabase.from('ti_produtos').select('nome, marca, modelo, quantidade, estoque_minimo').eq('ativo', true).gt('estoque_minimo', 0).then(({ data }) =>
      setBaixos(((data as { nome: string; marca: string | null; modelo: string | null; quantidade: number; estoque_minimo: number }[]) ?? []).filter((p) => Number(p.quantidade) <= Number(p.estoque_minimo)).map(rotuloProduto)))
  }, [])
  const res = r.filter((x) => x.situacao === 'reserva')
  const porTipo = Object.entries(res.reduce<Record<string, number>>((a, x) => { a[x.tipo] = (a[x.tipo] ?? 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1])
  const NOMES: Record<string, string> = { computador: 'Computador', notebook: 'Notebook', monitor: 'Monitor', impressora: 'Impressora', impressora_etiqueta: 'Impr. etiqueta', pdv: 'PDV', balanca: 'Balança', coletor: 'Coletor', celular: 'Celular', tablet: 'Tablet', camera: 'Câmera', dvr: 'DVR', roteador: 'Roteador', switch: 'Switch', nobreak: 'Nobreak', servidor: 'Servidor', leitor: 'Leitor', relogio_ponto: 'Relógio ponto', outro: 'Outro' }
  return (
    <Link to="/area/patrimonio?aba=estoque" className="cartao cartao-link" style={{ color: 'inherit' }}>
      <div><h3>📦 Estoque TI</h3><p>{res.length} reserva(s) disponível(is) · {r.filter((x) => x.situacao === 'mobilizado').length} mobilizada(s) · {r.filter((x) => x.situacao === 'manutencao').length} em conserto</p></div>
      {porTipo.length > 0 ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{porTipo.map(([t, n]) => <span key={t} className="etiqueta ativo">{NOMES[t] ?? t}: {n}</span>)}</div>
      ) : <span className="kpi-nota">Nenhuma reserva cadastrada. Marque equipamentos como "Reserva" no Patrimônio.</span>}
      {baixos.length > 0 && <span className="linha-tom tom-recusa">⚠️ Produtos no mínimo: {baixos.join(', ')}</span>}
      <span className="estado">Abrir Estoque TI →</span>
    </Link>
  )
}
