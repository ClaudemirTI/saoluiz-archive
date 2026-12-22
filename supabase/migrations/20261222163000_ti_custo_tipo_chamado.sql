-- Ao finalizar o chamado, o valor informado tem tipo: serviço, peça ou suprimento (toner, cartucho…).
-- Antes ia sempre como "serviço" e o toner caía em manutenção.
alter table public.chamados add column if not exists custo_tipo text
  check (custo_tipo is null or custo_tipo in ('servico', 'peca', 'suprimento'));

drop function if exists public.finalizar_chamado(bigint, text, numeric, text, text, text);
create function public.finalizar_chamado(p_id bigint, p_solucao text, p_valor numeric default null, p_fornecedor text default null,
  p_nota text default null, p_anexo text default null, p_tipo text default 'servico')
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.chamados;
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_txt text;
  v_tipo text := coalesce(nullif(trim(p_tipo), ''), 'servico');
begin
  if not public.tem_acesso('ti', 'gerenciar') then raise exception 'apenas a equipe de TI finaliza chamados'; end if;
  select * into c from public.chamados where id = p_id;
  if not found then raise exception 'chamado não encontrado'; end if;
  if c.status in ('resolvido', 'cancelado') then raise exception 'chamado já encerrado'; end if;
  if length(trim(coalesce(p_solucao, ''))) < 3 then raise exception 'descreva o que foi feito'; end if;
  if p_valor is not null and p_valor < 0 then raise exception 'valor inválido'; end if;
  if v_tipo not in ('servico', 'peca', 'suprimento') then raise exception 'tipo do gasto inválido'; end if;
  if p_anexo is not null and p_anexo not like 'chamados/' || p_id || '/%' then raise exception 'anexo inválido'; end if;

  select nome_completo into v_nome from public.usuarios where id = v_eu;
  update public.chamados set solucao = trim(p_solucao), custo = nullif(p_valor, 0),
    custo_tipo = case when coalesce(p_valor, 0) > 0 then v_tipo end, nf_numero = nullif(trim(p_nota), ''),
    nf_fornecedor = nullif(trim(p_fornecedor), ''), nf_path = p_anexo where id = p_id;

  -- o valor vira despesa do equipamento, com o tipo escolhido (suprimento não conta como manutenção)
  if coalesce(p_valor, 0) > 0 and c.equipamento_id is not null then
    insert into public.ti_despesas (equipamento_id, chamado_id, tipo, descricao, valor, fornecedor, nota, lancado_nome, anexo_path)
    values (c.equipamento_id, p_id, v_tipo,
            left(case v_tipo when 'suprimento' then 'Suprimento' when 'peca' then 'Peça' else 'Conserto' end || ' · chamado #' || p_id || ': ' || trim(p_solucao), 300),
            p_valor, nullif(trim(p_fornecedor), ''), nullif(trim(p_nota), ''), v_nome, p_anexo);
  end if;

  v_txt := '✅ Chamado finalizado: ' || trim(p_solucao)
    || case when coalesce(p_valor, 0) > 0 then ' · Valor (' || case v_tipo when 'suprimento' then 'suprimento' when 'peca' then 'peça' else 'serviço' end
         || '): R$ ' || translate(to_char(p_valor, 'FM999G999G990D00'), ',.', '.,') else '' end
    || case when nullif(trim(p_nota), '') is not null then ' · NF ' || trim(p_nota) else '' end
    || case when nullif(trim(p_fornecedor), '') is not null then ' (' || trim(p_fornecedor) || ')' else '' end;
  insert into public.chamado_mensagens (chamado_id, autor_id, texto) values (p_id, v_eu, v_txt);

  perform public.atualizar_chamado(p_id, 'resolvido', null, null);
end $$;
revoke all on function public.finalizar_chamado(bigint, text, numeric, text, text, text, text) from public, anon;
grant execute on function public.finalizar_chamado(bigint, text, numeric, text, text, text, text) to authenticated, service_role;

