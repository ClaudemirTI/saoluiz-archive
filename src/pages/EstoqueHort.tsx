import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase, NOME_NIVEL } from '../supabase'
import { useAuth } from '../auth'
import { AREAS } from '../areas'

interface Filial { id: number; codigo: string; nome: string; cidade: string }
// Estoque por filial: por enquanto zerado; os números virão dos produtos, tipos e lançamentos do HORT
interface Saldo { kg: number; valor: number; ultimoFechamento: string | null }

const kg = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default function EstoqueHort() {
  const { nivel } = useAuth()
  const [busca] = useSearchParams()
  const [filiais, setFiliais] = useState<Filial[]>([])
  const [carregando, setCarregando] = useState(true)

  const de = busca.get('de')
  const pai = AREAS.find((a) => a.id === (de && nivel(de) !== 'sem_acesso' ? de : nivel('hortifruti') !== 'sem_acesso' ? 'hortifruti' : ''))

  useEffect(() => {
    Promise.all([
      supabase.from('filiais').select('id, codigo, nome, cidade').eq('ativa', true).eq('participa_hort', true).order('codigo'),
      supabase.rpc('minhas_filiais'),
    ]).then(([f, minhas]) => {
      const permitidas = new Set(((minhas.data as number[] | null) ?? []).map(Number))
      setFiliais(((f.data as Filial[]) ?? []).filter((x) => permitidas.has(x.id)))
      setCarregando(false)
    })
  }, [])

  const saldo = (_id: number): Saldo => ({ kg: 0, valor: 0, ultimoFechamento: null })
  const totalKg = filiais.reduce((s, f) => s + saldo(f.id).kg, 0)
  const totalValor = filiais.reduce((s, f) => s + saldo(f.id).valor, 0)

  return (
    <>
      <header className="cabecalho">
        <span>{pai ? `${pai.nome} › ` : ''}seu acesso: {NOME_NIVEL[nivel('estoque_hort')]}</span>
        <h1>Estoque <em>HORT</em></h1>
      </header>

      <section className="grade" aria-label="Total da rede" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        <div className="cartao"><span className="kpi-rotulo">Estoque total</span><span className="kpi-valor">{kg(totalKg)}</span><span className="kpi-nota">{filiais.length} filiais com HORT</span></div>
        <div className="cartao"><span className="kpi-rotulo">Valor em estoque</span><span className="kpi-valor">{brl(totalValor)}</span><span className="kpi-nota">kg × custo médio de compra</span></div>
      </section>

      <h2 className="grupo-titulo">Por filial</h2>
      {carregando ? (
        <p className="acessos-nota">Carregando…</p>
      ) : filiais.length === 0 ? (
        <div className="aviso aviso-ok">Nenhuma filial liberada para você no HORT. Fale com o administrador.</div>
      ) : (
        <section className="grade" aria-label="Estoque por filial" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
          {filiais.map((f) => {
            const s = saldo(f.id)
            return (
              <div key={f.id} className="cartao">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                  <div>
                    <h3>{f.nome}</h3>
                    <p>Filial {f.codigo} · {f.cidade}</p>
                  </div>
                  <span className="etiqueta ativo">{f.codigo}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                  <div><span className="kpi-rotulo">Estoque</span><br /><span className="kpi-valor" style={{ fontSize: 24 }}>{kg(s.kg)}</span></div>
                  <div><span className="kpi-rotulo">Valor</span><br /><span className="kpi-valor" style={{ fontSize: 24 }}>{brl(s.valor)}</span></div>
                </div>
                <span className="kpi-nota">Último fechamento: {s.ultimoFechamento ?? 'nenhum ainda'}</span>
              </div>
            )
          })}
        </section>
      )}

      <p className="acessos-nota">Os números entram quando os produtos, os tipos e o fechamento do dia dos líderes estiverem cadastrados. A filial 01 (Utilidades) não participa do HORT. Isso se ajusta em Configurações → Filiais.</p>
    </>
  )
}
