-- Novo setor pedido pelo Claudemir (28/12/2026)
insert into public.setores (nome, ativo)
select 'Atendimento ao cliente', true
 where not exists (select 1 from public.setores where lower(nome) = 'atendimento ao cliente');
