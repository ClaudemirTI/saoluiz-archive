-- Foto do produto do HORT (opcional). Sem foto, a tela mostra a figura desenhada pelo nome.
alter table public.hort_produtos add column foto_url text;

-- Pasta de fotos: leitura pública (são fotos de produto); só quem gerencia o Estoque HORT envia, troca ou apaga.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hort-fotos', 'hort-fotos', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy hort_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'hort-fotos' and (select public.tem_acesso('estoque_hort', 'gerenciar')));
create policy hort_fotos_trocar on storage.objects for update to authenticated
  using (bucket_id = 'hort-fotos' and (select public.tem_acesso('estoque_hort', 'gerenciar')))
  with check (bucket_id = 'hort-fotos' and (select public.tem_acesso('estoque_hort', 'gerenciar')));
create policy hort_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'hort-fotos' and (select public.tem_acesso('estoque_hort', 'gerenciar')));
