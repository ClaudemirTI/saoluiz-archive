-- Estoque TI: valor unitário editável no cadastro do produto.
-- É o mesmo custo médio usado no balanço e nos relatórios: quem gerencia o Patrimônio pode corrigir à mão;
-- as próximas entradas com valor recalculam a média a partir dele.
create or replace function public.ti_produto_trava_qtd() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.quantidade is distinct from old.quantidade and pg_trigger_depth() < 2 then
    new.quantidade := old.quantidade;
  end if;
  if new.custo_medio is distinct from old.custo_medio and pg_trigger_depth() < 2
     and coalesce(current_setting('ti.valor_manual', true), '') <> '1' then
    new.custo_medio := old.custo_medio;
  end if;
  return new;
end $$;

create or replace function public.ti_definir_valor_unitario(p_produto bigint, p_valor numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_antes numeric;
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem permissão'; end if;
  if p_valor is null or p_valor < 0 or p_valor > 10000000 then raise exception 'valor inválido'; end if;
  select custo_medio into v_antes from public.ti_produtos where id = p_produto;
  if not found then raise exception 'produto não encontrado'; end if;
  if v_antes is not distinct from round(p_valor, 4) then return; end if;
  perform set_config('ti.valor_manual', '1', true);
  update public.ti_produtos set custo_medio = round(p_valor, 4) where id = p_produto;
  perform set_config('ti.valor_manual', '', true);
  perform public.registrar_atividade('patrimonio', 'valor_unitario', null, jsonb_build_object('produto', p_produto, 'antes', v_antes, 'depois', round(p_valor, 4)));
end $$;
revoke all on function public.ti_definir_valor_unitario(bigint, numeric) from public, anon;
grant execute on function public.ti_definir_valor_unitario(bigint, numeric) to authenticated;
