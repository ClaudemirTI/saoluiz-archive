import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

interface Atividade {
  id: number
  aplicacao: string
  acao: string
  criado_em: string
  usuarios: { nome_completo: string } | null
}

const NOME_ACAO: Record<string, string> = {
  cadastro: 'Fez o cadastro',
  login: 'Entrou no sistema',
  aprovou_usuario: 'Aprovou um usuário',
  bloqueou_usuario: 'Bloqueou um usuário',
  desbloqueou_usuario: 'Desbloqueou um usuário',
  promovido_master: 'Virou master',
  criou_filial: 'Cadastrou uma filial',
  alterou_filial: 'Alterou uma filial',
  adicionou_usuario: 'Adicionou um usuário', reenviou_acesso: 'Reenviou link de senha', fez_backup: 'Fez backup do banco',
  alterou_acessos: 'Alterou acessos de um usuário',
  alterou_link: 'Alterou o link de uma aplicação',
  abriu_chamado: 'Abriu um chamado de TI',
  atualizou_chamado: 'Atualizou um chamado de TI',
  cadastrou_veiculo: 'Cadastrou um veículo (frota)',
  editou_veiculo: 'Editou um veículo (frota)',
  excluiu_veiculo: 'Excluiu um veículo (frota)',
  cadastrou_motorista: 'Cadastrou um motorista (frota)',
  editou_motorista: 'Editou um motorista (frota)',
  excluiu_motorista: 'Excluiu um motorista (frota)',
  zerou_tanques: 'Zerou os tanques de diesel (frota)',
  definiu_senha: 'Criou a senha pelo convite',
}

export default function Atividades() {
  const [lista, setLista] = useState<Atividade[]>([])
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    supabase
      .from('atividades')
      .select('id, aplicacao, acao, criado_em, usuarios(nome_completo)')
      .order('criado_em', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        setLista((data as unknown as Atividade[]) ?? [])
        setCarregando(false)
      })
  }, [])

  return (
    <>
      <header className="cabecalho">
        <span>Últimas 200 ações de todos os usuários</span>
        <h2>Atividades</h2>
      </header>
      <div className="tabela-box">
        <table>
          <thead>
            <tr><th>Quando</th><th>Quem</th><th>O que fez</th><th>Onde</th></tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan={4} className="vazio">Carregando…</td></tr>}
            {!carregando && lista.length === 0 && <tr><td colSpan={4} className="vazio">Nenhuma atividade ainda.</td></tr>}
            {lista.map((a) => (
              <tr key={a.id}>
                <td>{new Date(a.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td><strong>{a.usuarios?.nome_completo ?? '—'}</strong></td>
                <td>{NOME_ACAO[a.acao] ?? a.acao}</td>
                <td>{a.aplicacao}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
