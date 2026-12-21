-- Gastos da TI por loja e mês (painel de chamados):
--  • serviços: despesas dos equipamentos (consertos, peças compradas…) pela loja do equipamento,
--    mais o valor de chamados finalizados sem equipamento (pela loja do chamado);
--  • produtos: saídas do Estoque TI com loja (produtos usados nos chamados) × valor unitário.
-- Daqui pra frente a saída guarda o valor unitário do momento.
create or replace function public.ti_mov_valor_saida() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tipo = 'saida' and new.valor_unit is null then
    select custo_medio into new.valor_unit from public.ti_produtos where id = new.produto_id;
  end if;
  return new;
end $$;
drop trigger if exists ti_produto_movs_a_valor on public.ti_produto_movs;
create trigger ti_produto_movs_a_valor before insert on public.ti_produto_movs for each row execute function public.ti_mov_valor_saida();

create or replace function public.ti_gastos(p_ano integer) returns table (filial_id smallint, mes integer, servicos numeric, produtos numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.tem_acesso('ti', 'gerenciar') or public.tem_acesso('patrimonio', 'ver')) then raise exception 'sem permissão'; end if;
  return query
  with g as (
    select e.filial_id f, extract(month from d.data)::int m, d.valor s, 0::numeric p
      from public.ti_despesas d join public.ti_equipamentos e on e.id = d.equipamento_id
     where extract(year from d.data) = p_ano
    union all
    select c.filial_id, extract(month from coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo')::int, c.custo, 0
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
revoke all on function public.ti_gastos(integer) from public, anon;
grant execute on function public.ti_gastos(integer) to authenticated;
