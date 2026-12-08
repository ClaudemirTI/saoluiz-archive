-- App "Entrada de NF" (dentro do Hortifruti), perfil Lançador de NF, notas, fornecedores e vínculos de produto.
insert into public.aplicacoes (id, nome, grupo, ordem) values ('entrada_nf', 'Entrada de NF', 'Operação', 13)
on conflict (id) do nothing;

create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'        then '{"loja":"gerenciar","hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar"}'
    when 'diretor'       then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar"}'
    when 'gestor'        then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar"}'
    when 'financeiro'    then '{"hortifruti":"ver","estoque_hort":"ver","entrada_nf":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar"}'
    when 'contabilidade' then '{"estoque_hort":"ver","entrada_nf":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'controladoria' then '{"estoque_hort":"ver","entrada_nf":"ver","hortifruti":"ver","recebimento":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'gerente_loja'  then '{"loja":"gerenciar","hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar"}'
    when 'rh'            then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'            then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'            then '{"ti":"gerenciar"}'
    when 'comprador'     then '{"hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'    then '{"estoque_hort":"lancar"}'
    when 'lancador_nf'   then '{"estoque_hort":"lancar","entrada_nf":"lancar"}'
    when 'conferente'    then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;

-- Lançador de NF enxerga todas as filiais
create or replace function public.minhas_filiais()
returns setof smallint
language sql
stable
security definer
set search_path = ''
as $$
  select f.id from public.filiais f
  where public.meu_papel()::text in ('master', 'diretor', 'gestor', 'comprador', 'financeiro', 'contabilidade', 'controladoria', 'lancador_nf')
  union
  select uf.filial_id from public.usuario_filiais uf
  where uf.usuario_id = (select auth.uid()) and public.sou_ativo();
$$;

create table public.hort_fornecedores (
  id bigint generated always as identity primary key,
  documento text not null unique check (documento ~ '^[0-9A-Z]{11,14}$'),
  nome text not null,
  tipo text not null default 'empresa' check (tipo in ('empresa', 'produtor')),
  inscricao text,
  criado_em timestamptz not null default now()
);

create table public.hort_notas (
  id bigint generated always as identity primary key,
  filial_id smallint not null references public.filiais(id),
  fornecedor_id bigint not null references public.hort_fornecedores(id),
  origem text not null check (origem in ('xml', 'manual')),
  chave text unique check (chave is null or chave ~ '^[0-9]{44}$'),
  numero text not null,
  serie text,
  emissao date not null,
  entrada date not null,
  valor_total numeric(14,2) not null default 0,
  arquivo_path text,
  observacao text,
  lancado_por uuid not null references public.usuarios(id),
  lancado_nome text not null,
  lancado_em timestamptz not null default now()
);
create unique index hort_notas_manual_unica on public.hort_notas (fornecedor_id, numero, coalesce(serie, '')) where origem = 'manual';
create index on public.hort_notas (filial_id, entrada desc);
create index on public.hort_notas (fornecedor_id);
create index on public.hort_notas (lancado_por);

-- Itens da nota viram entradas de estoque
alter table public.hort_entradas
  add column nota_id bigint references public.hort_notas(id),
  add column item_codigo text,
  add column item_descricao text,
  add column item_unidade text,
  add column item_quantidade numeric(14,4),
  add column fator numeric(12,4) not null default 1;
create index on public.hort_entradas (nota_id);

-- "De-para": código do produto no fornecedor -> produto do HORT (e quanto 1 unidade da nota vale na medida do produto)
create table public.hort_vinculos (
  fornecedor_id bigint not null references public.hort_fornecedores(id),
  codigo_fornecedor text not null,
  produto_id bigint not null references public.hort_produtos(id),
  fator numeric(12,4) not null default 1 check (fator > 0),
  atualizado_em timestamptz not null default now(),
  primary key (fornecedor_id, codigo_fornecedor)
);
create index on public.hort_vinculos (produto_id);

alter table public.hort_fornecedores enable row level security;
alter table public.hort_notas enable row level security;
alter table public.hort_vinculos enable row level security;
create policy hort_fornecedores_ver on public.hort_fornecedores for select to authenticated
  using ((select public.tem_acesso('entrada_nf', 'ver')) or (select public.tem_acesso('estoque_hort', 'ver')));
create policy hort_vinculos_ver on public.hort_vinculos for select to authenticated
  using ((select public.tem_acesso('entrada_nf', 'ver')));
create policy hort_notas_ver on public.hort_notas for select to authenticated
  using (((select public.tem_acesso('entrada_nf', 'ver')) or (select public.tem_acesso('estoque_hort', 'ver'))) and filial_id in (select public.minhas_filiais()));

-- Pasta privada e permanente para XML e fotos das notas
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hort-notas', 'hort-notas', false, 2097152, array['application/xml', 'text/xml', 'image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
create policy hort_notas_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'hort-notas' and (select public.tem_acesso('entrada_nf', 'ver')));
create policy hort_notas_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'hort-notas' and (select public.tem_acesso('entrada_nf', 'lancar')));

