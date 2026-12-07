-- Estoque HORT: produtos (catálogo único da rede), contagem de estoque, perdas e entradas por filial.
-- Estoque atual de um produto na filial = última contagem + entradas depois dela − perdas depois dela.
-- Venda estimada entre duas contagens = estoque inicial + entradas − perdas − estoque final.

create table public.hort_produtos (
  id bigint generated always as identity primary key,
  nome text not null check (length(trim(nome)) >= 2),
  tipo text,
  unidade text not null default 'kg' check (unidade in ('kg', 'un', 'pe', 'cx')),
  peso_medio_kg numeric(10,3) check (peso_medio_kg is null or peso_medio_kg > 0),
  custo_medio numeric(12,4) not null default 0 check (custo_medio >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint hort_produtos_unico unique nulls not distinct (nome, tipo)
);
comment on column public.hort_produtos.peso_medio_kg is 'Para unidade, pé ou caixa: quanto pesa um, para somar o estoque em kg';
comment on column public.hort_produtos.custo_medio is 'R$ por unidade de medida (kg, un, pé ou cx). Depois virá das NFs';

create table public.hort_contagens (
  id bigint generated always as identity primary key,
  filial_id smallint not null references public.filiais(id),
  data date not null default current_date,
  produto_id bigint not null references public.hort_produtos(id),
  quantidade numeric(12,3) not null check (quantidade >= 0),
  lancado_por uuid not null default auth.uid() references public.usuarios(id),
  lancado_em timestamptz not null default now(),
  constraint hort_contagens_unica unique (filial_id, data, produto_id)
);

create table public.hort_perdas (
  id bigint generated always as identity primary key,
  filial_id smallint not null references public.filiais(id),
  data date not null default current_date,
  produto_id bigint not null references public.hort_produtos(id),
  quantidade numeric(12,3) not null check (quantidade > 0),
  motivo text not null check (motivo in ('estragado', 'amassado', 'maduro_demais', 'murcho', 'vencido', 'furto', 'outro')),
  observacao text,
  custo_unit numeric(12,4),
  lancado_por uuid not null default auth.uid() references public.usuarios(id),
  lancado_em timestamptz not null default now()
);

create table public.hort_entradas (
  id bigint generated always as identity primary key,
  filial_id smallint not null references public.filiais(id),
  data date not null default current_date,
  produto_id bigint not null references public.hort_produtos(id),
  quantidade numeric(12,3) not null check (quantidade > 0),
  custo_unit numeric(12,4),
  nf text,
  lancado_por uuid not null default auth.uid() references public.usuarios(id),
  lancado_em timestamptz not null default now()
);

create index on public.hort_contagens (filial_id, produto_id, data desc);
create index on public.hort_perdas (filial_id, data);
create index on public.hort_perdas (produto_id);
create index on public.hort_entradas (filial_id, data);
create index on public.hort_entradas (produto_id);
create index on public.hort_contagens (produto_id);
create index on public.hort_contagens (lancado_por);
create index on public.hort_perdas (lancado_por);
create index on public.hort_entradas (lancado_por);

-- A perda guarda o custo do produto no dia
create or replace function public.hort_custo_no_lancamento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.custo_unit is null then
    select p.custo_medio into new.custo_unit from public.hort_produtos p where p.id = new.produto_id;
  end if;
  return new;
end;
$$;
create trigger hort_perdas_custo before insert on public.hort_perdas for each row execute function public.hort_custo_no_lancamento();
create trigger hort_entradas_custo before insert on public.hort_entradas for each row execute function public.hort_custo_no_lancamento();

alter table public.hort_produtos enable row level security;
alter table public.hort_contagens enable row level security;
alter table public.hort_perdas enable row level security;
alter table public.hort_entradas enable row level security;

-- Produtos: todos com acesso veem; quem gerencia cadastra e edita
create policy hort_produtos_ver on public.hort_produtos for select to authenticated
  using ((select public.tem_acesso('estoque_hort', 'ver')));
create policy hort_produtos_ins on public.hort_produtos for insert to authenticated
  with check ((select public.tem_acesso('estoque_hort', 'gerenciar')));
create policy hort_produtos_upd on public.hort_produtos for update to authenticated
  using ((select public.tem_acesso('estoque_hort', 'gerenciar')))
  with check ((select public.tem_acesso('estoque_hort', 'gerenciar')));
create policy hort_produtos_del on public.hort_produtos for delete to authenticated
  using ((select public.tem_acesso('estoque_hort', 'gerenciar')));

-- Lançamentos: ver nas suas filiais; lançar nas suas filiais;
-- corrigir/excluir: quem gerencia, ou quem lançou, no mesmo dia
do $$
declare t text;
begin
  foreach t in array array['hort_contagens', 'hort_perdas', 'hort_entradas'] loop
    execute format($f$
      create policy %1$s_ver on public.%1$s for select to authenticated
        using ((select public.tem_acesso('estoque_hort', 'ver')) and filial_id in (select public.minhas_filiais()));
      create policy %1$s_ins on public.%1$s for insert to authenticated
        with check ((select public.tem_acesso('estoque_hort', 'lancar')) and filial_id in (select public.minhas_filiais())
                    and lancado_por = (select auth.uid()));
      create policy %1$s_upd on public.%1$s for update to authenticated
        using (filial_id in (select public.minhas_filiais()) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
               or (lancado_por = (select auth.uid()) and lancado_em::date = current_date and (select public.tem_acesso('estoque_hort', 'lancar')))))
        with check (filial_id in (select public.minhas_filiais()));
      create policy %1$s_del on public.%1$s for delete to authenticated
        using (filial_id in (select public.minhas_filiais()) and ((select public.tem_acesso('estoque_hort', 'gerenciar'))
               or (lancado_por = (select auth.uid()) and lancado_em::date = current_date and (select public.tem_acesso('estoque_hort', 'lancar')))));
    $f$, t);
  end loop;
