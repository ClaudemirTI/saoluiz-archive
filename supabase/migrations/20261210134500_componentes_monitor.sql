-- Monitor como peça do equipamento
alter table public.ti_componentes drop constraint ti_componentes_tipo_check;
alter table public.ti_componentes add constraint ti_componentes_tipo_check check (tipo in ('memoria', 'armazenamento', 'processador', 'fonte', 'placa_mae', 'rede', 'monitor', 'teclado', 'mouse', 'outro'));
