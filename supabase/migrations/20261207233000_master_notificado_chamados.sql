-- O master (responsável técnico de TI) é avisado de tudo nos chamados:
-- chamado novo (já era), toda mensagem, toda mudança de situação, responsável ou prioridade feita por outra pessoa.
create or replace function public.comentar_chamado(p_id bigint, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.chamados;
  eu uuid := (select auth.uid());
begin
  select * into c from public.chamados where id = p_id;
  if not found or not public.pode_ver_chamado(c.solicitante_id, c.filial_id, c.setor_id) then
    raise exception 'sem acesso a este chamado';
  end if;
  insert into public.chamado_mensagens (chamado_id, autor_id, texto) values (p_id, eu, trim(p_texto));
  update public.chamados set atualizado_em = now() where id = p_id;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select distinct x, 'chamado_resposta', 'Nova mensagem no chamado #' || p_id, c.titulo || ' · ' || left(trim(p_texto), 120), '/area/ti'
  from (
    select c.solicitante_id as x
    union select u.id from public.usuarios u where u.papel = 'master' and u.status = 'ativo'
    union select e from public.equipe_ti() e where c.responsavel_id is null or e = c.responsavel_id
  ) d
  where x <> eu;
end;
$$;

create or replace function public.atualizar_chamado(p_id bigint, p_status text default null, p_responsavel_id uuid default null, p_prioridade text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.chamados;
  v_eu uuid := (select auth.uid());
  v_nome text;
  v_txt text;
begin
  if not public.tem_acesso('ti', 'gerenciar') then
    raise exception 'apenas a equipe de TI altera chamados';
  end if;
  select * into c from public.chamados where id = p_id;
  if not found then raise exception 'chamado não encontrado'; end if;

  update public.chamados set
    status = coalesce(p_status, status),
    responsavel_id = coalesce(p_responsavel_id, responsavel_id),
    prioridade = coalesce(p_prioridade, prioridade),
    atualizado_em = now(),
    resolvido_em = case when coalesce(p_status, status) = 'resolvido' then coalesce(resolvido_em, now())
                        when coalesce(p_status, status) in ('aberto', 'em_andamento', 'aguardando') then null
                        else resolvido_em end
  where id = p_id;

  if p_status is not null and p_status <> c.status and c.solicitante_id <> v_eu then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (c.solicitante_id, 'chamado_status',
            'Chamado #' || p_id || ': ' || replace(p_status, '_', ' '), c.titulo, '/area/ti');
  end if;

  -- responsável técnico (master) acompanha toda mudança feita por outra pessoa
  if (p_status is not null and p_status <> c.status) or (p_responsavel_id is not null and p_responsavel_id is distinct from c.responsavel_id)
     or (p_prioridade is not null and p_prioridade <> c.prioridade) then
    select nome_completo into v_nome from public.usuarios where id = v_eu;
    v_txt := concat_ws(' · ',
      case when p_status is not null and p_status <> c.status then 'situação: ' || replace(p_status, '_', ' ') end,
      case when p_responsavel_id is not null and p_responsavel_id is distinct from c.responsavel_id
           then 'responsável: ' || coalesce((select split_part(nome_completo, ' ', 1) from public.usuarios where id = p_responsavel_id), '—') end,
      case when p_prioridade is not null and p_prioridade <> c.prioridade then 'prioridade: ' || p_prioridade end);
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    select u.id, 'chamado_status', 'Chamado #' || p_id || ' atualizado', c.titulo || ' · ' || v_txt || ' (' || coalesce(split_part(v_nome, ' ', 1), '') || ')', '/area/ti'
    from public.usuarios u
    where u.papel = 'master' and u.status = 'ativo' and u.id <> v_eu and u.id <> c.solicitante_id;
  end if;

  perform public.registrar_atividade('ti', 'atualizou_chamado', c.filial_id,
    jsonb_build_object('chamado', p_id, 'status', p_status, 'responsavel', p_responsavel_id, 'prioridade', p_prioridade));
end;
$$;
