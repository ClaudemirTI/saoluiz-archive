import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { reduzirFoto } from '../hort/comum'

// Fotos da TI (pasta privada e permanente "ti-fotos"): produto, equipamento e chamado
export async function enviarFotoTI(arquivo: File, pasta: string): Promise<string> {
  const blob = await reduzirFoto(arquivo, 1280)
  const path = `${pasta}/${crypto.randomUUID()}.webp`
  const { error } = await supabase.storage.from('ti-fotos').upload(path, blob, { contentType: 'image/webp' })
  if (error) throw error
  return path
}

export async function linksFotos(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data } = await supabase.storage.from('ti-fotos').createSignedUrls(paths, 3600)
  return Object.fromEntries((data ?? []).filter((x) => x.signedUrl).map((x) => [x.path as string, x.signedUrl as string]))
}

// Botão que abre a câmera do celular (ou escolhe arquivo no computador)
export function BotaoFoto({ texto = '📷 Tirar foto', onFoto, ocupado }: { texto?: string; onFoto: (f: File) => void; ocupado?: boolean }) {
  return (
    <label className="botao-sec" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: ocupado ? 'wait' : 'pointer', minHeight: 48 }}>
      {ocupado ? 'Enviando…' : texto}
      <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} disabled={ocupado}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFoto(f) }} />
    </label>
  )
}

export function FotoAmpliada({ url, fechar }: { url: string; fechar: () => void }) {
  return (
    <div role="dialog" aria-label="Foto" onClick={fechar}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 1000, display: 'grid', placeItems: 'center', padding: 16, cursor: 'zoom-out' }}>
      <img src={url} alt="" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 8 }} />
    </div>
  )
}

interface Foto { id: number; path: string; chamado_id: number | null; legenda: string | null; enviado_em: string }

// Galeria: na ficha do equipamento (inclui fotos dos chamados dele) ou no chamado
export function GaleriaFotos({ equipamento, chamado, podeEnviar }: { equipamento?: number | null; chamado?: number; podeEnviar: boolean }) {
  const { simulando, usuario } = useAuth()
  const master = usuario?.papel === 'master'
  const [fotos, setFotos] = useState<Foto[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [grande, setGrande] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  async function carregar() {
    let q = supabase.from('ti_fotos').select('id, path, chamado_id, legenda, enviado_em').order('enviado_em', { ascending: false })
    q = chamado ? q.eq('chamado_id', chamado) : q.eq('equipamento_id', equipamento ?? -1)
    const { data } = await q
    const f = (data as Foto[]) ?? []
    setFotos(f)
    setUrls(await linksFotos(f.map((x) => x.path)))
  }
  useEffect(() => { carregar() }, [equipamento, chamado])

  async function enviar(arq: File) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    setOcupado(true); setErro('')
    try {
      const path = await enviarFotoTI(arq, chamado ? `chamados/${chamado}` : `equipamentos/${equipamento}`)
      const { error } = await supabase.from('ti_fotos').insert(chamado ? { path, chamado_id: chamado } : { path, equipamento_id: equipamento })
      if (error) throw error
      await carregar()
    } catch { setErro('Não foi possível enviar a foto.') }
    setOcupado(false)
  }

  // só o master exclui foto (some da ficha, do chamado e da pasta)
  async function excluir(f: Foto) {
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!window.confirm('Excluir esta foto? Ela some da ficha e do chamado e não pode ser recuperada.')) return
    setErro('')
    const { error } = await supabase.from('ti_fotos').delete().eq('id', f.id)
    if (error) { setErro('Não foi possível excluir a foto.'); return }
    await supabase.storage.from('ti-fotos').remove([f.path])
    await supabase.rpc('registrar_atividade', { p_aplicacao: 'patrimonio', p_acao: 'excluiu_foto', p_detalhes: { foto: f.id, path: f.path, equipamento: equipamento ?? null, chamado: f.chamado_id } })
    await carregar()
  }

  if (!fotos.length && !podeEnviar) return null
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 14 }}>📷 Fotos {fotos.length ? `(${fotos.length})` : ''}</strong>
        {podeEnviar && <BotaoFoto texto="📷 Tirar / anexar foto" onFoto={enviar} ocupado={ocupado} />}
      </div>
      {fotos.length > 0 && (
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {fotos.map((f) => urls[f.path] && (
            <div key={f.id} style={{ display: 'grid', gap: 4, flex: '0 0 auto', justifyItems: 'center' }}>
              <button type="button" onClick={() => setGrande(urls[f.path])} title={new Date(f.enviado_em).toLocaleString('pt-BR')}
                style={{ padding: 0, border: '1px solid var(--borda)', borderRadius: 8, background: 'none', cursor: 'zoom-in', position: 'relative' }}>
                <img src={urls[f.path]} alt="" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8, display: 'block' }} />
                {!chamado && f.chamado_id && <span style={{ position: 'absolute', bottom: 2, left: 2, background: 'rgba(0,0,0,.65)', color: '#fff', fontSize: 11, borderRadius: 4, padding: '1px 4px' }}>#{f.chamado_id}</span>}
              </button>
              {master && <button type="button" className="botao-sec botao-perigo" style={{ minHeight: 36, padding: '2px 10px', fontSize: 13 }} onClick={() => excluir(f)}>🗑️ Excluir</button>}
            </div>
          ))}
        </div>
      )}
      {erro && <span className="kpi-nota" style={{ color: 'var(--alerta)' }}>{erro}</span>}
      {grande && <FotoAmpliada url={grande} fechar={() => setGrande('')} />}
    </div>
  )
}
