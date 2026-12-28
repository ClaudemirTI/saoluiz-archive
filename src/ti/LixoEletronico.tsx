import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { TIPOS_PECA, nomePeca } from './Componentes'
import { BotaoFoto, enviarFotoTI, linksFotos, FotoAmpliada } from './Fotos'
import { hojeISO } from '../hort/comum'
import Janela from '../components/Janela'

// ♻️ Lixo eletrônico: peças retiradas como estragadas + equipamentos baixados, de todas as filiais; descarte por lote
interface Filial { id: number; codigo: string; nome: string }
interface PecaLixo { id: number; tipo: string; marca: string | null; modelo: string | null; capacidade_gb: number | null; descricao: string | null; numero_serie: string | null; removido_em: string; removido_chamado_id: number | null; removido_motivo: string | null; descarte_id: number | null; ti_equipamentos: { plaqueta: string; filial_id: number } | null }
interface EquipLixo { id: number; plaqueta: string; tipo: string; marca: string | null; modelo: string | null; filial_id: number; atualizado_em: string; descarte_id: number | null }
interface Descarte { id: number; empresa: string; data: string; observacao: string | null; foto_path: string | null }
type Item = { chave: string; id: number; peca: boolean; icone: string; tipo: string; nome: string; filial: number | null; plaqueta: string; quando: string; chamado: number | null; motivo: string | null; descarte: number | null }

