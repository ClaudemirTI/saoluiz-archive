-- Dados cadastrais das filiais (enviados por Claudemir em 17/12/2026). Aplicada pelo painel.
alter table public.filiais add column if not exists inscricao_estadual text, add column if not exists inscricao_municipal text, add column if not exists telefone text, add column if not exists email text;
-- CNPJ (78.455.607/0001-53 a /0010-44), endereço, IE, IM, telefone e e-mail das 8 filiais preenchidos por UPDATE.
