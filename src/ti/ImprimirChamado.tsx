import { useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '../supabase'

// Folha do chamado para imprimir e mandar junto com o equipamento (ex.: balança para o conserto)
interface Equip {
  plaqueta: string; tipo: string; marca: string | null; modelo: string | null; numero_serie: string | null; responsavel: string | null
  inmetro_selo: string | null; inmetro_validade: string | null; codigo_publico: string | null
}
interface Tec { nome: string; empresa: string | null; telefone: string | null }
const data = (s: string) => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function ImprimirChamado({ id, titulo, descricao, categoria, prioridade, situacao, loja, setor, abertoPor, abertoEm, equipamentoId, tecnicoId, mensagens }: {
  id: number; titulo: string; descricao: string; categoria: string; prioridade: string; situacao: string; loja: string; setor?: string
  abertoPor: string; abertoEm: string; equipamentoId: number | null; tecnicoId: number | null; mensagens: { autor: string; texto: string; em: string }[]
}) {
  const [folha, setFolha] = useState<{ eq: Equip | null; tec: Tec | null; qr: string } | null>(null)
  const [carregando, setCarregando] = useState(false)

  async function imprimir() {
    setCarregando(true)
    const [e, t] = await Promise.all([
      equipamentoId ? supabase.from('ti_equipamentos').select('plaqueta, tipo, marca, modelo, numero_serie, responsavel, inmetro_selo, inmetro_validade, codigo_publico').eq('id', equipamentoId).maybeSingle() : Promise.resolve({ data: null }),
      tecnicoId ? supabase.from('ti_tecnicos').select('nome, empresa, telefone').eq('id', tecnicoId).maybeSingle() : Promise.resolve({ data: null }),
    ])
    const eq = (e.data as Equip | null) ?? null
    const qr = eq?.codigo_publico ? await QRCode.toDataURL(`${location.origin}/e/${eq.codigo_publico}`, { margin: 0, width: 240 }) : ''
    setFolha({ eq, tec: (t.data as Tec | null) ?? null, qr })
    setCarregando(false)
    setTimeout(() => window.print(), 300)
  }

  const linha = (rotulo: string, valor?: string | null) => valor ? <tr><th>{rotulo}</th><td>{valor}</td></tr> : null
  const eq = folha?.eq

  return (
    <>
      <button type="button" className="botao-sec" onClick={imprimir} disabled={carregando} style={{ justifySelf: 'start' }}>{carregando ? 'Preparando…' : '🖨️ Imprimir chamado'}</button>
      {folha && (
        <div className="chamado-print">
          <header>
            <div>
              <strong style={{ fontSize: '15pt' }}>Supermercados São Luiz</strong><br />
              <span>Chamado de TI nº <strong>{id}</strong> · impresso em {data(new Date().toISOString())}</span>
            </div>
            {folha.qr && <img src={folha.qr} alt="" />}
          </header>

          <h2>{titulo}</h2>
          <table>
            <tbody>
              {linha('Loja', loja)}
              {linha('Setor', setor)}
              {linha('Aberto por', `${abertoPor} em ${data(abertoEm)}`)}
              {linha('Categoria', categoria)}
              {linha('Prioridade', prioridade)}
              {linha('Situação', situacao)}
              {folha.tec && linha('Técnico / empresa', [folha.tec.empresa, folha.tec.nome].filter(Boolean).join(' · ') + (folha.tec.telefone ? ` · ${folha.tec.telefone}` : ''))}
            </tbody>
          </table>

          {eq && (
            <>
              <h3>Equipamento</h3>
              <table>
                <tbody>
                  {linha('Plaqueta', eq.plaqueta)}
                  {linha('Tipo', eq.tipo === 'balanca' ? 'Balança' : eq.tipo)}
                  {linha('Marca / modelo', [eq.marca, eq.modelo].filter(Boolean).join(' '))}
                  {linha('Nº de série', eq.numero_serie)}
                  {linha('Selo INMETRO', eq.inmetro_selo)}
                  {linha('Verificação INMETRO até', eq.inmetro_validade ? new Date(eq.inmetro_validade + 'T12:00').toLocaleDateString('pt-BR') : null)}
                  {linha('Responsável na loja', eq.responsavel)}
                </tbody>
              </table>
            </>
          )}

          <h3>Defeito informado</h3>
          <p style={{ whiteSpace: 'pre-wrap' }}>{descricao}</p>

          {mensagens.length > 0 && (
            <>
              <h3>Histórico</h3>
              {mensagens.slice(-6).map((m, i) => <p key={i} className="msg"><strong>{data(m.em)} · {m.autor}:</strong> {m.texto}</p>)}
            </>
          )}

          <h3>Serviço realizado (preencher na assistência)</h3>
          <div className="linhas"><span /><span /><span /><span /></div>

          <div className="assinaturas">
            <div><span />Enviado por · data</div>
            <div><span />Recebido por (assistência) · data</div>
            <div><span />Devolvido / conferido por · data</div>
          </div>
          <p className="rodape">Escaneie o QR para ver a ficha e o histórico do equipamento.</p>
        </div>
      )}
    </>
  )
}
