import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { rotuloProduto } from './EstoqueProdutos'
import Janela from '../components/Janela'

// O que tem dentro do equipamento (memória, SSD, processador…) e troca de peças
export interface Peca {
  id: number; equipamento_id: number; tipo: string; marca: string | null; modelo: string | null; capacidade_gb: number | null
  descricao: string | null; numero_serie: string | null; instalado_em: string; instalado_chamado_id: number | null
  removido_em: string | null; removido_chamado_id: number | null; removido_motivo: string | null; destino: string | null
  exclusao_pedida_em: string | null; exclusao_motivo: string | null; excluido_em: string | null
}
export const TIPOS_PECA: Record<string, { nome: string; icone: string; gb?: boolean }> = {
  memoria: { nome: 'Memória', icone: '🧠', gb: true }, armazenamento: { nome: 'Armazenamento (SSD/HD)', icone: '💾', gb: true },
  processador: { nome: 'Processador', icone: '⚙️' }, fonte: { nome: 'Fonte', icone: '🔌' }, placa_mae: { nome: 'Placa-mãe', icone: '🔲' },
  rede: { nome: 'Rede / Wi-Fi', icone: '📶' }, monitor: { nome: 'Monitor', icone: '🖥️' }, teclado: { nome: 'Teclado', icone: '⌨️' }, mouse: { nome: 'Mouse', icone: '🖱️' }, leitor: { nome: 'Leitor de código de barras', icone: '🔦' },
  nobreak: { nome: 'Nobreak', icone: '🔋' }, mikrotik: { nome: 'MikroTik', icone: '🛜' }, filtro_linha: { nome: 'Filtro de linha', icone: '🔌' },
  // tudo o que existe no cadastro de equipamentos também pode ser peça/acessório de outro equipamento
  computador: { nome: 'Computador', icone: '🖥️' }, notebook: { nome: 'Notebook', icone: '💻' }, impressora: { nome: 'Impressora', icone: '🖨️' },
  impressora_etiqueta: { nome: 'Impressora de etiqueta', icone: '🏷️' }, pdv: { nome: 'PDV / caixa', icone: '🧾' }, balanca: { nome: 'Balança', icone: '⚖️' },
  coletor: { nome: 'Coletor', icone: '📟' }, celular: { nome: 'Celular', icone: '📱' }, tablet: { nome: 'Tablet', icone: '📱' }, camera: { nome: 'Câmera', icone: '📷' },
  dvr: { nome: 'DVR / NVR', icone: '📼' }, roteador: { nome: 'Roteador / Wi-Fi', icone: '📶' }, switch: { nome: 'Switch', icone: '🔀' }, rack: { nome: 'Rack de rede', icone: '🗃️' },
  servidor: { nome: 'Servidor', icone: '🗄️' }, relogio_ponto: { nome: 'Relógio ponto', icone: '⏰' },
  outro: { nome: 'Outro', icone: '🧩' },
}
const gb = (n: number) => `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} GB`
export const nomePeca = (p: Pick<Peca, 'marca' | 'modelo' | 'capacidade_gb' | 'descricao'>) =>
  [p.marca, p.modelo, p.capacidade_gb != null ? gb(p.capacidade_gb) : null, p.descricao].filter(Boolean).join(' ') || 'sem descrição'

