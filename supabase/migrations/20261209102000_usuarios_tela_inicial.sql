-- Tela que abre logo depois do login (definida pelo master; vazio = Início)
alter table public.usuarios add column tela_inicial text;
