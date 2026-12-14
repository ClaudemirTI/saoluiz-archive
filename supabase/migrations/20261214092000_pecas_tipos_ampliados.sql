-- "O que tem nele": tipos de peça livres (validados no app); novos: Nobreak, MikroTik, Filtro de linha e todos os tipos de equipamento
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid='public.ti_componentes'::regclass and contype='c' and pg_get_constraintdef(oid) like '%memoria%';
  execute format('alter table public.ti_componentes drop constraint %I', c);
end $$;
alter table public.ti_componentes add constraint ti_componentes_tipo_check check (tipo ~ '^[a-z_]{2,30}$');
-- Equipamento: tipos MikroTik e Filtro de linha
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid='public.ti_equipamentos'::regclass and contype='c' and pg_get_constraintdef(oid) like '%nobreak%';
  execute format('alter table public.ti_equipamentos drop constraint %I', c);
end $$;
alter table public.ti_equipamentos add constraint ti_equipamentos_tipo_check check (tipo = any (array['computador','notebook','monitor','impressora','impressora_etiqueta','pdv','balanca','coletor','celular','tablet','camera','dvr','roteador','switch','nobreak','mikrotik','filtro_linha','servidor','leitor','relogio_ponto','outro']));
