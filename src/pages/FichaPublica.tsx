import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import Marca from '../components/Marca'
import { TIPOS } from './Patrimonio'
import { FotoAmpliada } from '../ti/Fotos'
import { ResumoPecas } from '../ti/Componentes'

// Ficha pública do equipamento (QR da etiqueta): consulta sem login; abrir chamado ou alterar pede login.
interface Ficha {
  id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null; numero_serie: string | null
  filial: string; setor: string | null; situacao: string; garantia_ate: string | null; responsavel: string | null
  terceiro: string | null; ultimo_tecnico: string | null
  movimentacoes: { tipo: string; quando: string; motivo: string | null; situacao: string | null; de: string | null; para: string | null }[]
  chamados: { id: number; titulo: string; status: string; criado_em: string; tecnico: string | null }[]
  fotos: string[]
  pecas?: { tipo: string; marca: string | null; modelo: string | null; capacidade_gb: number | null; descricao: string | null }[]
}
const SITUACAO: Record<string, { nome: string; tom: string }> = {
  em_uso: { nome: 'Em uso', tom: 'tom-ok' }, reserva: { nome: 'Reserva (Estoque TI)', tom: '' }, manutencao: { nome: 'Em conserto', tom: 'tom-espera' },
  baixado: { nome: 'Baixado', tom: 'tom-recusa' }, mobilizado: { nome: 'Mobilizado (cobrindo outro)', tom: 'tom-espera' },
}
const STATUS: Record<string, string> = { aberto: 'Aberto', em_andamento: 'Em andamento', aguardando: 'Aguardando', resolvido: 'Resolvido', cancelado: 'Cancelado' }
const MOV: Record<string, string> = { cadastro: 'Cadastro', movimentacao: 'Movimentação', situacao: 'Situação', edicao: 'Edição' }
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

