-- Foto da perda: o líder tira a foto ao lançar; o gestor vê junto do lançamento.
-- Pasta privada: só quem tem acesso ao Estoque HORT vê (por link temporário).
alter table public.hort_perdas add column foto_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hort-perdas', 'hort-perdas', false, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy hort_perdas_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'hort-perdas' and (select public.tem_acesso('estoque_hort', 'ver')));
create policy hort_perdas_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'hort-perdas' and (select public.tem_acesso('estoque_hort', 'lancar')));
create policy hort_perdas_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'hort-perdas' and (select public.tem_acesso('estoque_hort', 'gerenciar')));
