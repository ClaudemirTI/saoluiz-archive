-- Leitor de código de barras como peça do equipamento (e reclassifica os leitores lançados como "Outro")
alter table public.ti_componentes drop constraint ti_componentes_tipo_check;
alter table public.ti_componentes add constraint ti_componentes_tipo_check check (tipo in ('memoria', 'armazenamento', 'processador', 'fonte', 'placa_mae', 'rede', 'monitor', 'teclado', 'mouse', 'leitor', 'outro'));
update public.ti_componentes set tipo = 'leitor' where tipo = 'outro' and removido_em is null and excluido_em is null and (marca ilike 'symbol%' or concat_ws(' ', modelo, descricao) ilike '%leitor%');
