-- Loja, Escalas (link externo), TI e chamados.

alter type public.papel add value if not exists 'gerente_loja';
alter type public.papel add value if not exists 'rh';
alter type public.papel add value if not exists 'dp';
alter type public.papel add value if not exists 'ti';

-- ---------- Aplicações novas e link externo ----------
alter table public.aplicacoes add column link_externo text
  check (link_externo is null or link_externo ~ '^https://');

insert into public.aplicacoes (id, nome, grupo, ordem) values
  ('loja',    'Loja',                      'Operação',        5),
  ('escalas', 'Escalas',                   'Administrativo', 55),
  ('ti',      'Tecnologia da Informação',  'Administrativo', 70);

-- O master define o endereço de uma aplicação externa (ex.: o sistema de escalas)
create or replace function public.definir_link_aplicacao(p_aplicacao text, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.sou_master() then
    raise exception 'apenas o master pode alterar o link';
  end if;
  if p_link is not null and p_link !~ '^https://' then
    raise exception 'o link precisa começar com https://';
  end if;
  update public.aplicacoes set link_externo = nullif(trim(p_link), '') where id = p_aplicacao;
  perform public.registrar_atividade('portal', 'alterou_link', null,
    jsonb_build_object('aplicacao', p_aplicacao, 'link', p_link));
end;
$$;

-- ---------- Modelos de acesso por perfil (todos podem abrir chamado na TI) ----------
create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'       then '{"loja":"gerenciar","hortifruti":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar"}'
    when 'diretor'      then '{"loja":"ver","hortifruti":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar"}'
    when 'gestor'       then '{"loja":"ver","hortifruti":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar"}'
    when 'financeiro'   then '{"hortifruti":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar"}'
    when 'gerente_loja' then '{"loja":"gerenciar","hortifruti":"ver","recebimento":"ver","escalas":"ver","ti":"lancar"}'
    when 'rh'           then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'           then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'           then '{"ti":"gerenciar"}'
    when 'comprador'    then '{"hortifruti":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'   then '{"hortifruti":"lancar","ti":"lancar"}'
    when 'conferente'   then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;

-- ---------- Chamados ----------
create table public.chamados (
  id bigint generated always as identity primary key,
  titulo text not null check (length(trim(titulo)) between 3 and 120),
  descricao text not null check (length(trim(descricao)) >= 3),
  categoria text not null check (categoria in ('computador', 'impressora', 'sistema', 'internet', 'coletor', 'acesso', 'outro')),
  prioridade text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
  status text not null default 'aberto' check (status in ('aberto', 'em_andamento', 'aguardando', 'resolvido', 'cancelado')),
  filial_id smallint references public.filiais (id),
  solicitante_id uuid not null references public.usuarios (id),
  responsavel_id uuid references public.usuarios (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index chamados_status_idx on public.chamados (status, criado_em desc);
create index chamados_solicitante_idx on public.chamados (solicitante_id, criado_em desc);
create index chamados_responsavel_idx on public.chamados (responsavel_id);
create index chamados_filial_idx on public.chamados (filial_id);

create table public.chamado_mensagens (
  id bigint generated always as identity primary key,
  chamado_id bigint not null references public.chamados (id) on delete cascade,
  autor_id uuid not null references public.usuarios (id),
  texto text not null check (length(trim(texto)) >= 1),
  criado_em timestamptz not null default now()
);
create index chamado_mensagens_chamado_idx on public.chamado_mensagens (chamado_id, criado_em);
create index chamado_mensagens_autor_idx on public.chamado_mensagens (autor_id);

alter table public.chamados enable row level security;
alter table public.chamado_mensagens enable row level security;
revoke all on public.chamados, public.chamado_mensagens from anon;

-- Quem abriu vê o seu; a equipe de TI (gerenciar) vê todos. Gravação só pelas funções abaixo.
create policy chamados_ver on public.chamados for select to authenticated
  using (solicitante_id = (select auth.uid()) or (select public.tem_acesso('ti', 'gerenciar')));
create policy chamado_mensagens_ver on public.chamado_mensagens for select to authenticated
  using (exists (
    select 1 from public.chamados c
    where c.id = chamado_id
      and (c.solicitante_id = (select auth.uid()) or (select public.tem_acesso('ti', 'gerenciar')))
  ));

-- Equipe da TI: quem tem "gerenciar" na TI, mais os masters
create or replace function public.equipe_ti()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from public.usuarios u
  where u.status = 'ativo'
    and (u.papel = 'master'
         or exists (select 1 from public.permissoes p
                    where p.usuario_id = u.id and p.aplicacao_id = 'ti' and p.nivel = 'gerenciar'));
$$;

create or replace function public.abrir_chamado(
  p_titulo text, p_descricao text, p_categoria text, p_prioridade text default 'media', p_filial_id smallint default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_nome text;
begin
  if not public.tem_acesso('ti', 'lancar') then
    raise exception 'sem acesso para abrir chamado';
  end if;
  insert into public.chamados (titulo, descricao, categoria, prioridade, filial_id, solicitante_id)
  values (trim(p_titulo), trim(p_descricao), p_categoria, coalesce(p_prioridade, 'media'), p_filial_id, (select auth.uid()))
  returning id into v_id;

  select nome_completo into v_nome from public.usuarios where id = (select auth.uid());
  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link, referencia_id)
  select e, 'chamado_novo', 'Novo chamado #' || v_id || ' (' || coalesce(p_prioridade, 'media') || ')',
         trim(p_titulo) || ' · ' || coalesce(v_nome, ''), '/area/ti', null
  from public.equipe_ti() e where e <> (select auth.uid());

  perform public.registrar_atividade('ti', 'abriu_chamado', p_filial_id, jsonb_build_object('chamado', v_id));
  return v_id;
end;
$$;

create or replace function public.atualizar_chamado(
  p_id bigint, p_status text default null, p_responsavel_id uuid default null, p_prioridade text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.chamados;
begin
  if not public.tem_acesso('ti', 'gerenciar') then
    raise exception 'apenas a equipe de TI altera chamados';
  end if;
  select * into c from public.chamados where id = p_id;
  if not found then raise exception 'chamado não encontrado'; end if;

  update public.chamados set
    status = coalesce(p_status, status),
    responsavel_id = coalesce(p_responsavel_id, responsavel_id),
    prioridade = coalesce(p_prioridade, prioridade),
    atualizado_em = now(),
    resolvido_em = case when coalesce(p_status, status) = 'resolvido' then coalesce(resolvido_em, now())
                        when coalesce(p_status, status) in ('aberto', 'em_andamento', 'aguardando') then null
                        else resolvido_em end
  where id = p_id;

  if p_status is not null and p_status <> c.status and c.solicitante_id <> (select auth.uid()) then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (c.solicitante_id, 'chamado_status',
            'Chamado #' || p_id || ': ' || replace(p_status, '_', ' '), c.titulo, '/area/ti');
  end if;

  perform public.registrar_atividade('ti', 'atualizou_chamado', c.filial_id,
    jsonb_build_object('chamado', p_id, 'status', p_status, 'responsavel', p_responsavel_id, 'prioridade', p_prioridade));
end;
$$;

create or replace function public.comentar_chamado(p_id bigint, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.chamados;
  eu uuid := (select auth.uid());
  equipe boolean := public.tem_acesso('ti', 'gerenciar');
begin
  select * into c from public.chamados where id = p_id;
  if not found or not (c.solicitante_id = eu or equipe) then
    raise exception 'sem acesso a este chamado';
  end if;
  insert into public.chamado_mensagens (chamado_id, autor_id, texto) values (p_id, eu, trim(p_texto));
  update public.chamados set atualizado_em = now() where id = p_id;

  if eu = c.solicitante_id then
    -- quem abriu respondeu: avisa o responsável, ou a equipe toda se ainda não tem responsável
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    select e, 'chamado_resposta', 'Resposta no chamado #' || p_id, c.titulo, '/area/ti'
    from public.equipe_ti() e
    where e <> eu and (c.responsavel_id is null or e = c.responsavel_id);
  else
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (c.solicitante_id, 'chamado_resposta', 'A TI respondeu o chamado #' || p_id, c.titulo, '/area/ti');
  end if;
end;
$$;

-- Lista da equipe de TI (para escolher o responsável)
create or replace function public.listar_equipe_ti()
returns table (id uuid, nome_completo text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nome_completo from public.usuarios u
  where public.tem_acesso('ti', 'gerenciar') and u.id in (select public.equipe_ti())
  order by u.nome_completo;
$$;

-- Nome de quem abriu e do responsável (sem expor CPF e nascimento)
create or replace function public.nomes_chamado(p_ids uuid[])
returns table (id uuid, nome_completo text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nome_completo from public.usuarios u
  where u.id = any(p_ids)
    and exists (
      select 1 from public.chamados c
      where (c.solicitante_id = (select auth.uid()) or public.tem_acesso('ti', 'gerenciar'))
        and (c.solicitante_id = u.id or c.responsavel_id = u.id
             or exists (select 1 from public.chamado_mensagens m where m.chamado_id = c.id and m.autor_id = u.id))
    );
$$;

revoke all on function public.definir_link_aplicacao(text, text) from public, anon;
revoke all on function public.equipe_ti() from public, anon, authenticated;
revoke all on function public.abrir_chamado(text, text, text, text, smallint) from public, anon;
revoke all on function public.atualizar_chamado(bigint, text, uuid, text) from public, anon;
revoke all on function public.comentar_chamado(bigint, text) from public, anon;
revoke all on function public.listar_equipe_ti() from public, anon;
revoke all on function public.nomes_chamado(uuid[]) from public, anon;
grant execute on function public.definir_link_aplicacao(text, text) to authenticated;
grant execute on function public.abrir_chamado(text, text, text, text, smallint) to authenticated;
grant execute on function public.atualizar_chamado(bigint, text, uuid, text) to authenticated;
grant execute on function public.comentar_chamado(bigint, text) to authenticated;
grant execute on function public.listar_equipe_ti() to authenticated;
grant execute on function public.nomes_chamado(uuid[]) to authenticated;
