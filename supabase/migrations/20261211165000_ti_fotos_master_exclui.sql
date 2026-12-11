-- Master pode excluir foto da TI (registro e arquivo)
create policy ti_fotos_tab_excluir on public.ti_fotos for delete to authenticated using ((select public.sou_master()));
create policy ti_fotos_excluir on storage.objects for delete to authenticated using (bucket_id = 'ti-fotos' and (select public.sou_master()));
