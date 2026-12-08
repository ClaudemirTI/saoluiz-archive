-- Auditoria: nada some de verdade.
-- 1) Toda exclusão de estoque, perda ou pedido guarda uma cópia completa (com a foto) em hort_auditoria.
-- 2) As fotos de perda não podem mais ser apagadas por ninguém pelo sistema.
create table public.hort_auditoria (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('estoque', 'perda', 'pedido')),
  registro_id bigint not null,
  filial_id smallint not null references public.filiais(id),
  data date not null,
  produto_id bigint references public.hort_produtos(id),
  quantidade numeric(12,3),
  foto_path text,
  dados jsonb not null,
  excluido_por uuid references public.usuarios(id),
  excluido_nome text,
  excluido_em timestamptz not null default now(),
  motivo text
);
create index on public.hort_auditoria (filial_id, excluido_em desc);
create index on public.hort_auditoria (produto_id);
create index on public.hort_auditoria (excluido_por);
alter table public.hort_auditoria enable row level security;
create policy hort_auditoria_ver on public.hort_auditoria for select to authenticated
  using ((select public.tem_acesso('estoque_hort', 'ver')) and filial_id in (select public.minhas_filiais()));

create or replace function public.hort_guardar_exclusao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_tipo text := case tg_table_name when 'hort_contagens' then 'estoque' when 'hort_perdas' then 'perda' else 'pedido' end;
  v_dados jsonb := to_jsonb(old);
  v_motivo text;
begin
  -- se veio de um pedido de exclusão aprovado, guarda o motivo
  select e.motivo into v_motivo from public.hort_exclusoes e
  where e.tipo = v_tipo and e.registro_id = old.id and e.status = 'pendente' limit 1;
  insert into public.hort_auditoria (tipo, registro_id, filial_id, data, produto_id, quantidade, foto_path, dados, excluido_por, excluido_nome, motivo)
  values (v_tipo, old.id, old.filial_id, old.data, old.produto_id, old.quantidade, v_dados->>'foto_path', v_dados, v_eu,
          (select nome_completo from public.usuarios where id = v_eu), v_motivo);
  return old;
end;
$$;
revoke execute on function public.hort_guardar_exclusao() from anon, authenticated, public;

create trigger hort_contagens_auditoria before delete on public.hort_contagens for each row execute function public.hort_guardar_exclusao();
create trigger hort_perdas_auditoria before delete on public.hort_perdas for each row execute function public.hort_guardar_exclusao();
create trigger hort_pedidos_auditoria before delete on public.hort_pedidos for each row execute function public.hort_guardar_exclusao();

-- Fotos de perda ficam guardadas para sempre
drop policy hort_perdas_fotos_apagar on storage.objects;
