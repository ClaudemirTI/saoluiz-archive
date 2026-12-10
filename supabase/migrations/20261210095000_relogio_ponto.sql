-- Relógio ponto como tipo de equipamento e como categoria de chamado
alter table public.ti_equipamentos drop constraint ti_equipamentos_tipo_check;
alter table public.ti_equipamentos add constraint ti_equipamentos_tipo_check check (tipo = any (array['computador', 'notebook', 'monitor', 'impressora', 'impressora_etiqueta', 'pdv', 'balanca', 'coletor', 'celular', 'tablet', 'camera', 'dvr', 'roteador', 'switch', 'nobreak', 'servidor', 'leitor', 'relogio_ponto', 'outro']));
alter table public.chamados drop constraint chamados_categoria_check;
alter table public.chamados add constraint chamados_categoria_check check (categoria = any (array['computador', 'impressora', 'sistema', 'internet', 'coletor', 'relogio_ponto', 'acesso', 'outro']));
