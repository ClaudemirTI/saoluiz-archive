-- Ponto: guarda em cada pessoa o relógio e a hora da última batida (para filtrar por loja na tela).
alter table public.ponto_pessoas add column if not exists ultimo_relogio_id smallint references public.ponto_relogios (id) on delete set null;
alter table public.ponto_pessoas add column if not exists ultima_batida timestamptz;
create index if not exists ponto_pessoas_relogio_idx on public.ponto_pessoas (ultimo_relogio_id);

-- grava o que veio de um AFD (usada pela tela e pela coleta automática). Não chamar direto.
create or replace function public.ponto_gravar(p_relogio jsonb, p_pessoas jsonb, p_batidas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_rel smallint; v_novas int; v_total int; v_cnpj text := nullif(p_relogio->>'cnpj', ''); v_ult bigint;
begin
  insert into public.ponto_relogios (numero_serie, cnpj, razao_social, formato, filial_id)
  values (p_relogio->>'numero_serie', v_cnpj, nullif(trim(p_relogio->>'razao_social'), ''), p_relogio->>'formato',
          (select f.id from public.filiais f where regexp_replace(coalesce(f.cnpj, ''), '\D', '', 'g') = v_cnpj limit 1))
  on conflict (numero_serie) do update set cnpj = excluded.cnpj, razao_social = excluded.razao_social, formato = excluded.formato,
    filial_id = coalesce(public.ponto_relogios.filial_id, excluded.filial_id)
  returning id into v_rel;

  -- pessoas com nome (registro de inclusão/alteração do relógio)
  insert into public.ponto_pessoas (tipo, numero, nome_relogio)
  select distinct on (x->>'tipo', x->>'numero') x->>'tipo', x->>'numero', left(nullif(trim(x->>'nome'), ''), 80)
    from jsonb_array_elements(coalesce(p_pessoas, '[]'::jsonb)) x
   where x->>'numero' ~ '^\d{11}$' and x->>'tipo' in ('pis', 'cpf')
  on conflict (tipo, numero) do update set nome_relogio = coalesce(excluded.nome_relogio, public.ponto_pessoas.nome_relogio);

  -- quem bateu e ainda não existe
  insert into public.ponto_pessoas (tipo, numero)
  select distinct x->>'tipo', x->>'numero' from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x
   where x->>'numero' ~ '^\d{11}$' and x->>'tipo' in ('pis', 'cpf')
  on conflict (tipo, numero) do nothing;

  select count(*) into v_total from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb));
  insert into public.ponto_batidas (relogio_id, nsr, momento, pessoa_id)
  select v_rel, (x->>'nsr')::bigint, (x->>'momento')::timestamptz, p.id
    from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x
    join public.ponto_pessoas p on p.tipo = x->>'tipo' and p.numero = x->>'numero'
  on conflict (relogio_id, nsr) do nothing;
  get diagnostics v_novas = row_count;

  -- onde e quando cada pessoa bateu por último (para filtrar por loja)
  update public.ponto_pessoas p set ultimo_relogio_id = v_rel, ultima_batida = m.mx
    from (select x->>'tipo' t, x->>'numero' n, max((x->>'momento')::timestamptz) mx
            from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x group by 1, 2) m
   where p.tipo = m.t and p.numero = m.n and (p.ultima_batida is null or m.mx >= p.ultima_batida);

  select greatest(coalesce((p_relogio->>'ultimo_nsr')::bigint, 0), coalesce(max((x->>'nsr')::bigint), 0)) into v_ult
    from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x;
  update public.ponto_relogios set ultimo_nsr = greatest(ultimo_nsr, v_ult), ultima_coleta = now(),
    arquivo_gerado_em = coalesce(nullif(p_relogio->>'gerado_em', '')::timestamptz, arquivo_gerado_em)
   where id = v_rel;

  perform public.ponto_vincular_auto();
  return jsonb_build_object('relogio_id', v_rel, 'novas', v_novas, 'repetidas', v_total - v_novas);
end $$;
