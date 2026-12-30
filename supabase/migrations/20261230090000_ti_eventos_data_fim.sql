-- Calendário da TI: evento de vários dias (ex.: trabalho em São Pedro do Ivaí de 05 a 08).
alter table public.ti_eventos add column if not exists data_fim date;
alter table public.ti_eventos drop constraint if exists ti_eventos_data_fim_check;
alter table public.ti_eventos add constraint ti_eventos_data_fim_check check (data_fim is null or data_fim >= data);
comment on column public.ti_eventos.data_fim is 'Último dia do evento quando dura vários dias (null = um dia só). Nas repetições, cada vez dura o mesmo número de dias.';