-- Estoque atual: produtos com contagem e/ou com entrada de NF
create or replace function public.hort_estoque_atual(p_filial smallint default null)
returns table (filial_id smallint, produto_id bigint, quantidade numeric, kg numeric, valor numeric, data_contagem date)
language sql
stable
set search_path = ''
as $$
  with base as (
    select c.filial_id, c.produto_id from public.hort_contagens c where p_filial is null or c.filial_id = p_filial
    union
    select e.filial_id, e.produto_id from public.hort_entradas e where p_filial is null or e.filial_id = p_filial
  ), ult as (
    select distinct on (c.filial_id, c.produto_id) c.filial_id, c.produto_id, c.quantidade, c.data
    from public.hort_contagens c
    where p_filial is null or c.filial_id = p_filial
    order by c.filial_id, c.produto_id, c.data desc
  ), mov as (
    select b.filial_id, b.produto_id, u.data,
      coalesce(u.quantidade, 0)
      + coalesce((select sum(e.quantidade) from public.hort_entradas e where e.filial_id = b.filial_id and e.produto_id = b.produto_id and (u.data is null or e.data > u.data)), 0)
      - coalesce((select sum(p.quantidade) from public.hort_perdas p where p.filial_id = b.filial_id and p.produto_id = b.produto_id and (u.data is null or p.data > u.data)), 0) as qtd
    from base b left join ult u on u.filial_id = b.filial_id and u.produto_id = b.produto_id
  )
  select m.filial_id, m.produto_id, greatest(m.qtd, 0),
    greatest(m.qtd, 0) * case when pr.unidade = 'kg' then 1 else coalesce(pr.peso_medio_kg, 0) end,
    greatest(m.qtd, 0) * pr.custo_medio,
    m.data
  from mov m join public.hort_produtos pr on pr.id = m.produto_id;
$$;

