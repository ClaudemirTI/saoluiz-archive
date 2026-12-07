-- Notificações por usuário (sino). Novo cadastro avisa todos os masters na hora.

create table public.notificacoes (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  tipo text not null,                 -- 'novo_cadastro', ...
  titulo text not null,
  mensagem text,
  link text,                          -- tela que abre ao clicar
  referencia_id uuid,                 -- ex.: o usuário que se cadastrou
  lida boolean not null default false,
  criado_em timestamptz not null default now()
);
create index notificacoes_usuario_idx on public.notificacoes (usuario_id, lida, criado_em desc);
create index notificacoes_referencia_idx on public.notificacoes (referencia_id);

alter table public.notificacoes enable row level security;
revoke all on public.notificacoes from anon;

-- Cada um vê só as próprias notificações (marcar como lida é pelas funções abaixo)
create policy notificacoes_ver on public.notificacoes for select to authenticated
  using (usuario_id = (select auth.uid()));

create or replace function public.marcar_notificacao_lida(p_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes set lida = true
  where id = p_id and usuario_id = (select auth.uid());
$$;

create or replace function public.marcar_todas_lidas()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes set lida = true
  where usuario_id = (select auth.uid()) and not lida;
$$;

revoke all on function public.marcar_notificacao_lida(bigint) from public, anon;
revoke all on function public.marcar_todas_lidas() from public, anon;
grant execute on function public.marcar_notificacao_lida(bigint) to authenticated;
grant execute on function public.marcar_todas_lidas() to authenticated;

-- Novo cadastro pendente: avisa todos os masters ativos
create or replace function public.notificar_novo_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'pendente' then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link, referencia_id)
    select m.id, 'novo_cadastro', 'Novo cadastro aguardando aprovação',
           new.nome_completo, '/config/usuarios', new.id
    from public.usuarios m
    where m.papel = 'master' and m.status = 'ativo' and m.id <> new.id;
  end if;
  return new;
end;
$$;

create trigger notificar_novo_cadastro
after insert on public.usuarios
for each row execute function public.notificar_novo_cadastro();

-- Quando o cadastro é aprovado (ou já entra liberado por convite), o aviso some para todos os masters
create or replace function public.resolver_aviso_cadastro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pendente' and new.status <> 'pendente' then
    update public.notificacoes set lida = true
    where referencia_id = new.id and tipo = 'novo_cadastro' and not lida;
  end if;
  return new;
end;
$$;

create trigger resolver_aviso_cadastro
after update of status on public.usuarios
for each row execute function public.resolver_aviso_cadastro();

revoke all on function public.notificar_novo_cadastro() from public, anon, authenticated;
revoke all on function public.resolver_aviso_cadastro() from public, anon, authenticated;

-- Avisos chegam na hora, sem recarregar a página
alter publication supabase_realtime add table public.notificacoes;
