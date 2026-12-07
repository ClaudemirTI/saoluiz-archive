-- Gestão de acessos: para cada pessoa e cada aplicação, um nível.
-- sem_acesso < ver < lancar < gerenciar. O master tem "gerenciar" em tudo.

alter type public.papel add value if not exists 'diretor';
alter type public.papel add value if not exists 'financeiro';

create type public.nivel_acesso as enum ('sem_acesso', 'ver', 'lancar', 'gerenciar');

create table public.aplicacoes (
  id text primary key,
  nome text not null,
  grupo text not null,
  ordem smallint not null
);

insert into public.aplicacoes (id, nome, grupo, ordem) values
  ('hortifruti',    'Hortifruti',            'Operação',       10),
  ('recebimento',   'Recebimento',           'Operação',       20),
  ('financeiro',    'Financeiro',            'Administrativo', 30),
  ('abastecimento', 'Abastecimento 2.0',     'Administrativo', 35),
  ('rh',            'Recursos Humanos',      'Administrativo', 40),
  ('dp',            'Departamento Pessoal',  'Administrativo', 50),
  ('diretoria',     'Diretoria',             'Administrativo', 60);

create table public.permissoes (
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  aplicacao_id text not null references public.aplicacoes (id) on delete cascade,
  nivel public.nivel_acesso not null,
  atualizado_por uuid references public.usuarios (id),
  atualizado_em timestamptz not null default now(),
  primary key (usuario_id, aplicacao_id)
);
create index permissoes_aplicacao_idx on public.permissoes (aplicacao_id);
create index permissoes_atualizado_por_idx on public.permissoes (atualizado_por);

alter table public.aplicacoes enable row level security;
alter table public.permissoes enable row level security;
revoke all on public.aplicacoes, public.permissoes from anon;

create policy aplicacoes_ver on public.aplicacoes for select to authenticated
  using ((select public.sou_ativo()));
create policy permissoes_ver on public.permissoes for select to authenticated
  using (usuario_id = (select auth.uid()) or (select public.sou_master()));

