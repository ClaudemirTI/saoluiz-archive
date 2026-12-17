-- RH: cadastro de colaboradores (aplicada pelo painel em 17/12/2026).
alter table public.filiais add column if not exists endereco text;
-- Tabela rh_colaboradores: nome, cpf (único, 11 dígitos), ctps, admissao, cargo, setor, salario, filial_id,
-- horário inicial (turno, dias_trabalho, dias_repouso, entrada, intervalo_inicio/fim, saida, domingo_inicio/fim), ativo,
-- atualizado_em/atualizado_por (gatilho). RLS: tudo só para tem_acesso('rh','gerenciar') (RH e master).