-- Lança a nota inteira de uma vez: fornecedor, nota, itens (entradas), vínculos e custo médio
-- p_nota: {filial_id, origem, chave, numero, serie, emissao, entrada, valor_total, arquivo_path, observacao,
--          fornecedor: {documento, nome, tipo, inscricao},
--          itens: [{produto_id, codigo, descricao, unidade, quantidade_nota, fator, valor_total}]}
create or replace function public.hort_lancar_nota(p_nota jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_filial smallint := (p_nota->>'filial_id')::smallint;
  v_forn bigint;
  v_nota bigint;
  v_item jsonb;
  v_qtd numeric;
  v_custo numeric;
  v_rede numeric;
  v_custo_atual numeric;
  v_entrada date := coalesce((p_nota->>'entrada')::date, (now() at time zone 'America/Sao_Paulo')::date);
  v_doc text := upper(regexp_replace(coalesce(p_nota#>>'{fornecedor,documento}', ''), '[^0-9A-Za-z]', '', 'g'));
begin
  if not public.tem_acesso('entrada_nf', 'lancar') then raise exception 'sem acesso para lançar nota'; end if;
  if v_filial is null or v_filial not in (select public.minhas_filiais()) then raise exception 'filial inválida'; end if;
  if coalesce(trim(p_nota->>'numero'), '') = '' then raise exception 'informe o número da nota'; end if;
  if jsonb_array_length(coalesce(p_nota->'itens', '[]'::jsonb)) = 0 then raise exception 'a nota não tem itens'; end if;
  if p_nota->>'chave' is not null and exists (select 1 from public.hort_notas where chave = p_nota->>'chave') then
    raise exception 'esta nota já foi lançada';
  end if;
  select nome_completo into v_nome from public.usuarios where id = v_eu;

  insert into public.hort_fornecedores (documento, nome, tipo, inscricao)
  values (v_doc, trim(p_nota#>>'{fornecedor,nome}'), coalesce(p_nota#>>'{fornecedor,tipo}', 'empresa'), nullif(trim(coalesce(p_nota#>>'{fornecedor,inscricao}', '')), ''))
  on conflict (documento) do update set nome = excluded.nome, inscricao = coalesce(excluded.inscricao, public.hort_fornecedores.inscricao)
  returning id into v_forn;

  insert into public.hort_notas (filial_id, fornecedor_id, origem, chave, numero, serie, emissao, entrada, valor_total, arquivo_path, observacao, lancado_por, lancado_nome)
  values (v_filial, v_forn, p_nota->>'origem', p_nota->>'chave', trim(p_nota->>'numero'), nullif(p_nota->>'serie', ''),
          (p_nota->>'emissao')::date, v_entrada, coalesce((p_nota->>'valor_total')::numeric, 0), p_nota->>'arquivo_path',
          nullif(trim(coalesce(p_nota->>'observacao', '')), ''), v_eu, coalesce(v_nome, '—'))
  returning id into v_nota;

  for v_item in select * from jsonb_array_elements(p_nota->'itens') loop
    if (v_item->>'produto_id') is null then raise exception 'há itens sem produto ligado'; end if;
    v_qtd := (v_item->>'quantidade_nota')::numeric * coalesce((v_item->>'fator')::numeric, 1);
    if v_qtd <= 0 then raise exception 'quantidade inválida'; end if;
    v_custo := coalesce((v_item->>'valor_total')::numeric, 0) / v_qtd;

    -- custo médio da rede (média ponderada com o estoque atual de todas as filiais)
    select coalesce(sum(e.quantidade), 0) into v_rede from public.hort_estoque_atual(null) e where e.produto_id = (v_item->>'produto_id')::bigint;
    select custo_medio into v_custo_atual from public.hort_produtos where id = (v_item->>'produto_id')::bigint;
    update public.hort_produtos set custo_medio = case
        when coalesce(v_custo_atual, 0) = 0 or v_rede <= 0 then round(v_custo, 4)
        else round((v_custo_atual * v_rede + v_custo * v_qtd) / (v_rede + v_qtd), 4) end
    where id = (v_item->>'produto_id')::bigint;

    insert into public.hort_entradas (filial_id, data, produto_id, quantidade, custo_unit, nf, lancado_por, nota_id, item_codigo, item_descricao, item_unidade, item_quantidade, fator)
    values (v_filial, v_entrada, (v_item->>'produto_id')::bigint, v_qtd, round(v_custo, 4), trim(p_nota->>'numero'), v_eu, v_nota,
            v_item->>'codigo', v_item->>'descricao', v_item->>'unidade', (v_item->>'quantidade_nota')::numeric, coalesce((v_item->>'fator')::numeric, 1));

    if coalesce(v_item->>'codigo', '') <> '' then
      insert into public.hort_vinculos (fornecedor_id, codigo_fornecedor, produto_id, fator)
      values (v_forn, v_item->>'codigo', (v_item->>'produto_id')::bigint, coalesce((v_item->>'fator')::numeric, 1))
      on conflict (fornecedor_id, codigo_fornecedor) do update set produto_id = excluded.produto_id, fator = excluded.fator, atualizado_em = now();
    end if;
  end loop;

  perform public.registrar_atividade('entrada_nf', 'lancou_nota', v_filial,
    jsonb_build_object('nota', v_nota, 'numero', p_nota->>'numero', 'origem', p_nota->>'origem', 'fornecedor', p_nota#>>'{fornecedor,nome}'));
  return v_nota;
end;
$$;
revoke execute on function public.hort_lancar_nota(jsonb) from anon, public;
grant execute on function public.hort_lancar_nota(jsonb) to authenticated;