-- Modelo de acessos por perfil (ponto de partida; o master ajusta pessoa a pessoa)
create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'     then '{"hortifruti":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","diretoria":"gerenciar"}'
    when 'diretor'    then '{"hortifruti":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","diretoria":"gerenciar"}'
    when 'gestor'     then '{"hortifruti":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","diretoria":"ver"}'
    when 'financeiro' then '{"hortifruti":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar"}'
    when 'comprador'  then '{"hortifruti":"gerenciar","recebimento":"ver"}'
    when 'lider_hort' then '{"hortifruti":"lancar"}'
    when 'conferente' then '{"recebimento":"lancar"}'
    else '{}'
  end::jsonb;
$$;

-- Nível de quem está logado numa aplicação
create or replace function public.meu_nivel(p_aplicacao text)
returns public.nivel_acesso
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.sou_ativo() then 'sem_acesso'::public.nivel_acesso
    when public.sou_master() then 'gerenciar'::public.nivel_acesso
    else coalesce(
      (select p.nivel from public.permissoes p
        where p.usuario_id = (select auth.uid()) and p.aplicacao_id = p_aplicacao),
      'sem_acesso'::public.nivel_acesso)
  end;
$$;

-- Para as regras das tabelas de cada aplicação: "tem pelo menos este nível?"
create or replace function public.tem_acesso(p_aplicacao text, p_minimo public.nivel_acesso)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.meu_nivel(p_aplicacao) >= p_minimo;
$$;

-- Todas as permissões de quem está logado (monta o menu)
create or replace function public.minhas_permissoes()
returns table (aplicacao_id text, nivel public.nivel_acesso)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, public.meu_nivel(a.id) from public.aplicacoes a order by a.ordem;
$$;

-- Grava as permissões de uma pessoa (uso interno: chamada pelas funções abaixo e pelo servidor)
create or replace function public.gravar_permissoes(p_usuario uuid, p_permissoes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.permissoes where usuario_id = p_usuario;
  insert into public.permissoes (usuario_id, aplicacao_id, nivel, atualizado_por)
  select p_usuario, e.key, e.value::public.nivel_acesso, (select auth.uid())
  from jsonb_each_text(coalesce(p_permissoes, '{}'::jsonb)) e
  join public.aplicacoes a on a.id = e.key
  where e.value in ('ver', 'lancar', 'gerenciar');
end;
$$;

-- Master define perfil, acessos e filiais de uma pessoa, tudo de uma vez
create or replace function public.definir_acessos(
  p_usuario uuid,
  p_papel public.papel,
  p_permissoes jsonb,
  p_filiais smallint[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes jsonb;
begin
  if not public.sou_master() then
    raise exception 'apenas o master pode alterar acessos';
  end if;
  if p_usuario = (select auth.uid()) and p_papel::text <> 'master' then
    raise exception 'você não pode tirar o seu próprio acesso de master';
  end if;

  select coalesce(jsonb_object_agg(aplicacao_id, nivel), '{}'::jsonb) into v_antes
  from public.permissoes where usuario_id = p_usuario;

  update public.usuarios set papel = p_papel where id = p_usuario;
  perform public.gravar_permissoes(p_usuario, p_permissoes);

  delete from public.usuario_filiais where usuario_id = p_usuario;
  insert into public.usuario_filiais (usuario_id, filial_id)
  select p_usuario, unnest(coalesce(p_filiais, '{}'));

  perform public.registrar_atividade('portal', 'alterou_acessos', null,
    jsonb_build_object('usuario_id', p_usuario, 'papel', p_papel,
                       'antes', v_antes, 'depois', p_permissoes, 'filiais', p_filiais));
end;
$$;

-- Aprovação passa a gravar os acessos também (modelo do perfil, se não vier nada)
drop function public.aprovar_usuario(uuid, public.papel, smallint[]);
create or replace function public.aprovar_usuario(
  p_usuario_id uuid,
  p_papel public.papel,
  p_filiais smallint[] default '{}',
  p_permissoes jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.sou_master() then
    raise exception 'apenas o master pode aprovar usuários';
  end if;
  update public.usuarios
     set status = 'ativo', papel = p_papel,
         aprovado_por = (select auth.uid()), aprovado_em = now()
   where id = p_usuario_id;
  perform public.gravar_permissoes(p_usuario_id, coalesce(p_permissoes, public.permissoes_padrao(p_papel)));
  delete from public.usuario_filiais where usuario_id = p_usuario_id;
  insert into public.usuario_filiais (usuario_id, filial_id)
  select p_usuario_id, unnest(coalesce(p_filiais, '{}'));
  perform public.registrar_atividade('portal', 'aprovou_usuario', null,
    jsonb_build_object('usuario_id', p_usuario_id, 'papel', p_papel, 'filiais', p_filiais,
                       'permissoes', coalesce(p_permissoes, public.permissoes_padrao(p_papel))));
end;
$$;

-- Perfis com visão de todas as filiais
create or replace function public.minhas_filiais()
returns setof smallint
language sql
stable
security definer
set search_path = ''
as $$
  select f.id from public.filiais f
  where public.meu_papel()::text in ('master', 'diretor', 'gestor', 'comprador', 'financeiro')
  union
  select uf.filial_id from public.usuario_filiais uf
  where uf.usuario_id = (select auth.uid()) and public.sou_ativo();
$$;

-- Permissões das funções
revoke all on function public.gravar_permissoes(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_permissoes(uuid, jsonb) to service_role;
revoke all on function public.meu_nivel(text) from public, anon;
revoke all on function public.tem_acesso(text, public.nivel_acesso) from public, anon;
revoke all on function public.minhas_permissoes() from public, anon;
revoke all on function public.definir_acessos(uuid, public.papel, jsonb, smallint[]) from public, anon;
revoke all on function public.aprovar_usuario(uuid, public.papel, smallint[], jsonb) from public, anon;
grant execute on function public.meu_nivel(text) to authenticated;
grant execute on function public.tem_acesso(text, public.nivel_acesso) to authenticated;
grant execute on function public.minhas_permissoes() to authenticated;
grant execute on function public.definir_acessos(uuid, public.papel, jsonb, smallint[]) to authenticated;
grant execute on function public.aprovar_usuario(uuid, public.papel, smallint[], jsonb) to authenticated;
grant execute on function public.permissoes_padrao(public.papel) to authenticated, service_role;
