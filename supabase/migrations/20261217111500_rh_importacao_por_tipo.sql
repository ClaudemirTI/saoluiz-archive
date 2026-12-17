-- RH: planilhas separadas (cargos e salários, CPF, CTPS, admissão). Aplicada pelo painel.
alter table public.rh_colaboradores alter column cpf drop not null;
alter table public.rh_colaboradores drop constraint if exists rh_colaboradores_cpf_check;
alter table public.rh_colaboradores add constraint rh_colaboradores_cpf_check check (cpf is null or cpf ~ '^\d{11}$');
alter table public.rh_colaboradores add column if not exists matricula text unique;
-- Função rh_importar(p_tipo, p_linhas): só RH/master; linha com id atualiza só os campos do tipo; sem id cria o colaborador.
