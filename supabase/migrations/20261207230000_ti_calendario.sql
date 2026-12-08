-- Calendário da equipe de TI: preventivas (com repetição) e eventos.
create table public.ti_eventos (
  id bigint generated always as identity primary key,
  titulo text not null check (length(trim(titulo)) >= 2),
  descricao text,
  tipo text not null default 'evento' check (tipo in ('preventiva', 'evento', 'visita', 'compra', 'outro')),
  data date not null,
  hora time,
  repeticao text not null default 'nenhuma' check (repeticao in ('nenhuma', 'semanal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual')),
  ate date,
  equipamento_id bigint references public.ti_equipamentos(id),
  filial_id smallint references public.filiais(id),
  responsavel_id uuid references public.usuarios(id),
  ativo boolean not null default true,
  criado_por uuid not null default auth.uid() references public.usuarios(id),
  criado_em timestamptz not null default now()
);
create index on public.ti_eventos (data);
create index on public.ti_eventos (equipamento_id);
create index on public.ti_eventos (filial_id);
create index on public.ti_eventos (responsavel_id);
create index on public.ti_eventos (criado_por);

-- Cada ocorrência feita (para eventos que se repetem, uma linha por data)
create table public.ti_eventos_feitos (
  evento_id bigint not null references public.ti_eventos(id) on delete cascade,
  data date not null,
  feito_por uuid not null default auth.uid() references public.usuarios(id),
  feito_nome text,
  feito_em timestamptz not null default now(),
  observacao text,
  primary key (evento_id, data)
);
create index on public.ti_eventos_feitos (feito_por);

alter table public.ti_eventos enable row level security;
alter table public.ti_eventos_feitos enable row level security;
create policy ti_eventos_equipe on public.ti_eventos for all to authenticated
  using ((select public.tem_acesso('ti', 'gerenciar'))) with check ((select public.tem_acesso('ti', 'gerenciar')));
create policy ti_eventos_feitos_equipe on public.ti_eventos_feitos for all to authenticated
  using ((select public.tem_acesso('ti', 'gerenciar'))) with check ((select public.tem_acesso('ti', 'gerenciar')));

create or replace function public.ti_nome_feito()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select nome_completo into new.feito_nome from public.usuarios where id = new.feito_por;
  return new;
end;
$$;
revoke execute on function public.ti_nome_feito() from anon, authenticated, public;
create trigger ti_eventos_feitos_nome before insert on public.ti_eventos_feitos for each row execute function public.ti_nome_feito();
