-- 1) Líder de HORT só vê o Estoque HORT (da filial dele).
-- 2) Líder não apaga direto: pede a exclusão com motivo; master, comprador ou quem gerencia aprova.
-- 3) Master também recebe o aviso de envio do dia.

create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'        then '{"loja":"gerenciar","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar"}'
    when 'diretor'       then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar"}'
    when 'gestor'        then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar"}'
    when 'financeiro'    then '{"hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar"}'
    when 'contabilidade' then '{"estoque_hort":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'controladoria' then '{"estoque_hort":"ver","hortifruti":"ver","recebimento":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'gerente_loja'  then '{"loja":"gerenciar","hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar"}'
    when 'rh'            then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'            then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'            then '{"ti":"gerenciar"}'
    when 'comprador'     then '{"hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'    then '{"estoque_hort":"lancar"}'
    when 'conferente'    then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;

-- Excluir direto: só quem gerencia
do $$
declare t text;
begin
  foreach t in array array['hort_contagens', 'hort_perdas', 'hort_entradas'] loop
    execute format('drop policy %1$s_del on public.%1$s;', t);
    execute format('create policy %1$s_del on public.%1$s for delete to authenticated
      using (filial_id in (select public.minhas_filiais()) and (select public.tem_acesso(''estoque_hort'', ''gerenciar'')));', t);
  end loop;
end $$;

create or replace function public.hort_excluir_pedido(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_ped public.hort_pedidos;
begin
  if not public.tem_acesso('estoque_hort', 'gerenciar') then raise exception 'sem acesso: peça a exclusão'; end if;
  select * into v_ped from public.hort_pedidos where id = p_id and filial_id in (select public.minhas_filiais());
  if not found then raise exception 'pedido não encontrado'; end if;
  delete from public.hort_pedidos where id = p_id;
  perform public.registrar_atividade('estoque_hort', 'excluiu_pedido_hort', v_ped.filial_id,
    jsonb_build_object('produto_id', v_ped.produto_id, 'quantidade', v_ped.quantidade, 'data', v_ped.data));
end;
$$;

-- Pedidos de exclusão
create table public.hort_exclusoes (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('estoque', 'perda', 'pedido')),
  registro_id bigint not null,
  filial_id smallint not null references public.filiais(id),
  descricao text not null,
  motivo text not null check (length(trim(motivo)) >= 3),
  pedido_por uuid not null references public.usuarios(id),
  pedido_nome text not null,
  pedido_em timestamptz not null default now(),
  status text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
  decidido_por uuid references public.usuarios(id),
  decidido_nome text,
  decidido_em timestamptz
);
create unique index hort_exclusoes_uma_pendente on public.hort_exclusoes (tipo, registro_id) where status = 'pendente';
create index on public.hort_exclusoes (filial_id, status);
create index on public.hort_exclusoes (pedido_por);
create index on public.hort_exclusoes (decidido_por);
alter table public.hort_exclusoes enable row level security;
create policy hort_exclusoes_ver on public.hort_exclusoes for select to authenticated
  using ((select public.tem_acesso('estoque_hort', 'ver')) and filial_id in (select public.minhas_filiais()));

create or replace function public.hort_pedir_exclusao(p_tipo text, p_id bigint, p_motivo text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_filial smallint;
  v_desc text;
  v_novo bigint;
  v_fnome text;
begin
  if not public.tem_acesso('estoque_hort', 'lancar') then raise exception 'sem acesso'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'informe o motivo'; end if;
  if p_tipo = 'estoque' then
    select c.filial_id, 'Estoque · ' || trim(to_char(c.quantidade, 'FM999G990D###')) || ' ' || pr.unidade || ' · ' || pr.nome || ' · ' || to_char(c.data, 'DD/MM')
      into v_filial, v_desc from public.hort_contagens c join public.hort_produtos pr on pr.id = c.produto_id where c.id = p_id;
  elsif p_tipo = 'perda' then
    select c.filial_id, 'Perda · ' || trim(to_char(c.quantidade, 'FM999G990D###')) || ' ' || pr.unidade || ' · ' || pr.nome || ' · ' || to_char(c.data, 'DD/MM')
      into v_filial, v_desc from public.hort_perdas c join public.hort_produtos pr on pr.id = c.produto_id where c.id = p_id;
  elsif p_tipo = 'pedido' then
    select c.filial_id, 'Pedido · ' || trim(to_char(c.quantidade, 'FM999G990D###')) || ' ' || pr.unidade || ' · ' || pr.nome || ' · ' || to_char(c.data, 'DD/MM')
      into v_filial, v_desc from public.hort_pedidos c join public.hort_produtos pr on pr.id = c.produto_id where c.id = p_id;
  else
    raise exception 'tipo inválido';
  end if;
  if v_filial is null or v_filial not in (select public.minhas_filiais()) then raise exception 'lançamento não encontrado'; end if;

  select nome_completo into v_nome from public.usuarios where id = v_eu;
  select codigo || ' · ' || nome into v_fnome from public.filiais where id = v_filial;
  insert into public.hort_exclusoes (tipo, registro_id, filial_id, descricao, motivo, pedido_por, pedido_nome)
  values (p_tipo, p_id, v_filial, v_desc, trim(p_motivo), v_eu, coalesce(v_nome, '—'))
  returning id into v_novo;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select u.id, 'hort_exclusao', 'HORT · ' || v_fnome || ' pediu exclusão',
         coalesce(v_nome, '—') || ': ' || v_desc || ' · motivo: ' || trim(p_motivo),
         '/area/estoque_hort?ver=pedidos'
  from public.usuarios u
  where u.status = 'ativo' and u.papel::text in ('master', 'comprador') and u.id <> v_eu;

  perform public.registrar_atividade('estoque_hort', 'pediu_exclusao_hort', v_filial, jsonb_build_object('tipo', p_tipo, 'id', p_id, 'motivo', trim(p_motivo)));
  return v_novo;
exception when unique_violation then
  raise exception 'já existe um pedido de exclusão aguardando para este lançamento';
end;
$$;

create or replace function public.hort_decidir_exclusao(p_id bigint, p_aprovar boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_ex public.hort_exclusoes;
begin
  if not public.tem_acesso('estoque_hort', 'gerenciar') then raise exception 'sem acesso para aprovar'; end if;
  select * into v_ex from public.hort_exclusoes where id = p_id and status = 'pendente' and filial_id in (select public.minhas_filiais());
  if not found then raise exception 'pedido de exclusão não encontrado'; end if;
  select nome_completo into v_nome from public.usuarios where id = v_eu;

  if p_aprovar then
    if v_ex.tipo = 'estoque' then delete from public.hort_contagens where id = v_ex.registro_id;
    elsif v_ex.tipo = 'perda' then delete from public.hort_perdas where id = v_ex.registro_id;
    else delete from public.hort_pedidos where id = v_ex.registro_id;
    end if;
  end if;
  update public.hort_exclusoes set status = case when p_aprovar then 'aprovada' else 'recusada' end,
    decidido_por = v_eu, decidido_nome = v_nome, decidido_em = now()
  where id = p_id;

  if v_ex.pedido_por <> v_eu then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (v_ex.pedido_por, 'hort_exclusao_decidida',
            case when p_aprovar then 'Exclusão aprovada' else 'Exclusão recusada' end,
            v_ex.descricao || ' · por ' || coalesce(v_nome, ''),
            '/area/estoque_hort?filial=' || v_ex.filial_id || '&aba=lancamentos');
  end if;
  perform public.registrar_atividade('estoque_hort', case when p_aprovar then 'aprovou_exclusao_hort' else 'recusou_exclusao_hort' end,
    v_ex.filial_id, jsonb_build_object('descricao', v_ex.descricao, 'motivo', v_ex.motivo));
end;
$$;

revoke execute on function public.hort_pedir_exclusao(text, bigint, text), public.hort_decidir_exclusao(bigint, boolean) from anon, public;
grant execute on function public.hort_pedir_exclusao(text, bigint, text), public.hort_decidir_exclusao(bigint, boolean) to authenticated;

-- Aviso de envio do dia: master também recebe
create or replace function public.hort_enviar_dia(p_filial smallint, p_pedidos jsonb)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_filial text;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_itens int;
  v_estoque int;
  v_perdas int;
begin
  if not public.tem_acesso('estoque_hort', 'lancar') or p_filial not in (select public.minhas_filiais()) then
    raise exception 'sem acesso para enviar o dia desta filial';
  end if;
  select nome_completo into v_nome from public.usuarios where id = v_eu;
  select codigo || ' · ' || nome into v_filial from public.filiais where id = p_filial;

  -- itens pendentes que saíram da lista
  delete from public.hort_pedidos h
  where h.filial_id = p_filial and h.data = v_hoje and h.status = 'pendente'
    and h.produto_id not in (select (e->>'produto_id')::bigint from jsonb_array_elements(coalesce(p_pedidos, '[]'::jsonb)) e);

  insert into public.hort_pedidos (filial_id, data, produto_id, quantidade, pedido_por, pedido_nome)
  select p_filial, v_hoje, (e->>'produto_id')::bigint, (e->>'quantidade')::numeric, v_eu, coalesce(v_nome, '—')
  from jsonb_array_elements(coalesce(p_pedidos, '[]'::jsonb)) e
  where (e->>'quantidade')::numeric > 0
  on conflict (filial_id, data, produto_id) do update
    set quantidade = excluded.quantidade, pedido_por = excluded.pedido_por, pedido_nome = excluded.pedido_nome, pedido_em = now()
    where public.hort_pedidos.status = 'pendente';

  select count(*) into v_itens from public.hort_pedidos where filial_id = p_filial and data = v_hoje;
  select count(*) into v_estoque from public.hort_contagens where filial_id = p_filial and data = v_hoje;
  select count(*) into v_perdas from public.hort_perdas where filial_id = p_filial and data = v_hoje;

  insert into public.hort_envios (filial_id, data, enviado_por, enviado_nome, itens_pedido, itens_estoque, itens_perda)
  values (p_filial, v_hoje, v_eu, coalesce(v_nome, '—'), v_itens, v_estoque, v_perdas);

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select u.id, 'hort_envio', 'HORT · ' || v_filial || ' enviou o dia',
         coalesce(v_nome, '—') || ': ' || v_itens || ' pedido(s), ' || v_perdas || ' perda(s), ' || v_estoque || ' item(ns) contado(s)',
         '/area/estoque_hort?ver=pedidos'
  from public.usuarios u
  where u.status = 'ativo' and u.papel::text in ('master', 'comprador', 'gestor') and u.id <> v_eu;

  perform public.registrar_atividade('estoque_hort', 'enviou_dia_hort', p_filial,
    jsonb_build_object('pedidos', v_itens, 'perdas', v_perdas, 'estoque', v_estoque));
  return v_itens;
end;
$$;
