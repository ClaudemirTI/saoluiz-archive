-- Estoque TI · Produtos: peças e consumíveis por quantidade (toner, mouse, cabo…), entrada por NF/manual, saída no chamado

create table public.ti_produtos (
  id bigint generated always as identity primary key,
  nome text not null check (length(trim(nome)) >= 2),
  categoria text,
  unidade text not null default 'un',
  ean text,
  estoque_minimo numeric(12,3) not null default 0 check (estoque_minimo >= 0),
  quantidade numeric(12,3) not null default 0,
  custo_medio numeric(12,2) not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index ti_produtos_ean_uk on public.ti_produtos (ean) where ean is not null;

create table public.ti_produto_vinculos (
  fornecedor_doc text not null,
  codigo text not null,
  produto_id bigint not null references public.ti_produtos(id) on delete cascade,
  primary key (fornecedor_doc, codigo)
);
create index on public.ti_produto_vinculos (produto_id);

create table public.ti_produto_movs (
  id bigint generated always as identity primary key,
  produto_id bigint not null references public.ti_produtos(id),
  tipo text not null check (tipo in ('entrada', 'saida', 'ajuste')),
  quantidade numeric(12,3) not null check (quantidade <> 0),
  valor_unit numeric(12,2),
  nota text,
  fornecedor text,
  chamado_id bigint references public.chamados(id),
  filial_id smallint references public.filiais(id),
  observacao text,
  lancado_por uuid not null default auth.uid() references public.usuarios(id),
  lancado_em timestamptz not null default now(),
  check (tipo = 'ajuste' or quantidade > 0)
);
create index on public.ti_produto_movs (produto_id, lancado_em desc);
create index on public.ti_produto_movs (chamado_id);
create index on public.ti_produto_movs (filial_id);
create index on public.ti_produto_movs (lancado_por);

alter table public.ti_produtos enable row level security;
alter table public.ti_produto_vinculos enable row level security;
alter table public.ti_produto_movs enable row level security;

create policy ti_produtos_ver on public.ti_produtos for select to authenticated
  using ((select public.tem_acesso('patrimonio', 'ver')) or (select public.tem_acesso('ti', 'gerenciar')));
create policy ti_produtos_ins on public.ti_produtos for insert to authenticated
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_produtos_upd on public.ti_produtos for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar'))) with check ((select public.tem_acesso('patrimonio', 'gerenciar')));

create policy ti_vinculos_ver on public.ti_produto_vinculos for select to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_vinculos_ins on public.ti_produto_vinculos for insert to authenticated
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_vinculos_upd on public.ti_produto_vinculos for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar'))) with check ((select public.tem_acesso('patrimonio', 'gerenciar')));

-- movimentos: quem vê o chamado vê o que foi usado nele; ninguém altera nem apaga (auditoria)
create policy ti_movs_ver on public.ti_produto_movs for select to authenticated
  using ((select public.tem_acesso('patrimonio', 'ver')) or (select public.tem_acesso('ti', 'gerenciar'))
         or (chamado_id is not null and exists (select 1 from public.chamados c where c.id = chamado_id
               and public.pode_ver_chamado(c.solicitante_id, c.filial_id, c.setor_id))));
create policy ti_movs_ins on public.ti_produto_movs for insert to authenticated
  with check (((select public.tem_acesso('patrimonio', 'gerenciar')) or (chamado_id is not null and (select public.tem_acesso('ti', 'gerenciar'))))
              and lancado_por = (select auth.uid()));

-- saldo e custo médio
create or replace function public.ti_produto_aplicar_mov()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_qtd numeric; v_custo numeric;
begin
  select quantidade, custo_medio into v_qtd, v_custo from public.ti_produtos where id = new.produto_id for update;
  if new.tipo = 'saida' and v_qtd < new.quantidade then
    raise exception 'estoque insuficiente (tem %)', v_qtd;
  end if;
  update public.ti_produtos
     set quantidade = quantidade + case new.tipo when 'saida' then -new.quantidade else new.quantidade end,
         custo_medio = case when new.tipo = 'entrada' and new.valor_unit is not null and v_qtd + new.quantidade > 0
                            then round((greatest(v_qtd, 0) * v_custo + new.quantidade * new.valor_unit) / (greatest(v_qtd, 0) + new.quantidade), 2)
                            else custo_medio end
   where id = new.produto_id;
  return new;
end;
$$;
revoke execute on function public.ti_produto_aplicar_mov() from public, anon, authenticated;
create trigger ti_produto_movs_aplicar after insert on public.ti_produto_movs
  for each row execute function public.ti_produto_aplicar_mov();

-- quantidade só muda pelos movimentos
create or replace function public.ti_produto_trava_qtd()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.quantidade is distinct from old.quantidade and pg_trigger_depth() < 2 then
    new.quantidade := old.quantidade;
  end if;
  if new.custo_medio is distinct from old.custo_medio and pg_trigger_depth() < 2 then
    new.custo_medio := old.custo_medio;
  end if;
  return new;
end;
$$;
create trigger ti_produtos_trava_qtd before update on public.ti_produtos
  for each row execute function public.ti_produto_trava_qtd();
create or replace function public.ti_produto_insere_zerado()
returns trigger language plpgsql set search_path = ''
as $$ begin new.quantidade := 0; new.custo_medio := 0; return new; end; $$;
create trigger ti_produtos_insere_zerado before insert on public.ti_produtos
  for each row execute function public.ti_produto_insere_zerado();
