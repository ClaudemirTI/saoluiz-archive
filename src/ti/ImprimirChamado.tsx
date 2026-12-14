import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { supabase } from '../supabase'

// Ordem de serviço do chamado: prévia na tela + impressão/PDF para mandar junto com o equipamento
interface Equip {
  plaqueta: string; tipo: string; marca: string | null; modelo: string | null; numero_serie: string | null; responsavel: string | null
  inmetro_selo: string | null; inmetro_validade: string | null; codigo_publico: string | null
}
interface Tec { nome: string; empresa: string | null; telefone: string | null }
const TIPO: Record<string, string> = {
  computador: 'Computador', notebook: 'Notebook', monitor: 'Monitor', impressora: 'Impressora', impressora_etiqueta: 'Impressora de etiqueta', pdv: 'PDV / caixa',
  balanca: 'Balança', coletor: 'Coletor', celular: 'Celular', tablet: 'Tablet', camera: 'Câmera', dvr: 'DVR', roteador: 'Roteador', switch: 'Switch', rack: 'Rack de rede',
  nobreak: 'Nobreak', mikrotik: 'MikroTik', filtro_linha: 'Filtro de linha', servidor: 'Servidor', leitor: 'Leitor', relogio_ponto: 'Relógio ponto', outro: 'Outro',
}
const COR_PRIO: Record<string, string> = { Baixa: '#2f7d32', Média: '#b7791f', Alta: '#d9480f', Urgente: '#c8102e' }
const dataHora = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function ImprimirChamado({ id, titulo, descricao, categoria, prioridade, situacao, loja, setor, abertoPor, abertoEm, equipamentoId, tecnicoId, mensagens }: {
  id: number; titulo: string; descricao: string; categoria: string; prioridade: string; situacao: string; loja: string; setor?: string
  abertoPor: string; abertoEm: string; equipamentoId: number | null; tecnicoId: number | null; mensagens: { autor: string; texto: string; em: string }[]
}) {
  const [folha, setFolha] = useState<{ eq: Equip | null; tec: Tec | null; qr: string } | null>(null)
  const [carregando, setCarregando] = useState(false)

  // enquanto a prévia está aberta, só ela vai para a impressora
  useEffect(() => {
    if (!folha) return
    document.body.classList.add('com-os')
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFolha(null) }
    window.addEventListener('keydown', esc)
    return () => { document.body.classList.remove('com-os'); window.removeEventListener('keydown', esc) }
  }, [folha])

  async function abrir() {
    setCarregando(true)
    const [e, t] = await Promise.all([
      equipamentoId ? supabase.from('ti_equipamentos').select('plaqueta, tipo, marca, modelo, numero_serie, responsavel, inmetro_selo, inmetro_validade, codigo_publico').eq('id', equipamentoId).maybeSingle() : Promise.resolve({ data: null }),
      tecnicoId ? supabase.from('ti_tecnicos').select('nome, empresa, telefone').eq('id', tecnicoId).maybeSingle() : Promise.resolve({ data: null }),
    ])
    const eq = (e.data as Equip | null) ?? null
    const qr = eq?.codigo_publico ? await QRCode.toDataURL(`${location.origin}/e/${eq.codigo_publico}`, { margin: 0, width: 280, color: { dark: '#1a1a1a', light: '#ffffff' } }) : ''
    setFolha({ eq, tec: (t.data as Tec | null) ?? null, qr })
    setCarregando(false)
  }

  const eq = folha?.eq
  const numero = String(id).padStart(4, '0')
  const campo = (rotulo: string, valor?: string | null, destaque = false) => valor ? (
    <div className={`os-campo${destaque ? ' destaque' : ''}`}><span>{rotulo}</span><strong>{valor}</strong></div>
  ) : null
  const vencido = eq?.inmetro_validade ? eq.inmetro_validade < new Date().toISOString().slice(0, 10) : false

  return (
    <>
      <button type="button" className="botao-sec" onClick={abrir} disabled={carregando} style={{ justifySelf: 'start' }}>{carregando ? 'Preparando…' : '🖨️ Imprimir chamado'}</button>
      {folha && createPortal(
        <div className="os-fundo" role="dialog" aria-label={`Ordem de serviço do chamado ${id}`}>
          <div className="os-barra">
            <strong>Chamado nº {numero}</strong>
            <span style={{ flex: 1 }} />
            <button type="button" className="botao" onClick={() => window.print()}>🖨️ Imprimir / salvar PDF</button>
            <button type="button" className="botao-sec" onClick={() => setFolha(null)}>✕ Fechar</button>
          </div>

          <article className="os-folha">
            <header className="os-topo">
              <img src="/logo-saoluiz.png" alt="São Luiz" className="os-logo" />
              <div className="os-topo-txt">
                <span>Supermercados São Luiz · Tecnologia da Informação</span>
                <strong>Ordem de serviço</strong>
              </div>
              <div className="os-num"><span>Chamado</span><strong>nº {numero}</strong></div>
            </header>

            <section className="os-titulo">
              <div className="os-chips">
                <span className="os-chip">{categoria}</span>
                <span className="os-chip" style={{ background: COR_PRIO[prioridade] ?? '#555', color: '#fff' }}>Prioridade {prioridade.toLowerCase()}</span>
                <span className="os-chip contorno">{situacao}</span>
              </div>
              <h1>{titulo}</h1>
              <p>Aberto por <strong>{abertoPor}</strong> em {dataHora(abertoEm)}</p>
            </section>

            <div className="os-grade">
              <section className="os-cartao">
                <h2><span>📍</span> Origem</h2>
                {campo('Loja', loja, true)}
                {campo('Setor', setor)}
                {campo('Responsável na loja', eq?.responsavel)}
                {folha.tec && (
                  <div className="os-destino">
                    <span>Enviado para</span>
                    <strong>{folha.tec.empresa || folha.tec.nome}</strong>
                    {folha.tec.empresa && <em>{folha.tec.nome}</em>}
                    {folha.tec.telefone && <em>☎ {folha.tec.telefone}</em>}
                  </div>
                )}
              </section>

              <section className="os-cartao">
                <h2><span>{eq?.tipo === 'balanca' ? '⚖️' : '🏷️'}</span> Equipamento</h2>
                {eq ? (
                  <div className="os-equip">
                    <div style={{ display: 'grid', gap: '2.2mm', alignContent: 'start' }}>
                      <div className="os-plaqueta"><span>Plaqueta</span><strong>{eq.plaqueta}</strong></div>
                      {campo('Tipo', TIPO[eq.tipo] ?? eq.tipo)}
                      {campo('Marca / modelo', [eq.marca, eq.modelo].filter(Boolean).join(' '))}
                      {campo('Nº de série', eq.numero_serie)}
                      {eq.inmetro_selo && campo('Selo INMETRO', eq.inmetro_selo)}
                      {eq.inmetro_validade && campo('Verificação INMETRO até', `${new Date(eq.inmetro_validade + 'T12:00').toLocaleDateString('pt-BR')}${vencido ? ' · vencida' : ''}`)}
                    </div>
                    {folha.qr && <figure className="os-qr"><img src={folha.qr} alt="QR da ficha do equipamento" /><figcaption>Escaneie para ver a ficha e o histórico</figcaption></figure>}
                  </div>
                ) : <p className="os-vazio">Chamado sem equipamento ligado.</p>}
              </section>
            </div>

            <section className="os-defeito">
              <h2>⚠️ Defeito informado</h2>
              <p>{descricao}</p>
            </section>

            {mensagens.length > 0 && (
              <section className="os-historico">
                <h2>🕑 Histórico</h2>
                <ol>
                  {mensagens.slice(-5).map((m, i) => (
                    <li key={i}><span>{dataHora(m.em)} · {m.autor.split(' ').slice(0, 2).join(' ')}</span><p>{m.texto}</p></li>
                  ))}
                </ol>
              </section>
            )}

            <section className="os-assist">
              <h2>🔧 Para a assistência técnica preencher</h2>
              <div className="os-checks">
                {['Conserto realizado', 'Orçamento enviado', 'Aguardando peça', 'Peças trocadas', 'Sem conserto', 'Aferição / lacre INMETRO'].map((x) => <span key={x}><i />{x}</span>)}
              </div>
              <div className="os-linhas"><span /><span /><span /></div>
              <div className="os-valor"><span>Valor do serviço: R$ ____________</span><span>Previsão de retorno: ____ / ____ / ________</span></div>
            </section>

            <section className="os-assinaturas">
              {['Enviado por', 'Recebido pela assistência', 'Devolvido / conferido por'].map((x) => (
                <div key={x}><span className="os-linha-ass" /><strong>{x}</strong><em>Data: ____ / ____ / ______</em></div>
              ))}
            </section>

            <footer className="os-rodape">
              <span>São Luiz Archive · gerado em {dataHora(new Date().toISOString())}</span>
              <span>Chamado nº {numero}</span>
            </footer>
          </article>
        </div>,
        document.body,
      )}
    </>
  )
}
