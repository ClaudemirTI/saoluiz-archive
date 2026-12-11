-- Categoria de chamado Balança
alter table public.chamados drop constraint chamados_categoria_check;
alter table public.chamados add constraint chamados_categoria_check check (categoria = any (array['computador', 'impressora', 'sistema', 'internet', 'coletor', 'balanca', 'relogio_ponto', 'acesso', 'outro']));
update public.chamados c set categoria = 'balanca' from public.ti_equipamentos e where e.id = c.equipamento_id and e.tipo = 'balanca' and c.categoria = 'outro';
