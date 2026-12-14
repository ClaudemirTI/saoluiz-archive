-- Tipo de equipamento Rack de rede
alter table public.ti_equipamentos drop constraint ti_equipamentos_tipo_check;
alter table public.ti_equipamentos add constraint ti_equipamentos_tipo_check check (tipo = any (array['computador','notebook','monitor','impressora','impressora_etiqueta','pdv','balanca','coletor','celular','tablet','camera','dvr','roteador','switch','rack','nobreak','mikrotik','filtro_linha','servidor','leitor','relogio_ponto','outro']));