end $$;

-- Estoque atual por filial e produto (respeita as regras de acesso de quem consulta)
create or replace function public.hort_estoque_atual(p_filial smallint default null)
returns table (filial_id smallint, produto_id bigint, quantidade numeric, kg numeric, valor numeric, data_contagem date)
language sql
stable
set search_path = ''
as $$
  with ult as (
    select distinct on (c.filial_id, c.produto_id) c.filial_id, c.produto_id, c.quantidade, c.data
    from public.hort_contagens c
    where p_filial is null or c.filial_id = p_filial
    order by c.filial_id, c.produto_id, c.data desc
  ), mov as (
    select u.filial_id, u.produto_id, u.data,
      u.quantidade
      + coalesce((select sum(e.quantidade) from public.hort_entradas e where e.filial_id = u.filial_id and e.produto_id = u.produto_id and e.data > u.data), 0)
      - coalesce((select sum(p.quantidade) from public.hort_perdas p where p.filial_id = u.filial_id and p.produto_id = u.produto_id and p.data > u.data), 0) as qtd
    from ult u
  )
  select m.filial_id, m.produto_id, greatest(m.qtd, 0),
    greatest(m.qtd, 0) * case when pr.unidade = 'kg' then 1 else coalesce(pr.peso_medio_kg, 0) end,
    greatest(m.qtd, 0) * pr.custo_medio,
    m.data
  from mov m join public.hort_produtos pr on pr.id = m.produto_id;
$$;

-- Resumo para os cartões das filiais
create or replace function public.hort_saldos()
returns table (filial_id smallint, kg numeric, valor numeric, ultimo_fechamento date)
language sql
stable
set search_path = ''
as $$
  select e.filial_id, sum(e.kg), sum(e.valor), max(e.data_contagem)
  from public.hort_estoque_atual(null) e
  group by e.filial_id;
$$;

-- Painel de uma filial no período: perdas e vendas estimadas por produto
create or replace function public.hort_painel(p_filial smallint, p_inicio date, p_fim date)
returns table (produto_id bigint, perda_qtd numeric, perda_kg numeric, perda_valor numeric, venda_qtd numeric, venda_kg numeric, venda_valor numeric)
language sql
stable
set search_path = ''
as $$
  with perdas as (
    select p.produto_id, sum(p.quantidade) qtd, sum(p.quantidade * coalesce(p.custo_unit, 0)) valor
    from public.hort_perdas p
    where p.filial_id = p_filial and p.data between p_inicio and p_fim
    group by p.produto_id
  ), ini as (
    select distinct on (c.produto_id) c.produto_id, c.quantidade, c.data
    from public.hort_contagens c where c.filial_id = p_filial and c.data < p_inicio
    order by c.produto_id, c.data desc
  ), fim as (
    select distinct on (c.produto_id) c.produto_id, c.quantidade, c.data
    from public.hort_contagens c where c.filial_id = p_filial and c.data <= p_fim
    order by c.produto_id, c.data desc
  ), vendas as (
    -- se não houver contagem antes do período, usa a primeira contagem dentro dele como ponto de partida
    select f.produto_id,
      coalesce(i.quantidade, i2.quantidade)
      + coalesce((select sum(e.quantidade) from public.hort_entradas e where e.filial_id = p_filial and e.produto_id = f.produto_id and e.data > coalesce(i.data, i2.data) and e.data <= f.data), 0)
      - coalesce((select sum(p.quantidade) from public.hort_perdas p where p.filial_id = p_filial and p.produto_id = f.produto_id and p.data > coalesce(i.data, i2.data) and p.data <= f.data), 0)
      - f.quantidade as qtd
    from fim f
    left join ini i on i.produto_id = f.produto_id
    left join lateral (
      select c.quantidade, c.data from public.hort_contagens c
      where c.filial_id = p_filial and c.produto_id = f.produto_id and c.data between p_inicio and p_fim
      order by c.data limit 1
    ) i2 on i.produto_id is null
    where coalesce(i.data, i2.data) < f.data
  )
  select pr.id,
    coalesce(pe.qtd, 0),
    coalesce(pe.qtd, 0) * case when pr.unidade = 'kg' then 1 else coalesce(pr.peso_medio_kg, 0) end,
    coalesce(pe.valor, 0),
    greatest(coalesce(v.qtd, 0), 0),
    greatest(coalesce(v.qtd, 0), 0) * case when pr.unidade = 'kg' then 1 else coalesce(pr.peso_medio_kg, 0) end,
    greatest(coalesce(v.qtd, 0), 0) * pr.custo_medio
  from public.hort_produtos pr
  left join perdas pe on pe.produto_id = pr.id
  left join vendas v on v.produto_id = pr.id
  where pe.produto_id is not null or v.produto_id is not null;
$$;

grant execute on function public.hort_estoque_atual(smallint), public.hort_saldos(), public.hort_painel(smallint, date, date) to authenticated;
revoke execute on function public.hort_estoque_atual(smallint), public.hort_saldos(), public.hort_painel(smallint, date, date) from anon, public;
