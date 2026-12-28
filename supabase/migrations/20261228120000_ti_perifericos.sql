-- Periféricos ligados a um equipamento (ex.: impressora, leitor e balança ligados ao PDV).
-- Cada periférico continua sendo um equipamento com ficha, chamados e despesas próprios.
alter table public.ti_equipamentos
  add column if not exists ligado_a bigint references public.ti_equipamentos(id) on delete set null,
  add column if not exists ligado_anterior bigint references public.ti_equipamentos(id) on delete set null;
alter table public.ti_equipamentos drop constraint if exists ti_equip_ligado_nao_si;
alter table public.ti_equipamentos add constraint ti_equip_ligado_nao_si check (ligado_a is null or ligado_a <> id);
create index if not exists ti_equipamentos_ligado_a_idx on public.ti_equipamentos (ligado_a);

alter table public.ti_movimentacoes drop constraint ti_movimentacoes_tipo_check;
alter table public.ti_movimentacoes add constraint ti_movimentacoes_tipo_check
  check (tipo = any (array['cadastro', 'movimentacao', 'situacao', 'edicao', 'vinculo']));

create or replace function public.ti_equip_rotulo(p_id bigint) returns text
language sql stable security definer set search_path = '' as $$
  select 'plaqueta ' || e.plaqueta || coalesce(' (' || nullif(concat_ws(' ', e.marca, e.modelo), '') || ')', '')
    from public.ti_equipamentos e where e.id = p_id
$$;

-- só um nível: o "pai" não pode ser periférico de outro, e quem tem periféricos não vira periférico
create or replace function public.ti_equip_valida_ligacao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.ligado_a is not null and (tg_op = 'INSERT' or new.ligado_a is distinct from old.ligado_a) then
    if not exists (select 1 from public.ti_equipamentos p where p.id = new.ligado_a) then raise exception 'equipamento principal não encontrado'; end if;
    if exists (select 1 from public.ti_equipamentos p where p.id = new.ligado_a and p.ligado_a is not null) then
      raise exception 'esse equipamento já é periférico de outro; escolha o principal (ex.: o PDV)';
    end if;
    if tg_op = 'UPDATE' and exists (select 1 from public.ti_equipamentos c where c.ligado_a = new.id) then
      raise exception 'este equipamento tem periféricos ligados; desligue-os antes de ligá-lo a outro';
    end if;
    new.ligado_anterior := null;
  end if;
  return new;
end $$;
drop trigger if exists ti_equip_valida_ligacao on public.ti_equipamentos;
create trigger ti_equip_valida_ligacao before insert or update of ligado_a on public.ti_equipamentos
  for each row execute function public.ti_equip_valida_ligacao();

