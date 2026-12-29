-- Pedido do Claudemir (29/12): toners sem valor = preço de mercado (compatível, unidade, ML/lojas) + 35% de markup.
-- CB435/436/285/287A e CE285-A: ~R$ 39,90 → 53,87 | CF283-A: ~R$ 37,90 → 51,17 | S-MLT104S e cilindro CF219A: ~R$ 59,90 → 80,87
select set_config('ti.valor_manual', '1', true);
update public.ti_produtos set custo_medio = 53.87 where id = 16 and modelo = 'CB435/436/285/287A';
update public.ti_produtos set custo_medio = 53.87 where id = 18 and modelo = 'CE285-A';
update public.ti_produtos set custo_medio = 51.17 where id = 19 and modelo = 'CF283-A';
update public.ti_produtos set custo_medio = 80.87 where id = 21 and modelo = 'S-MLT104S';
update public.ti_produtos set custo_medio = 80.87 where id = 22 and modelo = 'DR CF219A';
select set_config('ti.valor_manual', '', true);
