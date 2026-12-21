-- Detalhe dos gastos da TI (o "ver detalhes" de cada loja no painel de chamados): cada despesa, conserto e produto usado.
create or replace function public.ti_gastos_detalhe(p_ano integer, p_mes integer default null)
returns table (filial_id smallint, data date, tipo text, descricao text, chamado_id bigint, valor numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.tem_acesso('ti', 'gerenciar') or public.tem_acesso('patrimonio', 'ver')) then raise exception 'sem permissão'; end if;
  return query
  select * from (
    select e.filial_id, d.data, 'servico'::text,
           coalesce(d.descricao, d.tipo) || ' · ' || e.plaqueta || coalesce(' ' || e.marca, '') || coalesce(' ' || e.modelo, '') || coalesce(' · ' || d.fornecedor, ''),
           d.chamado_id, d.valor
      from public.ti_despesas d join public.ti_equipamentos e on e.id = d.equipamento_id
     where extract(year from d.data) = p_ano and (p_mes is null or extract(month from d.data) = p_mes)
    union all
    select c.filial_id, (coalesce(c.resolvido_em, c.atualizado_em) at time zone 'America/Sao_Paulo')::date, 'servico',
           'Conserto · ' || c.titulo || coalesce(' · ' || c.nf_fornecedor, ''), c.id, c.custo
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
revoke all on function public.ti_gastos_detalhe(integer, integer) from public, anon;
grant execute on function public.ti_gastos_detalhe(integer, integer) to authenticated;
