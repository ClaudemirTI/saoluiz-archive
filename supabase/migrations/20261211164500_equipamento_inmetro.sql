-- Balanças: selo/etiqueta do INMETRO e validade da verificação
alter table public.ti_equipamentos add column inmetro_selo text, add column inmetro_validade date;
