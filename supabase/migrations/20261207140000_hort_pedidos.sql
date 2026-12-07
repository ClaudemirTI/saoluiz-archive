-- Envio do dia do líder de HORT: pedido (o que ele acha que precisa) + estoque + perdas, enviado ao comprador.
-- Comprador responde cada item (comprar, transferir de outra filial ou recusar). Financeiro e Diretoria só veem.

create table public.hort_pedidos (
  id bigint generated always as identity primary key,
  filial_id smallint not null references public.filiais(id),
  data date not null default current_date,
  produto_id bigint not null references public.hort_produtos(id),
  quantidade numeric(12,3) not null check (quantidade > 0),
  pedido_por uuid not null references public.usuarios(id),
  pedido_nome text not null,
  pedido_em timestamptz not null default now(),
  status text not null default 'pendente' check (status in ('pendente', 'comprar', 'transferir', 'recusado')),
  transferir_de smallint references public.filiais(id),
  resposta text,
  respondido_por uuid references public.usuarios(id),
  respondido_nome text,
  respondido_em timestamptz,
  constraint hort_pedidos_unico unique (filial_id, data, produto_id),
  constraint hort_pedidos_transferencia check (status <> 'transferir' or (transferir_de is not null and transferir_de <> filial_id))
);

create table public.hort_envios (
  id bigint generated always as identity primary key,
  filial_id smallint not null references public.filiais(id),
  data date not null,
  enviado_por uuid not null references public.usuarios(id),
  enviado_nome text not null,
  enviado_em timestamptz not null default now(),
  itens_pedido int not null default 0,
  itens_estoque int not null default 0,
  itens_perda int not null default 0
);

create index on public.hort_pedidos (data, status);
create index on public.hort_pedidos (produto_id);
create index on public.hort_pedidos (pedido_por);
create index on public.hort_pedidos (respondido_por);
create index on public.hort_pedidos (transferir_de);
create index on public.hort_envios (filial_id, data);
create index on public.hort_envios (enviado_por);

alter table public.hort_pedidos enable row level security;
alter table public.hort_envios enable row level security;

-- Só leitura direta; gravação é pelas funções abaixo
create policy hort_pedidos_ver on public.hort_pedidos for select to authenticated
  using ((select public.tem_acesso('estoque_hort', 'ver')) and filial_id in (select public.minhas_filiais()));
create policy hort_envios_ver on public.hort_envios for select to authenticated
  using ((select public.tem_acesso('estoque_hort', 'ver')) and filial_id in (select public.minhas_filiais()));

-- Líder envia o dia: grava o pedido (substitui os itens ainda pendentes do dia) e avisa compradores e gestores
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
  where u.status = 'ativo' and u.papel::text in ('comprador', 'gestor') and u.id <> v_eu;

  perform public.registrar_atividade('estoque_hort', 'enviou_dia_hort', p_filial,
    jsonb_build_object('pedidos', v_itens, 'perdas', v_perdas, 'estoque', v_estoque));
  return v_itens;
end;
$$;

-- Comprador responde um item do pedido e o líder é avisado
create or replace function public.hort_responder_pedido(p_id bigint, p_status text, p_transferir_de smallint default null, p_resposta text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_ped public.hort_pedidos;
  v_prod text;
  v_origem text;
  v_txt text;
begin
  if not public.tem_acesso('estoque_hort', 'gerenciar') then
    raise exception 'sem acesso para responder pedidos';
  end if;
  if p_status not in ('pendente', 'comprar', 'transferir', 'recusado') then
    raise exception 'situação inválida';
  end if;
  select * into v_ped from public.hort_pedidos where id = p_id and filial_id in (select public.minhas_filiais());
  if not found then raise exception 'pedido não encontrado'; end if;
  select nome_completo into v_nome from public.usuarios where id = v_eu;

  update public.hort_pedidos set
    status = p_status,
    transferir_de = case when p_status = 'transferir' then p_transferir_de end,
    resposta = nullif(trim(coalesce(p_resposta, '')), ''),
    respondido_por = case when p_status = 'pendente' then null else v_eu end,
    respondido_nome = case when p_status = 'pendente' then null else v_nome end,
    respondido_em = case when p_status = 'pendente' then null else now() end
  where id = p_id;

  if p_status <> 'pendente' and v_ped.pedido_por <> v_eu then
    select coalesce(nome || coalesce(' ' || tipo, ''), '') into v_prod from public.hort_produtos where id = v_ped.produto_id;
    select codigo || ' · ' || nome into v_origem from public.filiais where id = p_transferir_de;
    v_txt := case p_status
      when 'comprar' then 'Vai ser comprado'
      when 'transferir' then 'Vai vir transferido da filial ' || coalesce(v_origem, '')
      else 'Recusado' end;
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (v_ped.pedido_por, 'hort_resposta', 'Pedido HORT: ' || v_prod,
            v_txt || coalesce(' · ' || nullif(trim(coalesce(p_resposta, '')), ''), '') || ' (' || coalesce(v_nome, '') || ')',
            '/area/estoque_hort?filial=' || v_ped.filial_id || '&aba=envio');
  end if;

  perform public.registrar_atividade('estoque_hort', 'respondeu_pedido_hort', v_ped.filial_id,
    jsonb_build_object('pedido', p_id, 'status', p_status, 'transferir_de', p_transferir_de));
end;
$$;

-- Alerta para o gestor: outras filiais que têm o produto pedido em estoque. O gestor decide.
-- "tambem_pediu": aquela filial também pediu o produto no dia. "ja_enviou": se não enviou, o aviso é "ainda não fez o pedido".
create or replace function public.hort_alertas_transferencia(p_data date)
returns table (pedido_id bigint, filial_id smallint, quantidade numeric, tambem_pediu boolean, ja_enviou boolean)
language sql
stable
set search_path = ''
as $$
  select p.id, e.filial_id, e.quantidade,
    exists (select 1 from public.hort_pedidos o where o.filial_id = e.filial_id and o.produto_id = p.produto_id and o.data = p_data),
    exists (select 1 from public.hort_envios v where v.filial_id = e.filial_id and v.data = p_data)
  from public.hort_pedidos p
  join public.hort_estoque_atual(null) e on e.produto_id = p.produto_id and e.filial_id <> p.filial_id and e.quantidade > 0
  where p.data = p_data;
$$;

revoke execute on function public.hort_enviar_dia(smallint, jsonb), public.hort_responder_pedido(bigint, text, smallint, text), public.hort_alertas_transferencia(date) from anon, public;
grant execute on function public.hort_enviar_dia(smallint, jsonb), public.hort_responder_pedido(bigint, text, smallint, text), public.hort_alertas_transferencia(date) to authenticated;
