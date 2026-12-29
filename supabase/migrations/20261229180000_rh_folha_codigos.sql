-- Código da empresa na folha (ex.: 0004) → loja. Usado no relatório "Funcionários por setor - GERAL",
-- em que cada linha começa com o código da empresa. O RH confere e ajusta na tela de importação.
create table if not exists public.rh_folha_codigos (
  codigo text primary key check (codigo ~ '^\d{4}$'),
  filial_id smallint references public.filiais(id) on delete set null,
  atualizado_em timestamptz not null default now()
);
alter table public.rh_folha_codigos enable row level security;
drop policy if exists rh_folha_codigos_ver on public.rh_folha_codigos;
create policy rh_folha_codigos_ver on public.rh_folha_codigos for select to authenticated
  using ((select public.tem_acesso('rh', 'ver')));

create or replace function public.rh_salvar_codigos_folha(p_codigos jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if not public.tem_acesso('rh', 'gerenciar') then raise exception 'sem permissão'; end if;
  for k in select jsonb_object_keys(p_codigos) loop
    if k !~ '^\d{4}$' then continue; end if;
    insert into public.rh_folha_codigos (codigo, filial_id) values (k, nullif(p_codigos->>k, '')::smallint)
    on conflict (codigo) do update set filial_id = excluded.filial_id, atualizado_em = now();
  end loop;
end $$;
revoke all on function public.rh_salvar_codigos_folha(jsonb) from public, anon;
grant execute on function public.rh_salvar_codigos_folha(jsonb) to authenticated;

-- códigos já conhecidos pelos relatórios: 0005 = 66 (CNPJ no cabeçalho do relatório de Campo Mourão);
-- os demais pela matrícula e nome de quem já está no cadastro (a contagem bate com cada loja)
insert into public.rh_folha_codigos (codigo, filial_id)
select v.codigo, f.id from (values ('0001','01'), ('0003','64'), ('0004','10'), ('0005','66'), ('0007','44'), ('0008','77'), ('0052','63')) v(codigo, loja)
join public.filiais f on f.codigo = v.loja
on conflict (codigo) do nothing;