export default function FichaPublica() {
  const { codigo = '' } = useParams()
  const { usuario } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useState<Ficha | null>(null)
  const [erro, setErro] = useState('')
  const [grande, setGrande] = useState('')

  useEffect(() => {
    supabase.functions.invoke('ficha-publica', { body: { codigo } }).then(({ data: d, error }) => {
      if (error || !d || (d as { erro?: string }).erro) { setErro('Equipamento não encontrado. Confira a etiqueta ou fale com a TI.'); return }
      setF(d as Ficha)
    })
  }, [codigo])

  // ações que mexem em algo pedem login e voltam para o lugar certo
  const ir = (destino: string) => (usuario ? navigate(destino) : navigate('/login', { state: { destino } }))
  const garantiaOk = f?.garantia_ate ? f.garantia_ate >= new Date().toISOString().slice(0, 10) : null

  return (
    <main className="conteudo" style={{ maxWidth: 760, margin: '0 auto', display: 'grid', gap: 16 }}>
      <Link to="/" style={{ textDecoration: 'none', color: 'inherit' }}><Marca /></Link>
      {!f && !erro && <p className="kpi-nota">Carregando…</p>}
      {erro && <div className="aviso aviso-erro">{erro}</div>}
      {f && (
        <>
          <header className="cabecalho" style={{ margin: 0 }}>
            <span>Patrimônio São Luiz · plaqueta {f.plaqueta}</span>
            <h1 style={{ display: 'flex', gap: 10, alignItems: 'center' }}><span aria-hidden="true">{TIPOS[f.tipo]?.icone ?? '📦'}</span>{[f.marca, f.modelo].filter(Boolean).join(' ') || TIPOS[f.tipo]?.nome}</h1>
          </header>

          <div className={`linha-tom ${SITUACAO[f.situacao]?.tom ?? ''}`} style={{ fontSize: 17 }}>
            <strong>{SITUACAO[f.situacao]?.nome ?? f.situacao}</strong>{f.terceiro ? ` · com ${f.terceiro}` : ''}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {f.situacao !== 'baixado' && <button type="button" className="botao" onClick={() => ir(`/area/ti?novo=1&eq=${f.id}`)}>🛠️ Abrir chamado</button>}
            <button type="button" className="botao-sec" onClick={() => ir(`/area/patrimonio?eq=${encodeURIComponent(f.plaqueta)}`)}>✏️ Editar / mover</button>
          </div>
          {!usuario && <span className="kpi-nota">Para abrir chamado ou alterar, o sistema pede o login.</span>}

          <section className="cartao" style={{ display: 'grid', gap: 8 }}>
            <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, auto) 1fr', gap: '6px 12px', margin: 0 }}>
              <dt className="kpi-nota">Tipo</dt><dd style={{ margin: 0 }}>{TIPOS[f.tipo]?.nome ?? f.tipo}</dd>
              <dt className="kpi-nota">Loja</dt><dd style={{ margin: 0 }}>{f.filial}</dd>
              <dt className="kpi-nota">Setor</dt><dd style={{ margin: 0 }}>{f.setor ?? '—'}</dd>
              <dt className="kpi-nota">Responsável</dt><dd style={{ margin: 0 }}>{f.responsavel ?? '—'}</dd>
              <dt className="kpi-nota">Último técnico</dt><dd style={{ margin: 0 }}>{f.ultimo_tecnico ?? '—'}</dd>
              {f.numero_serie && <><dt className="kpi-nota">Nº de série</dt><dd style={{ margin: 0 }}>{f.numero_serie}</dd></>}
              <dt className="kpi-nota">Garantia</dt><dd style={{ margin: 0 }}>{f.garantia_ate ? `${garantiaOk ? '✅ válida' : '⛔ vencida'} até ${f.garantia_ate.split('-').reverse().join('/')}` : '—'}</dd>
            </dl>
          </section>

          {(f.pecas?.length ?? 0) > 0 && (
            <section style={{ display: 'grid', gap: 8 }}>
              <h2 className="grupo-titulo" style={{ margin: 0 }}>🧩 O que tem nele</h2>
              <ResumoPecas pecas={f.pecas!} />
            </section>
          )}

          {f.fotos.length > 0 && (
            <section style={{ display: 'grid', gap: 8 }}>
              <h2 className="grupo-titulo" style={{ margin: 0 }}>📷 Fotos</h2>
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
                {f.fotos.map((u) => <button key={u} type="button" onClick={() => setGrande(u)} style={{ padding: 0, border: 0, background: 'none', cursor: 'zoom-in', flex: '0 0 auto' }}><img src={u} alt="" style={{ width: 110, height: 110, objectFit: 'cover', borderRadius: 8, display: 'block' }} /></button>)}
              </div>
            </section>
          )}

          <section style={{ display: 'grid', gap: 8 }}>
            <h2 className="grupo-titulo" style={{ margin: 0 }}>🛠️ Chamados ({f.chamados.length})</h2>
            {f.chamados.length === 0 ? <span className="kpi-nota">Nenhum chamado.</span> : f.chamados.map((c) => (
              <div key={c.id} className={`linha-tom ${c.status === 'resolvido' ? 'tom-ok' : c.status === 'cancelado' ? '' : 'tom-espera'}`} style={{ display: 'grid', gap: 2 }}>
                <strong>#{c.id} · {c.titulo}</strong>
                <span className="kpi-nota">{data(c.criado_em)} · {STATUS[c.status] ?? c.status}{c.tecnico ? ` · técnico: ${c.tecnico}` : ''}</span>
              </div>
            ))}
          </section>

          <section style={{ display: 'grid', gap: 8 }}>
            <h2 className="grupo-titulo" style={{ margin: 0 }}>📜 Histórico</h2>
            {f.movimentacoes.length === 0 ? <span className="kpi-nota">Sem registros.</span> : (
              <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
                {f.movimentacoes.map((m, i) => (
                  <li key={i}><strong>{data(m.quando)}</strong> · {MOV[m.tipo] ?? m.tipo}
                    {m.de && m.para && m.de !== m.para ? ` · ${m.de} → ${m.para}` : ''}{m.situacao ? ` · ${SITUACAO[m.situacao]?.nome ?? m.situacao}` : ''}{m.motivo ? ` · ${m.motivo}` : ''}</li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {grande && <FotoAmpliada url={grande} fechar={() => setGrande('')} />}
    </main>
  )
}
