-- RH (aplicada pelo painel em 17/12/2026):
-- 1) empresa SANTOS E VENDRAMINI LTDA - EPP (0052, CNPJ 28.548.111/0001-56) em rh_empresas (já criada pela importação do RH).
-- 2) rh_colaboradores.lotacao_empresa boolean: colaborador lotado na própria empresa (e não numa loja/CD).
alter table public.rh_colaboradores add column if not exists lotacao_empresa boolean not null default false;
-- 3) rh_importar aceita o tipo 'escala' (setor, turno, dias de trabalho/repouso, entrada, intervalo, saída, domingos).
