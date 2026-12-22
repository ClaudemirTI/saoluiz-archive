-- Despesa do equipamento pode ser "suprimento" (toner, cartucho, papel…), separado de manutenção
alter table public.ti_despesas drop constraint ti_despesas_tipo_check;
alter table public.ti_despesas add constraint ti_despesas_tipo_check check (tipo = any (array['peca','servico','suprimento','outro']));
