import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import Marca from './Marca'
import Sino from './Sino'
import { AvisoDesfazer, MenuDesfazer } from './Desfazer'
import { AvisosLogin, SaidaPorInatividade } from './AvisosLogin'
import { BotaoAjuda } from './Manual'
import { useAuth } from '../auth'
import { NOME_PAPEL, supabase, type Papel } from '../supabase'
import { AREAS, GRUPOS } from '../areas'

const Icone = ({ d }: { d: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
)

export default function Layout() {
  const { usuario, sair, nivel, real, simulando, verComo } = useAuth()
  const navigate = useNavigate()
  // ao sair de propósito, o próximo login começa no Início (não volta para a última tela, ex.: HORT)
  const sairDoPortal = async () => { navigate('/', { replace: true }); await sair() }
  const souMaster = real?.papel === 'master'
  const [pessoas, setPessoas] = useState<{ id: string; nome_completo: string; papel: Papel | null }[]>([])
  const [escolhendo, setEscolhendo] = useState(false)
  async function abrirVerComo() {
    setEscolhendo(!escolhendo)
    if (pessoas.length) return
    const { data } = await supabase.from('usuarios').select('id, nome_completo, papel').eq('status', 'ativo').neq('id', real?.id ?? '').order('nome_completo')
    setPessoas((data as { id: string; nome_completo: string; papel: Papel | null }[]) ?? [])
  }
  const visiveis = AREAS.filter((a) => nivel(a.id) !== 'sem_acesso')
  const classe = ({ isActive }: { isActive: boolean }) => `menu-item${isActive ? ' ativo' : ''}`
  // No celular o menu vira uma barra no topo; o botão abre e fecha a lista
  const [aberto, setAberto] = useState(false)
  const local = useLocation()
  useEffect(() => { setAberto(false) }, [local.pathname, local.search])

  return (
    <div className="portal">
      <aside className={`menu${aberto ? ' aberto' : ''}`}>
        <div className="menu-topo">
          <Marca />
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <Sino />
            <button type="button" className="menu-botao" aria-expanded={aberto} aria-controls="menu-corpo" onClick={() => setAberto(!aberto)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                {aberto ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
              <span className="sr-only">{aberto ? 'Fechar menu' : 'Abrir menu'}</span>
            </button>
          </div>
        </div>
        <div id="menu-corpo" className="menu-corpo">
        <nav aria-label="Menu principal">
          <NavLink to="/" end className={classe}>
            <Icone d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />Início
          </NavLink>
          {GRUPOS.filter((g) => visiveis.some((a) => a.grupo === g)).map((g) => (
            <div key={g} className="menu-grupo">
              <span className="menu-grupo-titulo">{g}</span>
              {visiveis.filter((a) => a.grupo === g && !a.pais?.some((pid) => visiveis.some((p) => p.id === pid))).map((a) => (
                <div key={a.id} className="menu-bloco">
                  <NavLink to={`/area/${a.id}`} className={classe}>
                    <Icone d={a.icone} />{a.nome}
                    {!a.pronta && <span className="selo">em breve</span>}
                  </NavLink>
                  {/* sub-aplicações só aparecem com a área aberta (ex.: Loja → Estoque HORT, Entrada de NF) */}
                  {visiveis.filter((f) => f.pais?.includes(a.id)).some((f) => local.pathname === `/area/${f.id}`) || local.pathname === `/area/${a.id}` ? visiveis.filter((f) => f.pais?.includes(a.id)).map((f) => (
                    <NavLink key={f.id} to={`/area/${f.id}?de=${a.id}`} className={({ isActive }) => `menu-sub${isActive ? ' ativo' : ''}`}>
                      <span className="menu-sub-ponto" aria-hidden="true" />{f.nome}
                      {!f.pronta && <span className="selo">em breve</span>}
                    </NavLink>
                  )) : null}
                </div>
              ))}
            </div>
          ))}
          <div className="menu-separador" />
          <MenuDesfazer />
          <NavLink to="/config" className={classe}>
            <Icone d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />Configurações
          </NavLink>
        </nav>
        <div className="usuario-box">
          <span className="avatar">{usuario?.nome_completo.charAt(0).toUpperCase()}</span>
          <div>
            <strong>{usuario?.nome_completo.split(' ')[0]}</strong>
            <span>{usuario?.papel ? NOME_PAPEL[usuario.papel] : ''}</span>
          </div>
        </div>
        {souMaster && !simulando && (
          <div style={{ display: 'grid', gap: 6 }}>
            <button className="sair" type="button" onClick={abrirVerComo}>👁 Ver como outra pessoa…</button>
            {escolhendo && (
              <select aria-label="Ver o portal como" defaultValue="" onChange={(e) => { setEscolhendo(false); verComo(e.target.value || null) }}
                style={{ height: 40, borderRadius: 6, border: '1px solid var(--borda-2)', background: 'var(--cartao-2)', color: 'var(--texto)', font: 'inherit', padding: '0 8px' }}>
                <option value="">Escolha a pessoa…</option>
                {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome_completo}{p.papel ? ` · ${NOME_PAPEL[p.papel]}` : ''}</option>)}
              </select>
            )}
          </div>
        )}
        <div className="sair-linha">
          <BotaoAjuda />
          <button className="sair" type="button" onClick={sairDoPortal}>Sair</button>
        </div>
        </div>
      </aside>
      <AvisoDesfazer />
      <AvisosLogin />
      <SaidaPorInatividade />
      <main className="conteudo">
        {simulando && (
          <div className="aviso aviso-ok" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
            <span>👁 Você está vendo o portal como <strong>{usuario?.nome_completo}</strong>{usuario?.papel ? ` (${NOME_PAPEL[usuario.papel]})` : ''}. Nada é gravado neste modo.</span>
            <button type="button" className="botao-sec" onClick={() => verComo(null)}>Voltar a ser {real?.nome_completo.split(' ')[0]}</button>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}
