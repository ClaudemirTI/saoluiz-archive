import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'

// Backup completo do portal (só o master): esquema em SQL + dados de todas as tabelas em JSON.
const carimbo = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}` }
function baixar(nome: string, conteudo: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }))
  const a = document.createElement('a'); a.href = url; a.download = nome; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export default function Backup() {
  const { simulando } = useAuth()
  const [fazendo, setFazendo] = useState<'' | 'tudo' | 'esquema' | 'dados'>('')
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [ultimos, setUltimos] = useState<{ criado_em: string }[]>([])

  async function carregarUltimos() {
    const { data } = await supabase.from('atividades').select('criado_em').eq('acao', 'fez_backup').order('criado_em', { ascending: false }).limit(5)
    setUltimos((data as { criado_em: string }[]) ?? [])
  }
  useEffect(() => { carregarUltimos() }, [])

  async function fazer(o: 'tudo' | 'esquema' | 'dados') {
    if (simulando) { setMsg({ tipo: 'erro', texto: 'Modo "Ver como": volte a ser você para fazer o backup.' }); return }
    setMsg(null); setFazendo(o)
    const c = carimbo()
    try {
      let linhas = 0
      if (o !== 'dados') {
        const { data, error } = await supabase.rpc('backup_esquema_sql')
        if (error) throw error
        baixar(`saoluiz-archive-esquema-${c}.sql`, data as string, 'application/sql')
      }
      if (o !== 'esquema') {
        const { data, error } = await supabase.rpc('backup_dados')
        if (error) throw error
        const t = (data as { tabelas: Record<string, unknown[]> }).tabelas
        linhas = Object.values(t).reduce((s, x) => s + x.length, 0)
        baixar(`saoluiz-archive-dados-${c}.json`, JSON.stringify(data, null, 1), 'application/json')
      }
      setMsg({ tipo: 'ok', texto: o === 'esquema' ? 'Esquema baixado.' : `Backup baixado (${linhas.toLocaleString('pt-BR')} registros). Guarde os arquivos em local seguro.` })
      carregarUltimos()
    } catch {
      setMsg({ tipo: 'erro', texto: 'Não foi possível gerar o backup.' })
    }
    setFazendo('')
  }

  return (
    <div className="grade" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
      <section className="cartao" style={{ gap: 12 }}>
        <h3>Backup completo</h3>
        <p>Baixa dois arquivos para o seu computador: o <strong>esquema</strong> do banco (.sql: tabelas, regras de acesso, funções, gatilhos e pastas) e os <strong>dados</strong> de todas as tabelas (.json).</p>
        <button type="button" className="botao" disabled={!!fazendo} onClick={() => fazer('tudo')}>{fazendo === 'tudo' ? 'Gerando…' : 'Baixar backup completo'}</button>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="botao-sec" disabled={!!fazendo} onClick={() => fazer('esquema')}>{fazendo === 'esquema' ? 'Gerando…' : 'Só o esquema (.sql)'}</button>
          <button type="button" className="botao-sec" disabled={!!fazendo} onClick={() => fazer('dados')}>{fazendo === 'dados' ? 'Gerando…' : 'Só os dados (.json)'}</button>
        </div>
        {msg && <div className={`aviso ${msg.tipo === 'ok' ? 'aviso-ok' : 'aviso-erro'}`} role="status">{msg.texto}</div>}
      </section>
      <section className="cartao" style={{ gap: 10 }}>
        <h3>Bom saber</h3>
        <ul className="lista-prevista">
          <li>O arquivo de dados tem informações pessoais (CPF, e-mail). Guarde num lugar protegido.</li>
          <li><strong>Senhas não entram</strong> no backup: ficam protegidas no Supabase. Numa restauração, cada pessoa cria uma senha nova.</li>
          <li>As <strong>fotos e XMLs</strong> continuam guardados nas pastas do Supabase; o backup leva a lista deles (nome, pasta e tamanho).</li>
          <li>O plano gratuito do Supabase não faz backup automático. Faça este backup pelo menos <strong>uma vez por semana</strong>.</li>
        </ul>
        <span className="kpi-rotulo">Últimos backups</span>
        {ultimos.length === 0 ? <span className="kpi-nota">Nenhum backup feito ainda.</span>
          : ultimos.map((u) => <span key={u.criado_em} className="kpi-nota">✔ {new Date(u.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>)}
      </section>
    </div>
  )
}
