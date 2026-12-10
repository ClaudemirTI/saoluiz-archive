-- Lixo eletrônico: peça retirada vai para o lixo (estragada) ou volta ao Estoque TI (ainda funciona);
-- equipamentos baixados também entram. Descarte registrado por lote (empresa, data, certificado/foto).
create table public.ti_descartes (
  id bigint generated always as identity primary key,
  empresa text not null check (length(trim(empresa)) >= 2),
  data date not null default public.hoje_br(),
  observacao text,
  foto_path text,
  criado_por uuid not null default auth.uid() references public.usuarios(id),
  criado_em timestamptz not null default now()
);
create index on public.ti_descartes (criado_por);
alter table public.ti_descartes enable row level security;
create policy ti_descartes_ver on public.ti_descartes for select to authenticated
  using ((select public.tem_acesso('patrimonio', 'ver')) or (select public.tem_acesso('ti', 'gerenciar')));

alter table public.ti_componentes
  add column destino text check (destino in ('lixo', 'estoque')),
  add column descarte_id bigint references public.ti_descartes(id);
create index on public.ti_componentes (descarte_id);
create index on public.ti_componentes (destino) where destino = 'lixo';
alter table public.ti_equipamentos add column descarte_id bigint references public.ti_descartes(id);
create index on public.ti_equipamentos (descarte_id);

drop function public.ti_trocar_peca(bigint, bigint, jsonb, bigint, text);
create or replace function public.ti_trocar_peca(p_equipamento bigint, p_sai bigint, p_entra jsonb, p_chamado bigint default null, p_motivo text default null, p_destino text default 'lixo')
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_sai public.ti_componentes;
  v_novo public.ti_componentes;
  v_txt text := '';
  v_prod bigint := nullif(p_entra->>'produto_id', '')::bigint;
  v_filial smallint;
  v_volta bigint;
begin
  if not (public.tem_acesso('patrimonio', 'gerenciar') or public.tem_acesso('ti', 'gerenciar')) then raise exception 'sem acesso'; end if;
  if p_destino not in ('lixo', 'estoque') then raise exception 'destino inválido'; end if;
  select filial_id into v_filial from public.ti_equipamentos where id = p_equipamento;
  if v_filial is null then raise exception 'equipamento não encontrado'; end if;
  if p_sai is null and p_entra is null then raise exception 'nada para trocar'; end if;

  if p_sai is not null then
    update public.ti_componentes set removido_em = now(), removido_chamado_id = p_chamado, removido_motivo = nullif(trim(p_motivo), ''), destino = p_destino
     where id = p_sai and equipamento_id = p_equipamento and removido_em is null
     returning * into v_sai;
    if v_sai.id is null then raise exception 'peça não encontrada'; end if;
    v_txt := 'Saiu: ' || public.ti_nome_peca(v_sai) || case p_destino when 'lixo' then ' (lixo eletrônico)' else ' (voltou ao Estoque TI)' end;
    -- ainda funciona: volta ao Estoque TI (no mesmo produto, se veio de lá; senão cria "(usado)")
    if p_destino = 'estoque' then
      v_volta := v_sai.produto_id;
      if v_volta is null then
        select id into v_volta from public.ti_produtos where nome = public.ti_nome_peca(v_sai) || ' (usado)' limit 1;
        if v_volta is null then
          insert into public.ti_produtos (nome, marca, modelo, observacao) values (public.ti_nome_peca(v_sai) || ' (usado)', v_sai.marca, v_sai.modelo, 'Retirado de equipamento, ainda funciona')
          returning id into v_volta;
        end if;
      end if;
      insert into public.ti_produto_movs (produto_id, tipo, quantidade, chamado_id, filial_id, observacao)
      values (v_volta, 'entrada', 1, p_chamado, v_filial, 'Retirado do equipamento ' || (select plaqueta from public.ti_equipamentos where id = p_equipamento) || ' (ainda funciona)');
    end if;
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
revoke execute on function public.ti_trocar_peca(bigint, bigint, jsonb, bigint, text, text) from public, anon;
grant execute on function public.ti_trocar_peca(bigint, bigint, jsonb, bigint, text, text) to authenticated;

-- Registrar descarte de um lote (peças no lixo e/ou equipamentos baixados)
create or replace function public.ti_registrar_descarte(p_empresa text, p_data date, p_observacao text, p_foto text, p_pecas bigint[], p_equipamentos bigint[])
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_id bigint;
begin
  if not (public.tem_acesso('patrimonio', 'gerenciar') or public.tem_acesso('ti', 'gerenciar')) then raise exception 'sem acesso'; end if;
  if coalesce(array_length(p_pecas, 1), 0) + coalesce(array_length(p_equipamentos, 1), 0) = 0 then raise exception 'escolha o que foi descartado'; end if;
  insert into public.ti_descartes (empresa, data, observacao, foto_path) values (trim(p_empresa), coalesce(p_data, public.hoje_br()), nullif(trim(p_observacao), ''), p_foto)
  returning id into v_id;
  update public.ti_componentes set descarte_id = v_id where id = any(coalesce(p_pecas, '{}')) and destino = 'lixo' and descarte_id is null;
  update public.ti_equipamentos set descarte_id = v_id where id = any(coalesce(p_equipamentos, '{}')) and situacao = 'baixado' and descarte_id is null;
  perform public.registrar_atividade('patrimonio', 'registrou_descarte', null, jsonb_build_object('descarte', v_id, 'empresa', p_empresa));
  return v_id;
end;
$$;
revoke execute on function public.ti_registrar_descarte(text, date, text, text, bigint[], bigint[]) from public, anon;
grant execute on function public.ti_registrar_descarte(text, date, text, text, bigint[], bigint[]) to authenticated;