-- histórico: registra também ligar/desligar periférico (na ficha do periférico e na do principal)
create or replace function public.ti_registrar_movimento() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_nome text; v_eu uuid := (select auth.uid()); v_mot text := nullif(current_setting('ti.motivo_vinculo', true), '');
begin
  select nome_completo into v_nome from public.usuarios where id = v_eu;
  if tg_op = 'INSERT' then
    insert into public.ti_movimentacoes (equipamento_id, tipo, para_filial, para_setor, situacao, feito_por, feito_nome)
    values (new.id, 'cadastro', new.filial_id, new.setor_id, new.situacao, v_eu, v_nome);
    if new.ligado_a is not null then
      insert into public.ti_movimentacoes (equipamento_id, tipo, motivo, feito_por, feito_nome) values
        (new.id, 'vinculo', 'Ligado a ' || public.ti_equip_rotulo(new.ligado_a), v_eu, v_nome),
        (new.ligado_a, 'vinculo', 'Periférico ligado: ' || coalesce(new.tipo || ' · ', '') || 'plaqueta ' || new.plaqueta, v_eu, v_nome);
    end if;
  else
    new.atualizado_em := now();
    if new.filial_id is distinct from old.filial_id or new.setor_id is distinct from old.setor_id then
      insert into public.ti_movimentacoes (equipamento_id, tipo, de_filial, de_setor, para_filial, para_setor, motivo, feito_por, feito_nome)
      values (new.id, 'movimentacao', old.filial_id, old.setor_id, new.filial_id, new.setor_id, nullif(current_setting('ti.motivo', true), ''), v_eu, v_nome);
    end if;
    if new.situacao is distinct from old.situacao then
      insert into public.ti_movimentacoes (equipamento_id, tipo, situacao, motivo, feito_por, feito_nome)
      values (new.id, 'situacao', new.situacao, nullif(current_setting('ti.motivo', true), ''), v_eu, v_nome);
    end if;
    if new.ligado_a is distinct from old.ligado_a then
      if old.ligado_a is not null then
        insert into public.ti_movimentacoes (equipamento_id, tipo, motivo, feito_por, feito_nome) values
          (new.id, 'vinculo', 'Desligado de ' || coalesce(public.ti_equip_rotulo(old.ligado_a), 'equipamento excluído') || coalesce(' · ' || v_mot, ''), v_eu, v_nome),
          (old.ligado_a, 'vinculo', 'Periférico desligado: plaqueta ' || new.plaqueta || coalesce(' · ' || v_mot, ''), v_eu, v_nome);
      end if;
      if new.ligado_a is not null then
        insert into public.ti_movimentacoes (equipamento_id, tipo, motivo, feito_por, feito_nome) values
          (new.id, 'vinculo', 'Ligado a ' || public.ti_equip_rotulo(new.ligado_a) || coalesce(' · ' || v_mot, ''), v_eu, v_nome),
          (new.ligado_a, 'vinculo', 'Periférico ligado: plaqueta ' || new.plaqueta || coalesce(' (' || nullif(concat_ws(' ', new.marca, new.modelo), '') || ')', '') || coalesce(' · ' || v_mot, ''), v_eu, v_nome);
      end if;
    end if;
  end if;
  return new;
end $$;

