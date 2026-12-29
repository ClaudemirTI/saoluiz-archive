-- Ordem manual dos equipamentos dentro do setor (arrastar na lista do patrimônio)
alter table public.ti_equipamentos add column if not exists ordem integer;
create or replace function public.ti_ordenar_equipamentos(p_ids bigint[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  update public.ti_equipamentos e set ordem = x.pos
    from unnest(p_ids) with ordinality as x(id, pos)
   where e.id = x.id and e.ordem is distinct from x.pos;
end $$;
revoke all on function public.ti_ordenar_equipamentos(bigint[]) from public, anon;
grant execute on function public.ti_ordenar_equipamentos(bigint[]) to authenticated, service_role;
-- mudar só a ordem não entra no "Desfazer"
drop trigger if exists zz_desfazer on public.ti_equipamentos;
create trigger zz_desfazer after insert or update or delete on public.ti_equipamentos
  for each row execute function public.desfazer_registrar('ordem');
