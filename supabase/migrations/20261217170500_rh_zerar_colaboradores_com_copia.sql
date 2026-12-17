-- 17/12/2026: colaboradores zerados a pedido do Claudemir (treinamento da Karem no RH).
-- Cópia dos 55 registros guardada em rh_colaboradores_copia_20261217 (sem acesso pelo app).
create table if not exists public.rh_colaboradores_copia_20261217 as table public.rh_colaboradores;
alter table public.rh_colaboradores_copia_20261217 enable row level security;
revoke all on public.rh_colaboradores_copia_20261217 from anon, authenticated;
delete from public.rh_colaboradores;
alter table public.rh_colaboradores alter column id restart with 1; -- tabela vazia: seguro