// Resumo didático: agrupa por tipo e junta peças iguais (2 × PCYes DDR4 8 GB = 16 GB)
export function ResumoPecas({ pecas }: { pecas: Pick<Peca, 'tipo' | 'marca' | 'modelo' | 'capacidade_gb' | 'descricao'>[] }) {
  const tipos = Object.keys(TIPOS_PECA).filter((t) => pecas.some((p) => p.tipo === t))
  if (!tipos.length) return <span className="kpi-nota">Nenhuma peça cadastrada.</span>
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {tipos.map((t) => {
        const doTipo = pecas.filter((p) => p.tipo === t)
        const grupos = Object.entries(doTipo.reduce<Record<string, number>>((a, p) => { const k = nomePeca(p); a[k] = (a[k] ?? 0) + 1; return a }, {}))
        const total = doTipo.reduce((s, p) => s + Number(p.capacidade_gb ?? 0), 0)
        return (
          <div key={t} className="linha-tom" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <span style={{ fontSize: 24 }} aria-hidden="true">{TIPOS_PECA[t].icone}</span>
            <span style={{ display: 'grid', gap: 2 }}>
              <strong>{TIPOS_PECA[t].nome}{TIPOS_PECA[t].gb && total > 0 && doTipo.length > 1 ? ` · total ${gb(total)}` : ''}</strong>
              {grupos.map(([nome, n]) => <span key={nome}>{n > 1 ? `${n} × ` : ''}{nome}</span>)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function useCompatPecas(equipamento: number) {
  const [pecas, setPecas] = useState<Peca[]>([])
  async function carregar() {
    const { data } = await supabase.from('ti_componentes').select('*').eq('equipamento_id', equipamento).order('instalado_em', { ascending: false })
    setPecas((data as Peca[]) ?? [])
  }
  useEffect(() => { carregar() }, [equipamento])
  return { pecas, recarregarPecas: carregar }
}

// Ficha do equipamento: o que tem nele + adicionar/remover + histórico de peças
export function PecasFicha({ equipamento, gerenciar }: { equipamento: number; gerenciar: boolean }) {
  const { simulando, usuario } = useAuth()
  const master = usuario?.papel === 'master'
  const [excluindo, setExcluindo] = useState<Peca | null>(null)
  const [motivoEx, setMotivoEx] = useState('')
  async function pedirExclusao() {
    if (simulando || !excluindo) return
    if (motivoEx.trim().length < 3) { window.alert('Escreva o motivo.'); return }
    const { data, error } = await supabase.rpc('ti_pedir_exclusao_peca', { p_id: excluindo.id, p_motivo: motivoEx })
    if (error) { window.alert('Não foi possível pedir a exclusão.'); return }
    if (data === 'pendente') window.alert('Pedido de exclusão enviado. Fica pendente até o master aprovar.')
    setExcluindo(null); setMotivoEx(''); recarregarPecas()
  }
  async function decidir(p: Peca, aprovar: boolean) {
    if (simulando) return
    const { error } = await supabase.rpc('ti_decidir_exclusao_peca', { p_id: p.id, p_aprovar: aprovar })
    if (error) { window.alert('Não foi possível registrar.'); return }
    recarregarPecas()
  }
  const { pecas, recarregarPecas } = useCompatPecas(equipamento)
  const [novo, setNovo] = useState(false)
  const [hist, setHist] = useState(false)
  const ativas = pecas.filter((p) => !p.removido_em && !p.excluido_em)
  const removidas = pecas.filter((p) => p.removido_em && !p.excluido_em)
  const pendentes = ativas.filter((p) => p.exclusao_pedida_em)

  const [removendo, setRemovendo] = useState<Peca | null>(null)
  const [motivo, setMotivo] = useState('')
  const [editando, setEditando] = useState<Peca | null>(null)
  async function remover(destino: 'lixo' | 'estoque') {
    if (simulando || !removendo) return
    const { error } = await supabase.rpc('ti_trocar_peca', { p_equipamento: equipamento, p_sai: removendo.id, p_entra: null, p_chamado: null, p_motivo: motivo, p_destino: destino })
    if (error) { window.alert('Não foi possível remover.'); return }
    setRemovendo(null); setMotivo(''); recarregarPecas()
  }

  return (
    <div className="cartao" style={{ gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0 }}>🧩 O que tem nele</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {gerenciar && !novo && <button type="button" className="botao-sec" onClick={() => setNovo(true)}>+ Adicionar peça</button>}
          {removidas.length > 0 && <button type="button" className="botao-sec" onClick={() => setHist(!hist)}>{hist ? 'Fechar histórico' : `Histórico de peças (${removidas.length})`}</button>}
        </div>
      </div>
      {novo && <Janela fechar={() => setNovo(false)} rotulo="Adicionar peça" largura={760}><FormPeca fechar={() => setNovo(false)} salvar={async (dados, qtd) => {
        const { error } = await supabase.from('ti_componentes').insert(Array.from({ length: qtd }, () => ({ ...dados, equipamento_id: equipamento })))
        if (error) return 'Não foi possível salvar.'
        setNovo(false); recarregarPecas(); return ''
      }} /></Janela>}
      <ResumoPecas pecas={ativas} />
      {gerenciar && ativas.length > 0 && (
        <details>
          <summary className="kpi-nota" style={{ cursor: 'pointer' }}>Ver peça por peça (nº de série, retirar, excluir)</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, display: 'grid', gap: 6 }}>
            {ativas.map((p) => (
              <li key={p.id}>{TIPOS_PECA[p.tipo]?.icone} {nomePeca(p)}{p.numero_serie ? ` · série ${p.numero_serie}` : ''} <span className="kpi-nota">· desde {new Date(p.instalado_em).toLocaleDateString('pt-BR')}{p.instalado_chamado_id ? ` (chamado #${p.instalado_chamado_id})` : ''}</span>{' '}
                {p.exclusao_pedida_em ? <span className="etiqueta" style={{ marginLeft: 4 }}>⏳ exclusão pendente</span> : (<>
                <button type="button" className="botao-sec" style={{ height: 32, padding: '0 10px' }} onClick={() => { setRemovendo(p); setMotivo('') }}>Retirar</button>{' '}
                <button type="button" className="botao-sec" style={{ height: 32, padding: '0 10px' }} onClick={() => { setExcluindo(p); setMotivoEx('') }}>🗑️ Excluir</button>
                {master && <>{' '}<button type="button" className="botao-sec" style={{ height: 32, padding: '0 10px' }} onClick={() => { setEditando(p); setNovo(false) }}>✏️ Editar</button></>}</>)}
                {editando?.id === p.id && (
                  <div className="linha-tom" style={{ marginTop: 8 }}>
                    <strong>✏️ Editar peça</strong>
                    <FormPeca atual={p} comQtd={false} fechar={() => setEditando(null)} salvar={async (d) => {
                      if (simulando) return 'Modo "Ver como": nada é gravado.'
                      const { error } = await supabase.rpc('ti_editar_peca', { p_id: p.id, p_tipo: d.tipo, p_marca: d.marca, p_modelo: d.modelo, p_capacidade_gb: d.capacidade_gb, p_descricao: d.descricao, p_numero_serie: d.numero_serie })
                      if (error) return 'Não foi possível salvar.'
                      setEditando(null); recarregarPecas(); return ''
                    }} />
                  </div>
                )}</li>
            ))}
          </ul>
        </details>
      )}
      {pendentes.length > 0 && (
        <div className="linha-tom tom-espera" style={{ display: 'grid', gap: 8 }}>
          <strong>⏳ Exclusão aguardando aprovação do master</strong>
          {pendentes.map((p) => (
            <div key={p.id} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>{TIPOS_PECA[p.tipo]?.icone} {nomePeca(p)} <span className="kpi-nota">· {p.exclusao_motivo}</span></span>
              {master && <span style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="botao" style={{ height: 36 }} onClick={() => decidir(p, true)}>✔ Aprovar exclusão</button>
                <button type="button" className="botao-sec" style={{ height: 36 }} onClick={() => decidir(p, false)}>Recusar</button>
              </span>}
            </div>
          ))}
        </div>
      )}
      {excluindo && (
        <Janela fechar={() => setExcluindo(null)} rotulo="Excluir peça" largura={620}>
        <div className="linha-tom tom-recusa" style={{ display: 'grid', gap: 8 }}>
          <strong>🗑️ Excluir do cadastro: {TIPOS_PECA[excluindo.tipo]?.nome} · {nomePeca(excluindo)}</strong>
          <span className="kpi-nota">Use para peça lançada errado. {master ? 'Como master, a exclusão vale na hora.' : 'Fica pendente até o master aprovar.'} (Para peça que saiu da máquina, use "Retirar".)</span>
          <div className="campo"><label htmlFor="ex-mot">Motivo</label><input id="ex-mot" value={motivoEx} onChange={(e) => setMotivoEx(e.target.value)} placeholder="Ex.: cadastrei em duplicidade" /></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao" onClick={pedirExclusao}>{master ? 'Excluir' : 'Pedir exclusão'}</button>
            <button type="button" className="botao-sec" onClick={() => setExcluindo(null)}>Cancelar</button>
          </div>
        </div>
              </Janela>
      )}
      {removendo && (
        <Janela fechar={() => setRemovendo(null)} rotulo="Retirar peça" largura={620}>
        <div className="linha-tom tom-espera" style={{ display: 'grid', gap: 8 }}>
          <strong>Retirar {TIPOS_PECA[removendo.tipo]?.nome}: {nomePeca(removendo)}</strong>
          <div className="campo"><label htmlFor="rm-mot">Motivo</label><input id="rm-mot" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: queimou; upgrade" /></div>
          <span className="kpi-nota">Para onde vai a peça?</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="botao" onClick={() => remover('lixo')}>♻️ Lixo eletrônico (estragada)</button>
            <button type="button" className="botao-sec" onClick={() => remover('estoque')}>📦 Estoque TI (ainda funciona)</button>
            <button type="button" className="botao-sec" onClick={() => setRemovendo(null)}>Cancelar</button>
          </div>
        </div>
              </Janela>
      )}
      {hist && (
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 14 }}>
          {removidas.map((p) => (
            <li key={p.id}>{TIPOS_PECA[p.tipo]?.icone} {nomePeca(p)} · de {new Date(p.instalado_em).toLocaleDateString('pt-BR')} até {new Date(p.removido_em!).toLocaleDateString('pt-BR')}{p.removido_chamado_id ? ` · chamado #${p.removido_chamado_id}` : ''}{p.removido_motivo ? ` · ${p.removido_motivo}` : ''}{p.destino === 'lixo' ? ' · ♻️ lixo' : p.destino === 'estoque' ? ' · 📦 voltou ao estoque' : ''}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

type DadosPeca = { tipo: string; marca: string | null; modelo: string | null; capacidade_gb: number | null; descricao: string | null; numero_serie: string | null; produto_id?: number | null }

function FormPeca({ fechar, salvar, tipoInicial, comQtd = true, produtos, atual }: {
  fechar: () => void; salvar: (d: DadosPeca, qtd: number) => Promise<string>; tipoInicial?: string; comQtd?: boolean; atual?: Peca
  produtos?: { id: number; nome: string; marca: string | null; modelo: string | null; quantidade: number }[]
}) {
  const { simulando } = useAuth()
  const [f, setF] = useState(atual
    ? { tipo: atual.tipo, marca: atual.marca ?? '', modelo: atual.modelo ?? '', cap: atual.capacidade_gb != null ? String(atual.capacidade_gb).replace('.', ',') : '', descricao: atual.descricao ?? '', serie: atual.numero_serie ?? '', qtd: '1', produto: '' }
    : { tipo: tipoInicial ?? 'memoria', marca: '', modelo: '', cap: '', descricao: '', serie: '', qtd: '1', produto: '' })
  const [erro, setErro] = useState('')
  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (simulando) { setErro('Modo "Ver como": nada é gravado.'); return }
    if (!f.marca.trim() && !f.modelo.trim() && !f.descricao.trim()) { setErro('Preencha pelo menos a marca, o modelo ou a descrição.'); return }
    const r = await salvar({ tipo: f.tipo, marca: f.marca.trim() || null, modelo: f.modelo.trim() || null, capacidade_gb: f.cap ? Number(f.cap.replace(',', '.')) : null, descricao: f.descricao.trim() || null, numero_serie: f.serie.trim() || null, produto_id: f.produto ? Number(f.produto) : null }, Math.max(1, Math.min(16, Number(f.qtd) || 1)))
    if (r) setErro(r)
  }
  return (
    <form className="form" onSubmit={enviar} noValidate style={{ display: 'grid', gap: 10 }}>
      {produtos && (
        <div className="campo"><label htmlFor="pc-prod">Peça nova vem do Estoque TI? (dá baixa de 1)</label>
          <select id="pc-prod" value={f.produto} onChange={(e) => { const p = produtos.find((x) => String(x.id) === e.target.value); setF({ ...f, produto: e.target.value, marca: p?.marca ?? f.marca, modelo: p?.modelo ?? f.modelo, descricao: p && !p.marca && !p.modelo ? p.nome : f.descricao }) }}>
            <option value="">Não, peça de fora do estoque</option>
            {produtos.map((p) => <option key={p.id} value={p.id}>{rotuloProduto(p)} (tem {Number(p.quantidade).toLocaleString('pt-BR')})</option>)}
          </select></div>
      )}
      <div className="form-linha">
        <div className="campo"><label htmlFor="pc-tipo">Tipo de peça</label><select id="pc-tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(TIPOS_PECA).map(([k, v]) => <option key={k} value={k}>{v.icone} {v.nome}</option>)}</select></div>
        {comQtd && <div className="campo curto"><label htmlFor="pc-qtd">Quantidade</label><input id="pc-qtd" inputMode="numeric" value={f.qtd} onChange={(e) => setF({ ...f, qtd: e.target.value })} /></div>}
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="pc-marca">Marca</label><input id="pc-marca" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} placeholder="Ex.: PCYes" /></div>
        <div className="campo"><label htmlFor="pc-mod">Modelo</label><input id="pc-mod" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} placeholder="Ex.: DDR4 2666" /></div>
        {TIPOS_PECA[f.tipo]?.gb && <div className="campo curto"><label htmlFor="pc-cap">Capacidade (GB)</label><input id="pc-cap" inputMode="decimal" value={f.cap} onChange={(e) => setF({ ...f, cap: e.target.value })} placeholder="8" /></div>}
      </div>
      <div className="form-linha">
        <div className="campo"><label htmlFor="pc-desc">Descrição (opcional)</label><input id="pc-desc" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: Intel Core i3 10ª" /></div>
        <div className="campo"><label htmlFor="pc-serie">Nº de série (opcional)</label><input id="pc-serie" value={f.serie} onChange={(e) => setF({ ...f, serie: e.target.value })} /></div>
      </div>
      {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="botao" type="submit">Salvar</button><button type="button" className="botao-sec" style={{ height: 52 }} onClick={fechar}>Cancelar</button></div>
    </form>
  )
}

// No chamado: trocar peça (uma sai, outra entra), atualiza a ficha do equipamento
export function TrocarPeca({ equipamento, chamado }: { equipamento: number; chamado: number }) {
  const { pecas, recarregarPecas } = useCompatPecas(equipamento)
  const [abrir, setAbrir] = useState(false)
  const [sai, setSai] = useState('')
  const [destino, setDestino] = useState<'lixo' | 'estoque'>('lixo')
  const [produtos, setProdutos] = useState<{ id: number; nome: string; marca: string | null; modelo: string | null; quantidade: number }[]>([])
  const ativas = pecas.filter((p) => !p.removido_em && !p.excluido_em)
  const trocadas = pecas.filter((p) => p.instalado_chamado_id === chamado || p.removido_chamado_id === chamado)
  useEffect(() => { if (abrir) supabase.from('ti_produtos').select('id, nome, marca, modelo, quantidade').eq('ativo', true).gt('quantidade', 0).order('nome').then(({ data }) => setProdutos((data as typeof produtos) ?? [])) }, [abrir])
  const saindo = ativas.find((p) => String(p.id) === sai)
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {trocadas.length > 0 && <span className="kpi-nota">🔧 Peças neste chamado: {trocadas.map((p) => `${p.removido_chamado_id === chamado ? 'saiu' : 'entrou'} ${nomePeca(p)}`).join(' · ')}</span>}
      {!abrir ? <button type="button" className="botao-sec" style={{ justifySelf: 'start' }} onClick={() => setAbrir(true)}>🔧 Trocar peça</button> : (
        <div className="linha-tom" style={{ display: 'grid', gap: 10 }}>
          <div className="campo"><label htmlFor={`sai-${chamado}`}>Qual peça sai?</label>
            <select id={`sai-${chamado}`} value={sai} onChange={(e) => setSai(e.target.value)}>
              <option value="">Nenhuma (só instalar uma nova)</option>
              {ativas.map((p) => <option key={p.id} value={p.id}>{TIPOS_PECA[p.tipo]?.icone} {TIPOS_PECA[p.tipo]?.nome}: {nomePeca(p)}{p.numero_serie ? ` (${p.numero_serie})` : ''}</option>)}
            </select></div>
          {sai && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="Destino da peça que sai">
              <button type="button" className={`nivel-btn${destino === 'lixo' ? ' ativo' : ''}`} onClick={() => setDestino('lixo')}>♻️ Lixo eletrônico (estragada)</button>
              <button type="button" className={`nivel-btn${destino === 'estoque' ? ' ativo' : ''}`} onClick={() => setDestino('estoque')}>📦 Volta ao Estoque TI (funciona)</button>
            </div>
          )}
          <strong style={{ fontSize: 14 }}>Qual peça entra?</strong>
          <FormPeca key={sai} tipoInicial={saindo?.tipo} comQtd={false} produtos={produtos} fechar={() => setAbrir(false)} salvar={async (d) => {
            const { error } = await supabase.rpc('ti_trocar_peca', { p_equipamento: equipamento, p_sai: sai ? Number(sai) : null, p_entra: d, p_chamado: chamado, p_motivo: 'Troca pelo chamado', p_destino: destino })
            if (error) return error.message.includes('insuficiente') ? 'Sem saldo desse produto no Estoque TI.' : 'Não foi possível trocar.'
            setAbrir(false); setSai(''); recarregarPecas(); return ''
          }} />
        </div>
      )}
    </div>
  )
}