export function LixoEletronico({ filiais, gerenciar }: { filiais: Filial[]; gerenciar: boolean }) {
  const { simulando } = useAuth()
  const [pecas, setPecas] = useState<PecaLixo[]>([])
  const [equips, setEquips] = useState<EquipLixo[]>([])
  const [descartes, setDescartes] = useState<Descarte[]>([])
  const [filial, setFilial] = useState('')
  const [tipo, setTipo] = useState('')
  const [ver, setVer] = useState<'aguardando' | 'descartados'>('aguardando')
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [form, setForm] = useState(false)
  const [empresa, setEmpresa] = useState('')
  const [data, setData] = useState(hojeISO())
  const [obs, setObs] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [grande, setGrande] = useState('')

  async function carregar() {
    const [p, e, d] = await Promise.all([
      supabase.from('ti_componentes').select('id, tipo, marca, modelo, capacidade_gb, descricao, numero_serie, removido_em, removido_chamado_id, removido_motivo, descarte_id, ti_equipamentos(plaqueta, filial_id)').eq('destino', 'lixo').order('removido_em', { ascending: false }),
      supabase.from('ti_equipamentos').select('id, plaqueta, tipo, marca, modelo, filial_id, atualizado_em, descarte_id').eq('situacao', 'baixado').order('atualizado_em', { ascending: false }),
      supabase.from('ti_descartes').select('*').order('data', { ascending: false }),
    ])
    setPecas((p.data as unknown as PecaLixo[]) ?? [])
    setEquips((e.data as EquipLixo[]) ?? [])
    const ds = (d.data as Descarte[]) ?? []
    setDescartes(ds)
    setUrls(await linksFotos(ds.map((x) => x.foto_path).filter(Boolean) as string[]))
  }
  useEffect(() => { carregar() }, [])

  const itens: Item[] = useMemo(() => [
    ...pecas.map((p) => ({ chave: `p${p.id}`, id: p.id, peca: true, icone: TIPOS_PECA[p.tipo]?.icone ?? '🧩', tipo: TIPOS_PECA[p.tipo]?.nome ?? p.tipo, nome: nomePeca(p) + (p.numero_serie ? ` · série ${p.numero_serie}` : ''), filial: p.ti_equipamentos?.filial_id ?? null, plaqueta: p.ti_equipamentos?.plaqueta ?? '—', quando: p.removido_em, chamado: p.removido_chamado_id, motivo: p.removido_motivo, descarte: p.descarte_id })),
    ...equips.map((e) => ({ chave: `e${e.id}`, id: e.id, peca: false, icone: '🗑️', tipo: 'Equipamento inteiro', nome: [e.tipo, e.marca, e.modelo].filter(Boolean).join(' '), filial: e.filial_id, plaqueta: e.plaqueta, quando: e.atualizado_em, chamado: null, motivo: 'Baixado', descarte: e.descarte_id })),
  ], [pecas, equips])
  const nomeF = (id: number | null) => { const f = filiais.find((x) => x.id === id); return f ? `${f.codigo} · ${f.nome}` : '—' }
  const filtrados = itens.filter((i) => (!filial || i.filial === Number(filial)) && (!tipo || i.tipo === tipo))
  const aguardando = filtrados.filter((i) => !i.descarte)
  const porTipo = Object.entries(aguardando.reduce<Record<string, number>>((a, i) => { a[`${i.icone} ${i.tipo}`] = (a[`${i.icone} ${i.tipo}`] ?? 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1])
  const porLoja = Object.entries(filtrados.reduce<Record<string, number>>((a, i) => { const k = nomeF(i.filial); a[k] = (a[k] ?? 0) + 1; return a }, {})).sort((a, b) => b[1] - a[1])
  const tiposExistentes = [...new Set(itens.map((i) => i.tipo))]

  async function registrar() {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (empresa.trim().length < 2) { setErro('Informe a empresa que recebeu o lixo.'); return }
    const escolhidos = aguardando.filter((i) => sel.has(i.chave))
    if (!escolhidos.length) { setErro('Marque os itens que foram descartados.'); return }
    let foto_path: string | null = null
    if (foto) { try { foto_path = await enviarFotoTI(foto, 'descartes') } catch { setErro('Não foi possível enviar a foto.'); return } }
    const { error } = await supabase.rpc('ti_registrar_descarte', {
      p_empresa: empresa, p_data: data, p_observacao: obs, p_foto: foto_path,
      p_pecas: escolhidos.filter((i) => i.peca).map((i) => i.id), p_equipamentos: escolhidos.filter((i) => !i.peca).map((i) => i.id),
    })
    if (error) { setErro('Não foi possível registrar o descarte.'); return }
    setForm(false); setSel(new Set()); setEmpresa(''); setObs(''); setFoto(null); setErro(''); carregar()
  }

  return (
    <>
      <section className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">⏳ Aguardando descarte</span><span className="kpi-valor">{aguardando.length}</span><span className="kpi-nota">itens</span></div>
        <div className="cartao"><span className="kpi-rotulo">✔ Já descartados</span><span className="kpi-valor">{filtrados.filter((i) => i.descarte).length}</span><span className="kpi-nota">em {descartes.length} lote(s)</span></div>
        <div className="cartao"><span className="kpi-rotulo">Equipamentos inteiros</span><span className="kpi-valor">{filtrados.filter((i) => !i.peca).length}</span><span className="kpi-nota">baixados</span></div>
      </section>

      {porTipo.length > 0 && (
        <div className="cartao" style={{ gap: 8 }}>
          <h3 style={{ margin: 0 }}>Aguardando descarte, por tipo</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{porTipo.map(([k, n]) => <span key={k} className="etiqueta ativo" style={{ fontSize: 14 }}>{k}: {n}</span>)}</div>
          {porLoja.length > 1 && <span className="kpi-nota">Por loja: {porLoja.map(([k, n]) => `${k} (${n})`).join(' · ')}</span>}
        </div>
      )}

      <div className="form-linha" style={{ alignItems: 'flex-end' }}>
        <div className="campo"><label htmlFor="lx-fil">Loja</label><select id="lx-fil" value={filial} onChange={(e) => setFilial(e.target.value)}><option value="">Todas</option>{filiais.map((f) => <option key={f.id} value={f.id}>{f.codigo} · {f.nome}</option>)}</select></div>
        <div className="campo"><label htmlFor="lx-tipo">Tipo</label><select id="lx-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option>{tiposExistentes.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`nivel-btn${ver === 'aguardando' ? ' ativo' : ''}`} onClick={() => setVer('aguardando')}>⏳ Aguardando</button>
          <button type="button" className={`nivel-btn${ver === 'descartados' ? ' ativo' : ''}`} onClick={() => setVer('descartados')}>✔ Descartados</button>
        </div>
      </div>

      {ver === 'aguardando' && (
        <>
          {gerenciar && aguardando.length > 0 && !form && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="botao-sec" onClick={() => setSel(new Set(sel.size === aguardando.length ? [] : aguardando.map((i) => i.chave)))}>{sel.size === aguardando.length ? 'Desmarcar tudo' : 'Marcar tudo'}</button>
              <button type="button" className="botao" disabled={!sel.size} onClick={() => setForm(true)}>✔ Registrar descarte ({sel.size})</button>
            </div>
          )}
          {form && (
        <Janela fechar={() => setForm(false)} rotulo="Registrar descarte" largura={820}>
            <div className="cartao form" style={{ gap: 10 }}>
              <h3>Registrar descarte de {sel.size} item(ns)</h3>
              <div className="form-linha">
                <div className="campo"><label htmlFor="ds-emp">Empresa de reciclagem</label><input id="ds-emp" value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Ex.: Recicla Paraná" /></div>
                <div className="campo curto"><label htmlFor="ds-data">Data</label><input id="ds-data" type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
              </div>
              <div className="campo"><label htmlFor="ds-obs">Observação (nº do certificado, etc.)</label><input id="ds-obs" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <BotaoFoto texto={foto ? '📷 Trocar foto' : '📷 Foto do certificado / comprovante'} onFoto={setFoto} />
                {foto && <img src={URL.createObjectURL(foto)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />}
              </div>
              {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
              <div style={{ display: 'flex', gap: 8 }}><button type="button" className="botao" onClick={registrar}>Salvar descarte</button><button type="button" className="botao-sec" style={{ height: 52 }} onClick={() => setForm(false)}>Cancelar</button></div>
            </div>
                  </Janela>
      )}
          {aguardando.length === 0 ? <p className="kpi-nota">Nada aguardando descarte. 🎉</p> : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {aguardando.map((i) => (
                <li key={i.chave}>
                  <label className="linha-tom tom-espera" style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: gerenciar ? 'pointer' : 'default' }}>
                    {gerenciar && <input type="checkbox" checked={sel.has(i.chave)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(i.chave); else n.delete(i.chave); setSel(n) }} />}
                    <span style={{ fontSize: 24 }} aria-hidden="true">{i.icone}</span>
                    <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                      <strong>{i.tipo}: {i.nome}</strong>
                      <span className="kpi-nota">{nomeF(i.filial)} · {i.peca ? `retirada do ${i.plaqueta}` : `plaqueta ${i.plaqueta}`} · {new Date(i.quando).toLocaleDateString('pt-BR')}{i.chamado ? ` · chamado #${i.chamado}` : ''}{i.motivo ? ` · ${i.motivo}` : ''}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {ver === 'descartados' && (descartes.length === 0 ? <p className="kpi-nota">Nenhum descarte registrado ainda.</p> : (
        <div style={{ display: 'grid', gap: 10 }}>
          {descartes.map((d) => {
            const doLote = filtrados.filter((i) => i.descarte === d.id)
            if (!doLote.length && (filial || tipo)) return null
            return (
              <div key={d.id} className="cartao" style={{ gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <strong>✔ {d.empresa} · {d.data.split('-').reverse().join('/')}</strong>
                  {d.foto_path && urls[d.foto_path] && <button type="button" className="botao-sec" onClick={() => setGrande(urls[d.foto_path!])}>📷 Ver comprovante</button>}
                </div>
                {d.observacao && <span className="kpi-nota">{d.observacao}</span>}
                <span className="kpi-nota">{doLote.length} item(ns): {doLote.map((i) => `${i.icone} ${i.nome} (${i.plaqueta})`).join(' · ')}</span>
              </div>
            )
          })}
        </div>
      ))}
      {grande && <FotoAmpliada url={grande} fechar={() => setGrande('')} />}
    </>
  )
}
