-- Excluir peça cadastrada (ex.: lançada errada) com aprovação do master (responsável técnico de TI).
-- A peça não é apagada: fica marcada como excluída (auditoria).
alter table public.ti_componentes
  add column exclusao_pedida_por uuid references public.usuarios(id),
  add column exclusao_pedida_em timestamptz,
  add column exclusao_motivo text,
  add column excluido_em timestamptz,
  add column excluido_por uuid references public.usuarios(id);
create index on public.ti_componentes (exclusao_pedida_por);
create index on public.ti_componentes (excluido_por);

create or replace function public.ti_pedir_exclusao_peca(p_id bigint, p_motivo text)
returns text language plpgsql security definer set search_path = ''
as $$
declare v public.ti_componentes; v_plaqueta text; v_nome text;
begin
  if not (public.tem_acesso('patrimonio', 'gerenciar') or public.tem_acesso('ti', 'gerenciar')) then raise exception 'sem acesso'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'escreva o motivo'; end if;
  select * into v from public.ti_componentes where id = p_id and excluido_em is null for update;
  if not found then raise exception 'peça não encontrada'; end if;
  select plaqueta into v_plaqueta from public.ti_equipamentos where id = v.equipamento_id;

  if public.sou_master() then
    update public.ti_componentes set excluido_em = now(), excluido_por = (select auth.uid()), exclusao_motivo = trim(p_motivo),
           exclusao_pedida_por = coalesce(exclusao_pedida_por, (select auth.uid())), exclusao_pedida_em = coalesce(exclusao_pedida_em, now())
     where id = p_id;
    insert into public.ti_movimentacoes (equipamento_id, tipo, motivo, feito_por, feito_nome)
    values (v.equipamento_id, 'edicao', '🗑️ Peça excluída do cadastro: ' || public.ti_nome_peca(v) || ' · ' || trim(p_motivo),
            (select auth.uid()), (select nome_completo from public.usuarios where id = (select auth.uid())));
    return 'excluida';
  end if;

  update public.ti_componentes set exclusao_pedida_por = (select auth.uid()), exclusao_pedida_em = now(), exclusao_motivo = trim(p_motivo) where id = p_id;
  select nome_completo into v_nome from public.usuarios where id = (select auth.uid());
  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select u.id, 'patrimonio', 'Exclusão de peça para aprovar · ' || v_plaqueta,
         public.ti_nome_peca(v) || ' · ' || trim(p_motivo) || ' · ' || coalesce(v_nome, ''), '/area/patrimonio?eq=' || v_plaqueta
  from public.usuarios u where u.papel::text = 'master' and u.status::text = 'ativo';
  return 'pendente';
end;
$$;

create or replace function public.ti_decidir_exclusao_peca(p_id bigint, p_aprovar boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v public.ti_componentes; v_plaqueta text;
begin
  if not public.sou_master() then raise exception 'só o master aprova'; end if;
  select * into v from public.ti_componentes where id = p_id and excluido_em is null and exclusao_pedida_em is not null for update;
  if not found then raise exception 'pedido não encontrado'; end if;
  select plaqueta into v_plaqueta from public.ti_equipamentos where id = v.equipamento_id;
  if p_aprovar then
    update public.ti_componentes set excluido_em = now(), excluido_por = (select auth.uid()) where id = p_id;
    insert into public.ti_movimentacoes (equipamento_id, tipo, motivo, feito_por, feito_nome)
    values (v.equipamento_id, 'edicao', '🗑️ Peça excluída do cadastro (aprovado): ' || public.ti_nome_peca(v) || ' · ' || coalesce(v.exclusao_motivo, ''),
            (select auth.uid()), (select nome_completo from public.usuarios where id = (select auth.uid())));
  else
    update public.ti_componentes set exclusao_pedida_por = null, exclusao_pedida_em = null, exclusao_motivo = null where id = p_id;
  end if;
  if v.exclusao_pedida_por is not null and v.exclusao_pedida_por <> (select auth.uid()) then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (v.exclusao_pedida_por, 'patrimonio', case when p_aprovar then 'Exclusão de peça aprovada' else 'Exclusão de peça recusada' end || ' · ' || v_plaqueta,
            public.ti_nome_peca(v), '/area/patrimonio?eq=' || v_plaqueta);
  end if;
end;
$$;

revoke execute on function public.ti_pedir_exclusao_peca(bigint, text) from public, anon;
revoke execute on function public.ti_decidir_exclusao_peca(bigint, boolean) from public, anon;
grant execute on function public.ti_pedir_exclusao_peca(bigint, text) to authenticated;
grant execute on function public.ti_decidir_exclusao_peca(bigint, boolean) to authenticated;
