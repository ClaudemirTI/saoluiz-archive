-- Saída de produto sem valor cadastrado fica com valor "em aberto" (null): o gasto usa o valor unitário quando for cadastrado.
create or replace function public.ti_mov_valor_saida()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tipo = 'saida' and new.valor_unit is null then
    select nullif(custo_medio, 0) into new.valor_unit from public.ti_produtos where id = new.produto_id;
  end if;
  return new;
end $$;

-- Pedido do Claudemir (24/12): toner W-1105A = R$ 59,90, e valorizar as saídas dos chamados #5 e #6.
-- O #4 fica com o item em R$ 0, pois os R$ 59,90 já foram lançados como despesa de suprimento ao finalizar.
select set_config('ti.valor_manual', '1', true);
update public.ti_produtos set custo_medio = 59.90 where id = 20 and modelo = 'W-1105A C/CHIP';
select set_config('ti.valor_manual', '', true);
update public.ti_produto_movs set valor_unit = 59.90 where id in (30, 31) and produto_id = 20 and tipo = 'saida' and coalesce(valor_unit, 0) = 0;
update public.ti_produto_movs m set valor_unit = null where m.tipo = 'saida' and m.valor_unit = 0 and m.chamado_id is distinct from 4;
