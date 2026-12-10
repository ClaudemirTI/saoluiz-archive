-- O que tem dentro do equipamento (memória, SSD, processador…) e a troca de peças pelo chamado
create table public.ti_componentes (
  id bigint generated always as identity primary key,
  equipamento_id bigint not null references public.ti_equipamentos(id),
  tipo text not null check (tipo in ('memoria', 'armazenamento', 'processador', 'fonte', 'placa_mae', 'rede', 'outro')),
  marca text,
  modelo text,
  capacidade_gb numeric(10,2),
  descricao text,
  numero_serie text,
  produto_id bigint references public.ti_produtos(id),
  instalado_em timestamptz not null default now(),
  instalado_chamado_id bigint references public.chamados(id),
  removido_em timestamptz,
  removido_chamado_id bigint references public.chamados(id),
  removido_motivo text
);
create index on public.ti_componentes (equipamento_id) where removido_em is null;
create index on public.ti_componentes (equipamento_id, instalado_em desc);
create index on public.ti_componentes (produto_id);
create index on public.ti_componentes (instalado_chamado_id);
create index on public.ti_componentes (removido_chamado_id);
alter table public.ti_componentes enable row level security;

create policy ti_componentes_ver on public.ti_componentes for select to authenticated
  using (exists (select 1 from public.ti_equipamentos e where e.id = equipamento_id));
create policy ti_componentes_ins on public.ti_componentes for insert to authenticated
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')) or (select public.tem_acesso('ti', 'gerenciar')));
create policy ti_componentes_upd on public.ti_componentes for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar')) or (select public.tem_acesso('ti', 'gerenciar')))
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')) or (select public.tem_acesso('ti', 'gerenciar')));

create or replace function public.ti_nome_peca(c public.ti_componentes)
returns text language sql immutable set search_path = ''
as $$ select concat_ws(' ', c.marca, c.modelo, case when c.capacidade_gb is not null then trim(to_char(c.capacidade_gb, 'FM999990.##')) || ' GB' end, c.descricao) $$;

-- Troca de peça (uma sai, outra entra; pode vir do Estoque TI, que dá baixa). Fica no histórico do equipamento.
create or replace function public.ti_trocar_peca(p_equipamento bigint, p_sai bigint, p_entra jsonb, p_chamado bigint default null, p_motivo text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_sai public.ti_componentes;
  v_novo public.ti_componentes;
  v_txt text := '';
  v_prod bigint := nullif(p_entra->>'produto_id', '')::bigint;
  v_filial smallint;
begin
  if not (public.tem_acesso('patrimonio', 'gerenciar') or public.tem_acesso('ti', 'gerenciar')) then raise exception 'sem acesso'; end if;
  select filial_id into v_filial from public.ti_equipamentos where id = p_equipamento;
  if v_filial is null then raise exception 'equipamento não encontrado'; end if;
  if p_sai is null and p_entra is null then raise exception 'nada para trocar'; end if;

  if p_sai is not null then
    update public.ti_componentes set removido_em = now(), removido_chamado_id = p_chamado, removido_motivo = nullif(trim(p_motivo), '')
     where id = p_sai and equipamento_id = p_equipamento and removido_em is null
     returning * into v_sai;
    if v_sai.id is null then raise exception 'peça não encontrada'; end if;
    v_txt := 'Saiu: ' || public.ti_nome_peca(v_sai);
  end if;

  if p_entra is not null then
    insert into public.ti_componentes (equipamento_id, tipo, marca, modelo, capacidade_gb, descricao, numero_serie, produto_id, instalado_chamado_id)
    values (p_equipamento, coalesce(p_entra->>'tipo', coalesce(v_sai.tipo, 'outro')), nullif(p_entra->>'marca', ''), nullif(p_entra->>'modelo', ''),
            nullif(p_entra->>'capacidade_gb', '')::numeric, nullif(p_entra->>'descricao', ''), nullif(p_entra->>'numero_serie', ''), v_prod, p_chamado)
    returning * into v_novo;
    v_txt := v_txt || case when v_txt <> '' then ' · ' else '' end || 'Entrou: ' || public.ti_nome_peca(v_novo);
    if v_prod is not null then
      insert into public.ti_produto_movs (produto_id, tipo, quantidade, chamado_id, filial_id, observacao)
      values (v_prod, 'saida', 1, p_chamado, v_filial, 'Instalado no equipamento ' || (select plaqueta from public.ti_equipamentos where id = p_equipamento));
    end if;
  end if;

  insert into public.ti_movimentacoes (equipamento_id, tipo, motivo, feito_por, feito_nome)
  values (p_equipamento, 'edicao', '🔧 Peça trocada' || coalesce(' (chamado #' || p_chamado || ')', '') || ': ' || v_txt,
          (select auth.uid()), (select nome_completo from public.usuarios where id = (select auth.uid())));
  if p_chamado is not null then
    insert into public.chamado_mensagens (chamado_id, autor_id, texto) values (p_chamado, (select auth.uid()), '🔧 ' || v_txt);
  end if;
end;
$$;
revoke execute on function public.ti_trocar_peca(bigint, bigint, jsonb, bigint, text) from public, anon;
grant execute on function public.ti_trocar_peca(bigint, bigint, jsonb, bigint, text) to authenticated;
