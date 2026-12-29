-- Excluir equipamento: só o master, com motivo; cópia completa fica em ti_equip_excluidos.
create table if not exists public.ti_equip_excluidos (
  id bigint generated always as identity primary key,
  equipamento_id bigint not null,
  plaqueta text not null,
  tipo text,
  descricao text,
  filial_id smallint,
  motivo text not null check (length(trim(motivo)) >= 5),
  dados jsonb not null,
  excluido_por uuid,
  excluido_nome text,
  excluido_em timestamptz not null default now()
);
alter table public.ti_equip_excluidos enable row level security;
drop policy if exists ti_excluidos_ver on public.ti_equip_excluidos;
create policy ti_excluidos_ver on public.ti_equip_excluidos for select to authenticated
  using ((select public.sou_master()) or (select public.tem_acesso('patrimonio', 'gerenciar')));
revoke insert, update, delete on public.ti_equip_excluidos from anon, authenticated;

create or replace function public.ti_excluir_equipamento(p_id bigint, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.ti_equipamentos; v_eu uuid := (select auth.uid()); v_nome text; v_dados jsonb;
begin
  if not public.sou_master() then raise exception 'só o master pode excluir equipamento'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then raise exception 'escreva o motivo da exclusão'; end if;
  select * into e from public.ti_equipamentos where id = p_id for update;
  if not found then raise exception 'equipamento não encontrado'; end if;
  select nome_completo into v_nome from public.usuarios where id = v_eu;
  v_dados := jsonb_build_object(
    'equipamento', to_jsonb(e),
    'movimentacoes', (select coalesce(jsonb_agg(to_jsonb(m) order by m.id), '[]') from public.ti_movimentacoes m where m.equipamento_id = p_id),
    'despesas', (select coalesce(jsonb_agg(to_jsonb(d) order by d.id), '[]') from public.ti_despesas d where d.equipamento_id = p_id),
    'pecas', (select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]') from public.ti_componentes c where c.equipamento_id = p_id),
    'fotos', (select coalesce(jsonb_agg(to_jsonb(f) order by f.id), '[]') from public.ti_fotos f where f.equipamento_id = p_id),
    'agenda', (select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]') from public.ti_eventos v where v.equipamento_id = p_id),
    'chamados', (select coalesce(jsonb_agg(c.id order by c.id), '[]') from public.chamados c where c.equipamento_id = p_id),
    'perifericos', (select coalesce(jsonb_agg(x.plaqueta order by x.plaqueta), '[]') from public.ti_equipamentos x where x.ligado_a = p_id));
  insert into public.ti_equip_excluidos (equipamento_id, plaqueta, tipo, descricao, filial_id, motivo, dados, excluido_por, excluido_nome)
  values (p_id, e.plaqueta, e.tipo, nullif(concat_ws(' ', e.marca, e.modelo), ''), e.filial_id, trim(p_motivo), v_dados, v_eu, v_nome);
  update public.chamados set equipamento_id = null where equipamento_id = p_id;
  perform set_config('ti.motivo_vinculo', 'principal excluído', true);
  update public.ti_equipamentos set ligado_a = null where ligado_a = p_id;
  update public.ti_equipamentos set ligado_anterior = null where ligado_anterior = p_id;
  delete from public.ti_eventos where equipamento_id = p_id;
  delete from public.ti_fotos where equipamento_id = p_id;
  delete from public.ti_componentes where equipamento_id = p_id;
  delete from public.ti_despesas where equipamento_id = p_id;
  delete from public.ti_movimentacoes where equipamento_id = p_id;
  delete from public.ti_equipamentos where id = p_id;
  perform public.registrar_atividade('patrimonio', 'excluiu_equipamento', e.filial_id, jsonb_build_object('plaqueta', e.plaqueta, 'motivo', trim(p_motivo)));
end $$;
revoke all on function public.ti_excluir_equipamento(bigint, text) from public, anon;
grant execute on function public.ti_excluir_equipamento(bigint, text) to authenticated, service_role;