-- ligar (p_pai) ou desligar (p_pai null) um periférico; ao ligar, ele vai para a mesma loja/setor do principal
create or replace function public.ti_ligar_equipamento(p_id bigint, p_pai bigint, p_levar_local boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.ti_equipamentos; e public.ti_equipamentos;
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  select * into e from public.ti_equipamentos where id = p_id;
  if not found then raise exception 'equipamento não encontrado'; end if;
  if p_pai is null then
    update public.ti_equipamentos set ligado_anterior = ligado_a, ligado_a = null where id = p_id and ligado_a is not null;
  else
    select * into p from public.ti_equipamentos where id = p_pai;
    if not found then raise exception 'equipamento principal não encontrado'; end if;
    if p_levar_local and (e.filial_id is distinct from p.filial_id or e.setor_id is distinct from p.setor_id) then
      perform set_config('ti.motivo', 'Acompanha ' || public.ti_equip_rotulo(p_pai), true);
    end if;
    update public.ti_equipamentos
       set ligado_a = p_pai,
           filial_id = case when p_levar_local then p.filial_id else filial_id end,
           setor_id = case when p_levar_local then p.setor_id else setor_id end
     where id = p_id;
  end if;
  perform public.registrar_atividade('patrimonio', case when p_pai is null then 'desligou_periferico' else 'ligou_periferico' end, e.filial_id,
    jsonb_build_object('equipamento', p_id, 'principal', coalesce(p_pai, e.ligado_a)));
end $$;

-- trocar um periférico (ex.: impressora que foi para o conserto) por um reserva
create or replace function public.ti_trocar_periferico(p_atual bigint, p_reserva bigint, p_motivo text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.ti_equipamentos; r public.ti_equipamentos; p public.ti_equipamentos; v_mot text := nullif(trim(coalesce(p_motivo, '')), '');
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  select * into a from public.ti_equipamentos where id = p_atual;
  if not found or a.ligado_a is null then raise exception 'o periférico atual não está ligado a nenhum equipamento'; end if;
  select * into r from public.ti_equipamentos where id = p_reserva;
  if not found then raise exception 'reserva não encontrada'; end if;
  if r.id = a.id or r.id = a.ligado_a then raise exception 'escolha outro equipamento'; end if;
  if r.ligado_a is not null then raise exception 'a reserva já está ligada a outro equipamento'; end if;
  if r.situacao in ('baixado', 'mobilizado') then raise exception 'a reserva está baixada ou mobilizada'; end if;
  select * into p from public.ti_equipamentos where id = a.ligado_a;

  perform set_config('ti.motivo_vinculo', 'trocado pela plaqueta ' || r.plaqueta || coalesce(': ' || v_mot, ''), true);
  update public.ti_equipamentos set ligado_anterior = ligado_a, ligado_a = null where id = a.id;

  perform set_config('ti.motivo_vinculo', 'no lugar da plaqueta ' || a.plaqueta || coalesce(': ' || v_mot, ''), true);
  perform set_config('ti.motivo', 'Substituindo a plaqueta ' || a.plaqueta || ' em ' || public.ti_equip_rotulo(p.id), true);
  update public.ti_equipamentos set ligado_a = p.id, filial_id = p.filial_id, setor_id = p.setor_id, situacao = 'em_uso' where id = r.id;
  perform set_config('ti.motivo_vinculo', '', true);

  perform public.registrar_atividade('patrimonio', 'trocou_periferico', p.filial_id,
    jsonb_build_object('principal', p.id, 'saiu', a.id, 'entrou', r.id, 'motivo', v_mot));
end $$;

-- mover: opção de levar os periféricos junto
drop function if exists public.ti_mover_equipamento(bigint, smallint, smallint, text, text, bigint);
create function public.ti_mover_equipamento(p_id bigint, p_filial smallint, p_setor smallint, p_situacao text, p_motivo text,
  p_terceiro bigint default null, p_levar_perifericos boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_terceiro text; v_motivo text := coalesce(trim(p_motivo), '');
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  if p_situacao = 'mobilizado' then raise exception 'mobilizar só pelo chamado'; end if;
  if p_terceiro is not null then
    if p_situacao is distinct from 'manutencao' then raise exception 'terceiro só com a situação Em manutenção'; end if;
    select coalesce(empresa || ' · ', '') || nome into v_terceiro from public.ti_tecnicos where id = p_terceiro;
    if v_terceiro is null then raise exception 'terceiro não encontrado'; end if;
    v_motivo := 'Enviado para ' || v_terceiro || case when v_motivo <> '' then ': ' || v_motivo else '' end;
  end if;
  perform set_config('ti.motivo', v_motivo, true);
  update public.ti_equipamentos
     set filial_id = coalesce(p_filial, filial_id), setor_id = p_setor, situacao = coalesce(p_situacao, situacao),
         terceiro_id = case when coalesce(p_situacao, situacao) = 'manutencao' then coalesce(p_terceiro, terceiro_id) end,
         terceiro_desde = case when p_terceiro is not null and p_terceiro is distinct from terceiro_id then now()
                               when coalesce(p_situacao, situacao) = 'manutencao' then terceiro_desde end
   where id = p_id;
  if p_levar_perifericos then
    perform set_config('ti.motivo', 'Acompanhou ' || public.ti_equip_rotulo(p_id) || case when v_motivo <> '' then ': ' || v_motivo else '' end, true);
    update public.ti_equipamentos set filial_id = coalesce(p_filial, filial_id), setor_id = p_setor
     where ligado_a = p_id and (filial_id is distinct from coalesce(p_filial, filial_id) or setor_id is distinct from p_setor);
  end if;
  perform public.registrar_atividade('patrimonio', 'moveu_equipamento', p_filial, jsonb_build_object('equipamento', p_id, 'motivo', v_motivo, 'com_perifericos', p_levar_perifericos));
end $$;

revoke all on function public.ti_mover_equipamento(bigint, smallint, smallint, text, text, bigint, boolean) from public, anon;
revoke all on function public.ti_ligar_equipamento(bigint, bigint, boolean) from public, anon;
revoke all on function public.ti_trocar_periferico(bigint, bigint, text) from public, anon;
revoke all on function public.ti_equip_rotulo(bigint) from public, anon;
grant execute on function public.ti_mover_equipamento(bigint, smallint, smallint, text, text, bigint, boolean) to authenticated, service_role;
grant execute on function public.ti_ligar_equipamento(bigint, bigint, boolean) to authenticated, service_role;
grant execute on function public.ti_trocar_periferico(bigint, bigint, text) to authenticated, service_role;
grant execute on function public.ti_equip_rotulo(bigint) to authenticated, service_role;
