-- ↩ Desfazer: cada alteração feita por uma pessoa nos cadastros guarda "como estava antes".
-- A unidade de desfazer é a transação (um clique em Salvar = tudo o que ele mudou junto).
create table if not exists public.desfazer_log (
  id bigint generated always as identity primary key,
  txid bigint not null default txid_current(),
  tabela text not null,
  registro text not null,
  operacao text not null check (operacao in ('INSERT', 'UPDATE', 'DELETE')),
  antes jsonb,
  depois jsonb,
  feito_por uuid not null,
  feito_em timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por uuid
);
create index if not exists desfazer_log_quem_idx on public.desfazer_log (feito_por, feito_em desc);
create index if not exists desfazer_log_reg_idx on public.desfazer_log (tabela, registro, id desc);
create index if not exists desfazer_log_tx_idx on public.desfazer_log (txid);
alter table public.desfazer_log enable row level security;
revoke all on public.desfazer_log from anon, authenticated;

create or replace function public.desfazer_registrar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_eu uuid := (select auth.uid()); v_ign text[] := array['atualizado_em'] || coalesce(tg_argv::text[], '{}'::text[]);
  a jsonb; d jsonb; k text; mudou boolean := false;
begin
  if v_eu is null or coalesce(current_setting('app.desfazendo', true), '') = '1' then return null; end if;
  if tg_op = 'UPDATE' then
    a := to_jsonb(old); d := to_jsonb(new);
    for k in select jsonb_object_keys(d) loop
      if not (k = any (v_ign)) and (a -> k) is distinct from (d -> k) then mudou := true; exit; end if;
    end loop;
    if not mudou then return null; end if;
    insert into public.desfazer_log (tabela, registro, operacao, antes, depois, feito_por) values (tg_table_name, d ->> 'id', 'UPDATE', a, d, v_eu);
  elsif tg_op = 'INSERT' then
    insert into public.desfazer_log (tabela, registro, operacao, antes, depois, feito_por) values (tg_table_name, to_jsonb(new) ->> 'id', 'INSERT', null, to_jsonb(new), v_eu);
  else
    insert into public.desfazer_log (tabela, registro, operacao, antes, depois, feito_por) values (tg_table_name, to_jsonb(old) ->> 'id', 'DELETE', to_jsonb(old), null, v_eu);
  end if;
  return null;
end $$;

do $$
declare t text; arg text;
begin
  foreach t in array array['corr_cheques','corr_envios','corr_malotes','corr_notas','filiais','setores','frota_veiculos','frota_motoristas',
    'frota_fornecedores','frota_manutencoes','hort_produtos','hort_fornecedores','rh_colaboradores','rh_empresas','ti_equipamentos','ti_despesas',
    'ti_componentes','ti_tecnicos','ti_classes','ti_eventos','ti_fotos','ti_produtos','ponto_relogios','ponto_pessoas'] loop
    arg := case t when 'ti_produtos' then '''quantidade'', ''custo_medio'''
                  when 'ponto_relogios' then '''ultimo_nsr'', ''arquivo_gerado_em'', ''ultima_coleta'''
                  when 'ponto_pessoas' then '''ultima_batida'', ''ultimo_relogio_id'''
                  else '' end;
    execute format('drop trigger if exists zz_desfazer on public.%I', t);
    execute format('create trigger zz_desfazer after insert or update or delete on public.%I for each row execute function public.desfazer_registrar(%s)', t, arg);
  end loop;
end $$;

-- texto amigável de um valor (troca ids por nomes)
create or replace function public.desfazer_valor(p_campo text, p_v jsonb) returns text
language plpgsql stable security definer set search_path = '' as $$
declare s text := p_v #>> '{}';
begin
  if p_v is null or p_v = 'null'::jsonb then return '—'; end if;
  if p_campo = 'filial_id' then return coalesce((select codigo || ' · ' || nome from public.filiais where id::text = s), s); end if;
  if p_campo = 'setor_id' then return coalesce((select nome from public.setores where id::text = s), s); end if;
  if p_campo in ('ligado_a', 'ligado_anterior', 'equipamento_id') then return coalesce(public.ti_equip_rotulo(s::bigint), s); end if;
  if p_campo in ('terceiro_id', 'tecnico_id') then return coalesce((select coalesce(empresa || ' · ', '') || nome from public.ti_tecnicos where id::text = s), s); end if;
  if jsonb_typeof(p_v) = 'boolean' then return case when s = 'true' then 'sim' else 'não' end; end if;
  return left(s, 80);
end $$;