-- Gasto por loja: despesa de peça/suprimento entra como "produtos", só serviço fica em "serviços"
create or replace function public.ti_gastos(p_ano integer)
returns table(filial_id smallint, mes integer, servicos numeric, produtos numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.tem_acesso('ti', 'gerenciar') or public.tem_acesso('patrimonio', 'ver')) then raise exception 'sem permissão'; end if;
  return query
  with g as (
    select e.filial_id f, extract(month from d.data)::int m,
           case when d.tipo in ('peca', 'suprimento') then 0 else d.valor end s,
           case when d.tipo in ('peca', 'suprimento') then d.valor else 0 end p
      from public.ti_despesas d join public.ti_equipamentos e on e.id = d.equipamento_id
     where extract(year from d.data) = p_ano
    union all
    select c.filial_id, extract(month from coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo')::int,
           case when c.custo_tipo in ('peca', 'suprimento') then 0 else c.custo end,
           case when c.custo_tipo in ('peca', 'suprimento') then c.custo else 0 end
      from public.chamados c
     where c.custo > 0 and extract(year from coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo') = p_ano
       and not exists (select 1 from public.ti_despesas d where d.chamado_id = c.id)
    union all
    select m.filial_id, extract(month from m.lancado_em at time zone 'America/Sao_Paulo')::int, 0, m.quantidade * coalesce(m.valor_unit, p.custo_medio, 0)
      from public.ti_produto_movs m join public.ti_produtos p on p.id = m.produto_id
     where m.tipo = 'saida' and m.filial_id is not null and extract(year from m.lancado_em at time zone 'America/Sao_Paulo') = p_ano
  )
  select g.f::smallint, g.m, round(sum(g.s), 2), round(sum(g.p), 2) from g group by g.f, g.m order by g.m, g.f;
end $$;

create or replace function public.ti_gastos_detalhe(p_ano integer, p_mes integer default null)
returns table(filial_id smallint, data date, tipo text, descricao text, chamado_id bigint, valor numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.tem_acesso('ti', 'gerenciar') or public.tem_acesso('patrimonio', 'ver')) then raise exception 'sem permissão'; end if;
  return query
  select * from (
    select e.filial_id, d.data, case when d.tipo in ('peca', 'suprimento') then 'produto' else 'servico' end,
           coalesce(d.descricao, d.tipo) || ' · ' || e.plaqueta || coalesce(' ' || e.marca, '') || coalesce(' ' || e.modelo, '') || coalesce(' · ' || d.fornecedor, ''),
           d.chamado_id, d.valor
      from public.ti_despesas d join public.ti_equipamentos e on e.id = d.equipamento_id
     where extract(year from d.data) = p_ano and (p_mes is null or extract(month from d.data) = p_mes)
    union all
    select c.filial_id, (coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo')::date,
           case when c.custo_tipo in ('peca', 'suprimento') then 'produto' else 'servico' end,
           case c.custo_tipo when 'suprimento' then 'Suprimento · ' when 'peca' then 'Peça · ' else 'Conserto · ' end || c.titulo || coalesce(' · ' || c.nf_fornecedor, ''), c.id, c.custo
      from public.chamados c
     where c.custo > 0 and not exists (select 1 from public.ti_despesas d where d.chamado_id = c.id)
       and extract(year from coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo') = p_ano
       and (p_mes is null or extract(month from coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo') = p_mes)
    union all
    select m.filial_id, (m.lancado_em at time zone 'America/Sao_Paulo')::date, 'produto',
           replace(rtrim(rtrim(m.quantidade::text, '0'), '.'), '.', ',') || ' ' || p.unidade || ' · ' || p.nome || coalesce(' · ' || nullif(concat_ws(' ', p.marca, p.modelo), ''), ''),
           m.chamado_id, round(m.quantidade * coalesce(m.valor_unit, p.custo_medio, 0), 2)
      from public.ti_produto_movs m join public.ti_produtos p on p.id = m.produto_id
     where m.tipo = 'saida' and m.filial_id is not null
       and extract(year from m.lancado_em at time zone 'America/Sao_Paulo') = p_ano
       and (p_mes is null or extract(month from m.lancado_em at time zone 'America/Sao_Paulo') = p_mes)
  ) x order by 2 desc, 6 desc;
end $$;

-- Correção pedida: chamado #4 (troca do toner W1105a, recebimento loja 18) era suprimento, não serviço
update public.ti_despesas set tipo = 'suprimento', descricao = replace(descricao, 'Conserto · ', 'Suprimento · ')
 where id = 3 and chamado_id = 4 and tipo = 'servico';
update public.chamados set custo_tipo = 'suprimento' where id = 4 and custo > 0;
