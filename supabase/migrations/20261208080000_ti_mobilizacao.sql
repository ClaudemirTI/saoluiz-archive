-- Reserva mobilizada: equipamento de reserva enviado para cobrir outro, ligado a um chamado
alter table public.ti_equipamentos drop constraint if exists ti_equipamentos_situacao_check;
alter table public.ti_equipamentos add constraint ti_equipamentos_situacao_check
  check (situacao in ('em_uso', 'reserva', 'manutencao', 'baixado', 'mobilizado'));

alter table public.ti_equipamentos
  add column mobilizado_chamado_id bigint references public.chamados(id),
  add column mobilizado_em timestamptz,
  add column origem_filial_id smallint references public.filiais(id),
  add column origem_setor_id smallint references public.setores(id);
create index on public.ti_equipamentos (mobilizado_chamado_id);
create index on public.ti_equipamentos (origem_filial_id);
create index on public.ti_equipamentos (origem_setor_id);

-- Envia uma reserva para a filial e o setor do chamado
create or replace function public.ti_mobilizar(p_equipamento bigint, p_chamado bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_eq public.ti_equipamentos;
  v_ch public.chamados;
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  select * into v_eq from public.ti_equipamentos where id = p_equipamento for update;
  if not found or v_eq.situacao <> 'reserva' then raise exception 'o equipamento precisa estar como Reserva'; end if;
  select * into v_ch from public.chamados where id = p_chamado;
  if not found or v_ch.status in ('resolvido', 'cancelado') then raise exception 'chamado não encontrado ou já encerrado'; end if;
  if v_ch.filial_id is null then raise exception 'o chamado não tem filial'; end if;

  perform set_config('ti.motivo', 'Mobilizado para cobrir o chamado #' || p_chamado, true);
  update public.ti_equipamentos
     set origem_filial_id = filial_id, origem_setor_id = setor_id,
         filial_id = v_ch.filial_id, setor_id = coalesce(v_ch.setor_id, setor_id),
         situacao = 'mobilizado', mobilizado_chamado_id = p_chamado, mobilizado_em = now()
   where id = p_equipamento;

  insert into public.chamado_mensagens (chamado_id, autor_id, texto)
  values (p_chamado, (select auth.uid()), '🔁 Reserva enviada para cobrir: ' || v_eq.plaqueta || ' · ' || coalesce(v_eq.marca || ' ', '') || coalesce(v_eq.modelo, v_eq.tipo));
  perform public.registrar_atividade('patrimonio', 'mobilizou_reserva', v_ch.filial_id, jsonb_build_object('equipamento', v_eq.plaqueta, 'chamado', p_chamado));
end;
$$;

-- Devolve a reserva para onde ela estava
create or replace function public.ti_devolver_reserva(p_equipamento bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_eq public.ti_equipamentos;
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  select * into v_eq from public.ti_equipamentos where id = p_equipamento for update;
  if not found or v_eq.situacao <> 'mobilizado' then raise exception 'o equipamento não está mobilizado'; end if;

  perform set_config('ti.motivo', 'Reserva devolvida' || coalesce(' (chamado #' || v_eq.mobilizado_chamado_id || ')', ''), true);
  update public.ti_equipamentos
     set filial_id = coalesce(origem_filial_id, filial_id), setor_id = origem_setor_id,
         situacao = 'reserva', mobilizado_chamado_id = null, mobilizado_em = null, origem_filial_id = null, origem_setor_id = null
   where id = p_equipamento;

  if v_eq.mobilizado_chamado_id is not null then
    insert into public.chamado_mensagens (chamado_id, autor_id, texto)
    values (v_eq.mobilizado_chamado_id, (select auth.uid()), '↩️ Reserva devolvida ao TI: ' || v_eq.plaqueta);
  end if;
  perform public.registrar_atividade('patrimonio', 'devolveu_reserva', v_eq.origem_filial_id, jsonb_build_object('equipamento', v_eq.plaqueta, 'chamado', v_eq.mobilizado_chamado_id));
end;
$$;

revoke execute on function public.ti_mobilizar(bigint, bigint) from public, anon;
revoke execute on function public.ti_devolver_reserva(bigint) from public, anon;
grant execute on function public.ti_mobilizar(bigint, bigint) to authenticated;
grant execute on function public.ti_devolver_reserva(bigint) to authenticated;