-- o que a pessoa pode desfazer (master: p_todos = true vê de todos)
create or replace function public.desfazer_lista(p_todos boolean default false, p_limite int default 40)
returns table (txid bigint, feito_em timestamptz, quem text, meu boolean, itens jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v_eu uuid := (select auth.uid()); v_master boolean := public.sou_master();
begin
  if v_eu is null then raise exception 'faça login'; end if;
  return query
  with g as (
    select l.txid, min(l.feito_em) feito_em, min(l.feito_por::text)::uuid feito_por
      from public.desfazer_log l
     where l.desfeito_em is null
       and l.feito_em > now() - case when v_master then interval '30 days' else interval '7 days' end
       and (l.feito_por = v_eu or (p_todos and v_master))
     group by l.txid
     order by min(l.id) desc
     limit greatest(1, least(p_limite, 200))
  )
  select g.txid, g.feito_em, coalesce(u.nome_completo, '—'), g.feito_por = v_eu,
    (select jsonb_agg(jsonb_build_object(
        'tabela', l.tabela, 'registro', l.registro, 'operacao', l.operacao,
        'rotulo', coalesce(coalesce(l.depois, l.antes) ->> 'plaqueta', coalesce(l.depois, l.antes) ->> 'nome', coalesce(l.depois, l.antes) ->> 'titulo',
                           coalesce(l.depois, l.antes) ->> 'placa', coalesce(l.depois, l.antes) ->> 'descricao', coalesce(l.depois, l.antes) ->> 'numero', '#' || l.registro),
        'mudancas', case when l.operacao = 'UPDATE' then (
            select coalesce(jsonb_agg(jsonb_build_object('campo', k, 'antes', public.desfazer_valor(k, l.antes -> k), 'depois', public.desfazer_valor(k, l.depois -> k))), '[]'::jsonb)
              from jsonb_object_keys(l.antes) k
             where k not in ('atualizado_em', 'quantidade', 'custo_medio', 'ultima_batida', 'ultimo_relogio_id', 'ultimo_nsr', 'arquivo_gerado_em', 'ultima_coleta')
               and (l.antes -> k) is distinct from (l.depois -> k)) else '[]'::jsonb end
      ) order by l.id) from public.desfazer_log l where l.txid = g.txid and l.desfeito_em is null)
  from g left join public.usuarios u on u.id = g.feito_por
  order by g.feito_em desc;
end $$;

create or replace function public.desfazer(p_txid bigint) returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_eu uuid := (select auth.uid()); v_master boolean := public.sou_master(); n int := 0; cols text; conf text; v_cur jsonb;
  v_ign text[] := array['atualizado_em', 'quantidade', 'custo_medio', 'ultima_batida', 'ultimo_relogio_id', 'ultimo_nsr', 'arquivo_gerado_em', 'ultima_coleta'];
begin
  if v_eu is null then raise exception 'faça login'; end if;
  if not exists (select 1 from public.desfazer_log where txid = p_txid and desfeito_em is null) then raise exception 'nada para desfazer (já foi desfeito?)'; end if;
  if not v_master and exists (select 1 from public.desfazer_log where txid = p_txid and desfeito_em is null and feito_por <> v_eu) then
    raise exception 'você só pode desfazer o que você mesmo fez';
  end if;
  if exists (select 1 from public.desfazer_log where txid = p_txid and desfeito_em is null
              and feito_em < now() - case when v_master then interval '30 days' else interval '7 days' end) then
    raise exception 'passou do prazo para desfazer';
  end if;
  if exists (select 1 from public.desfazer_log l join public.desfazer_log m
               on m.tabela = l.tabela and m.registro = l.registro and m.id > l.id and m.txid <> l.txid and m.desfeito_em is null
              where l.txid = p_txid and l.desfeito_em is null) then
    raise exception 'esse registro foi alterado de novo depois; desfaça primeiro a alteração mais nova';
  end if;

  perform set_config('app.desfazendo', '1', true);
  perform set_config('ti.motivo', 'Desfeito', true);
  perform set_config('ti.motivo_vinculo', 'desfeito', true);
  for r in select * from public.desfazer_log where txid = p_txid and desfeito_em is null order by id desc loop
    if r.operacao = 'UPDATE' then
      select string_agg(format('%I = x.%I', k, k), ', ') into cols from jsonb_object_keys(r.antes) k
       where not (k = any (v_ign)) and (r.antes -> k) is distinct from (r.depois -> k);
      if cols is not null then
        execute format('select to_jsonb(t) from public.%I t where t.id::text = $1', r.tabela) into v_cur using r.registro;
        if v_cur is null then raise exception 'o registro não existe mais'; end if;
        select string_agg(k, ', ') into conf from jsonb_object_keys(r.antes) k
         where not (k = any (v_ign)) and (r.antes -> k) is distinct from (r.depois -> k) and (v_cur -> k) is distinct from (r.depois -> k);
        if conf is not null then raise exception 'o registro mudou depois (%); não dá para desfazer automaticamente', conf; end if;
        execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) x where t.id::text = $2', r.tabela, cols, r.tabela)
          using r.antes, r.registro;
      end if;
    elsif r.operacao = 'INSERT' then
      -- o histórico automático do equipamento nasce junto com ele; sai junto se o cadastro for desfeito
      if r.tabela = 'ti_equipamentos' then delete from public.ti_movimentacoes where equipamento_id::text = r.registro; end if;
      begin
        execute format('delete from public.%I t where t.id::text = $1', r.tabela) using r.registro;
      exception when foreign_key_violation then
        raise exception 'não dá para desfazer: esse cadastro já tem outros registros ligados (chamado, foto, peça, lançamento…). Desfaça ou exclua esses antes.';
      end;
    else
      execute format('insert into public.%I overriding system value select * from jsonb_populate_record(null::public.%I, $1)', r.tabela, r.tabela) using r.antes;
    end if;
    update public.desfazer_log set desfeito_em = now(), desfeito_por = v_eu where id = r.id;
    n := n + 1;
  end loop;
  perform set_config('app.desfazendo', '', true);
  perform set_config('ti.motivo', '', true);
  perform set_config('ti.motivo_vinculo', '', true);
  return n;
end $$;

revoke all on function public.desfazer_registrar() from public, anon, authenticated;
revoke all on function public.desfazer_valor(text, jsonb) from public, anon, authenticated;
revoke all on function public.desfazer_lista(boolean, int) from public, anon;
revoke all on function public.desfazer(bigint) from public, anon;
grant execute on function public.desfazer_lista(boolean, int) to authenticated, service_role;
grant execute on function public.desfazer(bigint) to authenticated, service_role;
