-- Pedido do Claudemir (29/12): toner BYQUALY BQ-283A = R$ 59,90; saída do chamado #10 valorizada.
select set_config('ti.valor_manual', '1', true);
update public.ti_produtos set custo_medio = 59.90 where id = 17 and modelo = 'BQ-283A';
select set_config('ti.valor_manual', '', true);
update public.ti_produto_movs set valor_unit = 59.90 where id = 48 and chamado_id = 10 and produto_id = 17;
