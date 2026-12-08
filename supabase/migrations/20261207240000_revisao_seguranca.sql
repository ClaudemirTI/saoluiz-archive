-- Revisão geral (07/12/2026): correções de segurança e de data

-- 1) Funções que o visitante sem login (anon) conseguia chamar
revoke execute on function public.definir_setores(uuid, smallint[]) from public, anon;
revoke execute on function public.meus_setores() from public, anon;
revoke execute on function public.pode_ver_chamado(uuid, smallint, smallint) from public, anon;
revoke execute on function public.pode_ver_local(smallint, smallint) from public, anon;
grant execute on function public.definir_setores(uuid, smallint[]) to authenticated;
grant execute on function public.meus_setores() to authenticated;
grant execute on function public.pode_ver_chamado(uuid, smallint, smallint) to authenticated;
grant execute on function public.pode_ver_local(smallint, smallint) to authenticated;

-- 2) Índice repetido
drop index if exists public.chamados_filial_idx;

-- 3) Setores: a política FOR ALL somava com a de leitura; separa em gravar/alterar/apagar
drop policy if exists setores_ger on public.setores;
create policy setores_ins on public.setores for insert to authenticated
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy setores_upd on public.setores for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar')))
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy setores_del on public.setores for delete to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar')));

-- 4) "Hoje" no horário de Brasília (o banco roda em UTC: depois das 21h já era amanhã)
create or replace function public.hoje_br()
returns date language sql stable set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

alter table public.hort_contagens alter column data set default public.hoje_br();
alter table public.hort_perdas    alter column data set default public.hoje_br();
alter table public.hort_entradas  alter column data set default public.hoje_br();
alter table public.hort_pedidos   alter column data set default public.hoje_br();
alter table public.ti_despesas    alter column data set default public.hoje_br();

alter policy hort_entradas_upd on public.hort_entradas
  using ((filial_id in (select public.minhas_filiais())) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
    or (lancado_por = (select auth.uid()) and (lancado_em at time zone 'America/Sao_Paulo')::date = (select public.hoje_br())
        and (select public.tem_acesso('estoque_hort', 'lancar')))));
alter policy hort_contagens_upd on public.hort_contagens
  using ((filial_id in (select public.minhas_filiais())) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
    or (lancado_por = (select auth.uid()) and (lancado_em at time zone 'America/Sao_Paulo')::date = (select public.hoje_br())
        and validado_por is null and (select public.tem_acesso('estoque_hort', 'lancar')))));
alter policy hort_perdas_upd on public.hort_perdas
  using ((filial_id in (select public.minhas_filiais())) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
    or (lancado_por = (select auth.uid()) and (lancado_em at time zone 'America/Sao_Paulo')::date = (select public.hoje_br())
        and validado_por is null and (select public.tem_acesso('estoque_hort', 'lancar')))));

-- 5) Lançador de NF só lança perdas no HORT (antes a trava era só na tela)
create or replace function public.hort_barrar_lancador_nf()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.usuarios u where u.id = (select auth.uid()) and u.papel::text = 'lancador_nf') then
    raise exception 'Lançador de NF só pode lançar perdas no HORT';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public.hort_barrar_lancador_nf() from public, anon, authenticated;

create trigger hort_contagens_lancador_nf before insert or update on public.hort_contagens
  for each row execute function public.hort_barrar_lancador_nf();
create trigger hort_pedidos_lancador_nf before insert or update or delete on public.hort_pedidos
  for each row execute function public.hort_barrar_lancador_nf();
