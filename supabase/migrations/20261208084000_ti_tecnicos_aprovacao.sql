-- Técnicos (internos e terceiros), envio para terceiro e aprovação do atendimento pelo master

create table public.ti_tecnicos (
  id bigint generated always as identity primary key,
  tipo text not null default 'terceiro' check (tipo in ('interno', 'terceiro')),
  nome text not null check (length(trim(nome)) >= 2),
  empresa text,
  documento text,
  telefone text,
  email text,
  especialidade text,
  observacao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.ti_tecnicos enable row level security;
create policy ti_tecnicos_ver on public.ti_tecnicos for select to authenticated
  using ((select public.tem_acesso('ti', 'lancar')) or (select public.tem_acesso('patrimonio', 'ver')));
create policy ti_tecnicos_ins on public.ti_tecnicos for insert to authenticated
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_tecnicos_upd on public.ti_tecnicos for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar'))) with check ((select public.tem_acesso('patrimonio', 'gerenciar')));

-- Equipamento enviado para terceiro (manutenção externa)
alter table public.ti_equipamentos
  add column terceiro_id bigint references public.ti_tecnicos(id),
  add column terceiro_desde timestamptz;
create index on public.ti_equipamentos (terceiro_id);

drop function public.ti_mover_equipamento(bigint, smallint, smallint, text, text);
create or replace function public.ti_mover_equipamento(p_id bigint, p_filial smallint, p_setor smallint, p_situacao text, p_motivo text, p_terceiro bigint default null)
returns void language plpgsql security definer set search_path = ''
as $$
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
  perform public.registrar_atividade('patrimonio', 'moveu_equipamento', p_filial, jsonb_build_object('equipamento', p_id, 'motivo', v_motivo));
end;
$$;
revoke execute on function public.ti_mover_equipamento(bigint, smallint, smallint, text, text, bigint) from public, anon;
grant execute on function public.ti_mover_equipamento(bigint, smallint, smallint, text, text, bigint) to authenticated;

-- Chamado: técnico que atendeu + aprovação do master
alter table public.chamados
  add column tecnico_id bigint references public.ti_tecnicos(id),
  add column aprovacao text check (aprovacao in ('pendente', 'aprovado', 'reprovado')),
  add column aprovado_por uuid references public.usuarios(id),
  add column aprovado_em timestamptz,
  add column aprovacao_motivo text;
create index on public.chamados (tecnico_id);
create index on public.chamados (aprovado_por);
create index on public.chamados (aprovacao) where aprovacao = 'pendente';

create or replace function public.definir_tecnico_chamado(p_id bigint, p_tecnico bigint)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.tem_acesso('ti', 'gerenciar') then raise exception 'sem acesso'; end if;
  update public.chamados set tecnico_id = p_tecnico, atualizado_em = now() where id = p_id;
end;
$$;

-- Ao resolver, fica aguardando a aprovação do master (se o próprio master resolver, já sai aprovado)
create or replace function public.chamado_pede_aprovacao()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'resolvido' and old.status is distinct from 'resolvido' then
    if public.sou_master() then
      new.aprovacao := 'aprovado'; new.aprovado_por := (select auth.uid()); new.aprovado_em := now();
    else
      new.aprovacao := 'pendente'; new.aprovado_por := null; new.aprovado_em := null;
    end if;
  elsif new.status <> 'resolvido' and new.aprovacao = 'pendente' then
    new.aprovacao := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.chamado_pede_aprovacao() from public, anon, authenticated;
create trigger chamados_pede_aprovacao before update of status on public.chamados
  for each row execute function public.chamado_pede_aprovacao();

create or replace function public.aprovar_atendimento(p_id bigint, p_aprovar boolean, p_motivo text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_ch public.chamados;
begin
  if not public.sou_master() then raise exception 'só o master aprova'; end if;
  select * into v_ch from public.chamados where id = p_id for update;
  if not found or v_ch.status <> 'resolvido' then raise exception 'o chamado não está resolvido'; end if;
  if not p_aprovar and length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'escreva o motivo'; end if;

  if p_aprovar then
    update public.chamados set aprovacao = 'aprovado', aprovado_por = (select auth.uid()), aprovado_em = now(), aprovacao_motivo = nullif(trim(p_motivo), '')
     where id = p_id;
  else
    update public.chamados set status = 'em_andamento', atualizado_em = now() where id = p_id;
    update public.chamados set aprovacao = 'reprovado', aprovado_por = (select auth.uid()), aprovado_em = now(), aprovacao_motivo = trim(p_motivo)
     where id = p_id;
  end if;

  insert into public.chamado_mensagens (chamado_id, autor_id, texto)
  values (p_id, (select auth.uid()), case when p_aprovar then '✔ Atendimento aprovado' else '✖ Atendimento reprovado: ' || trim(p_motivo) end
          || case when p_aprovar and nullif(trim(p_motivo), '') is not null then ': ' || trim(p_motivo) else '' end);

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select u, 'chamado', case when p_aprovar then 'Chamado #' || p_id || ' aprovado' else 'Chamado #' || p_id || ' reprovado' end,
         case when p_aprovar then v_ch.titulo else trim(p_motivo) end, '/area/ti?chamado=' || p_id
  from (select v_ch.responsavel_id u union select v_ch.solicitante_id) x
  where u is not null and u <> (select auth.uid());
end;
$$;

revoke execute on function public.definir_tecnico_chamado(bigint, bigint) from public, anon;
revoke execute on function public.aprovar_atendimento(bigint, boolean, text) from public, anon;
grant execute on function public.definir_tecnico_chamado(bigint, bigint) to authenticated;
grant execute on function public.aprovar_atendimento(bigint, boolean, text) to authenticated;
