-- Fotos da TI: produto do Estoque TI, equipamento (ficha) e chamado (fica também na ficha do equipamento)
-- Pasta privada e permanente: ninguém apaga pelo sistema.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ti-fotos', 'ti-fotos', false, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy ti_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'ti-fotos' and ((select public.tem_acesso('patrimonio', 'ver')) or (select public.tem_acesso('ti', 'lancar'))));
create policy ti_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'ti-fotos' and ((select public.tem_acesso('patrimonio', 'gerenciar')) or (select public.tem_acesso('ti', 'lancar'))));

alter table public.ti_produtos add column foto_path text;

create table public.ti_fotos (
  id bigint generated always as identity primary key,
  path text not null,
  equipamento_id bigint references public.ti_equipamentos(id),
  chamado_id bigint references public.chamados(id),
  legenda text,
  enviado_por uuid not null default auth.uid() references public.usuarios(id),
  enviado_em timestamptz not null default now(),
  check (equipamento_id is not null or chamado_id is not null)
);
create index on public.ti_fotos (equipamento_id, enviado_em desc);
create index on public.ti_fotos (chamado_id);
create index on public.ti_fotos (enviado_por);
alter table public.ti_fotos enable row level security;

-- vê: quem vê o equipamento (RLS de ti_equipamentos) ou o chamado
create policy ti_fotos_tab_ver on public.ti_fotos for select to authenticated
  using ((equipamento_id is not null and exists (select 1 from public.ti_equipamentos e where e.id = equipamento_id))
      or (chamado_id is not null and exists (select 1 from public.chamados c where c.id = chamado_id)));
-- envia: quem gerencia o patrimônio, ou quem vê o chamado (foto do chamado)
create policy ti_fotos_tab_ins on public.ti_fotos for insert to authenticated
  with check (enviado_por = (select auth.uid())
    and ((select public.tem_acesso('patrimonio', 'gerenciar'))
      or (chamado_id is not null and exists (select 1 from public.chamados c where c.id = chamado_id))));

-- foto do chamado vai junto para a ficha do equipamento do chamado
create or replace function public.ti_foto_liga_equipamento()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.chamado_id is not null and new.equipamento_id is null then
    select c.equipamento_id into new.equipamento_id from public.chamados c where c.id = new.chamado_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.ti_foto_liga_equipamento() from public, anon, authenticated;
create trigger ti_fotos_liga_equipamento before insert on public.ti_fotos
  for each row execute function public.ti_foto_liga_equipamento();
