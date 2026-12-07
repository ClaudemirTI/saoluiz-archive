-- Validação dos lançamentos de estoque e perda: quem gerencia (gestor/comprador) valida.
-- Na tela: "Lançado por Marlene · validado por João" ou "aguardando aprovação".
-- Depois de validado, só quem gerencia pode corrigir ou excluir.
alter table public.hort_contagens add column validado_por uuid references public.usuarios(id), add column validado_nome text, add column validado_em timestamptz;
alter table public.hort_perdas add column validado_por uuid references public.usuarios(id), add column validado_nome text, add column validado_em timestamptz;
create index on public.hort_contagens (validado_por);
create index on public.hort_perdas (validado_por);

-- Lançador só mexe no próprio lançamento do dia que ainda não foi validado
do $$
declare t text;
begin
  foreach t in array array['hort_contagens', 'hort_perdas'] loop
    execute format('drop policy %1$s_upd on public.%1$s; drop policy %1$s_del on public.%1$s;', t);
    execute format($f$
      create policy %1$s_upd on public.%1$s for update to authenticated
        using (filial_id in (select public.minhas_filiais()) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
               or (lancado_por = (select auth.uid()) and lancado_em::date = current_date and validado_por is null and (select public.tem_acesso('estoque_hort', 'lancar')))))
        with check (filial_id in (select public.minhas_filiais()));
      create policy %1$s_del on public.%1$s for delete to authenticated
        using (filial_id in (select public.minhas_filiais()) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
               or (lancado_por = (select auth.uid()) and lancado_em::date = current_date and validado_por is null and (select public.tem_acesso('estoque_hort', 'lancar')))));
    $f$, t);
  end loop;
end $$;

-- Validar (ou desfazer) lançamentos; ao validar, avisa quem lançou
create or replace function public.hort_validar(p_tipo text, p_ids bigint[], p_validar boolean default true)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_n int;
begin
  if not public.tem_acesso('estoque_hort', 'gerenciar') then raise exception 'sem acesso para validar'; end if;
  if p_tipo not in ('estoque', 'perda') then raise exception 'tipo inválido'; end if;
  select nome_completo into v_nome from public.usuarios where id = v_eu;

  if p_tipo = 'estoque' then
    with alt as (
      update public.hort_contagens set
        validado_por = case when p_validar then v_eu end,
        validado_nome = case when p_validar then v_nome end,
        validado_em = case when p_validar then now() end
      where id = any(p_ids) and filial_id in (select public.minhas_filiais())
      returning lancado_por, filial_id, data
    ), avisos as (
      insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
      select distinct a.lancado_por, 'hort_validado', 'Estoque HORT validado',
             'Sua contagem de ' || to_char(a.data, 'DD/MM') || ' foi validada por ' || coalesce(v_nome, ''),
             '/area/estoque_hort?filial=' || a.filial_id || '&aba=lancamentos'
      from alt a where p_validar and a.lancado_por <> v_eu
      returning 1
    )
    select count(*) into v_n from alt;
  else
    with alt as (
      update public.hort_perdas set
        validado_por = case when p_validar then v_eu end,
        validado_nome = case when p_validar then v_nome end,
        validado_em = case when p_validar then now() end
      where id = any(p_ids) and filial_id in (select public.minhas_filiais())
      returning lancado_por, filial_id, data
    ), avisos as (
      insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
      select distinct a.lancado_por, 'hort_validado', 'Perdas HORT validadas',
             'Suas perdas de ' || to_char(a.data, 'DD/MM') || ' foram validadas por ' || coalesce(v_nome, ''),
             '/area/estoque_hort?filial=' || a.filial_id || '&aba=lancamentos'
      from alt a where p_validar and a.lancado_por <> v_eu
      returning 1
    )
    select count(*) into v_n from alt;
  end if;

  perform public.registrar_atividade('estoque_hort', case when p_validar then 'validou_hort' else 'desfez_validacao_hort' end, null,
    jsonb_build_object('tipo', p_tipo, 'itens', v_n));
  return v_n;
end;
$$;
revoke execute on function public.hort_validar(text, bigint[], boolean) from anon, public;
grant execute on function public.hort_validar(text, bigint[], boolean) to authenticated;
