-- Todo chamado é de um equipamento (menos Sistema e Acesso / senha).
create or replace function public.abrir_chamado(p_titulo text, p_descricao text, p_categoria text, p_prioridade text, p_filial_id smallint,
                                                p_equipamento_id bigint default null, p_setor_id smallint default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_nome text;
  v_filial smallint := p_filial_id;
  v_setor smallint := p_setor_id;
  v_eq public.ti_equipamentos;
begin
  if not public.tem_acesso('ti', 'lancar') then raise exception 'sem acesso para abrir chamado'; end if;
  if p_equipamento_id is null and p_categoria not in ('sistema', 'acesso') then
    raise exception 'escolha o equipamento do chamado';
  end if;
  if p_equipamento_id is not null then
    select * into v_eq from public.ti_equipamentos where id = p_equipamento_id;
    if not found or not public.pode_ver_local(v_eq.filial_id, v_eq.setor_id) then raise exception 'equipamento não encontrado'; end if;
    v_filial := v_eq.filial_id; v_setor := v_eq.setor_id;
  end if;
  insert into public.chamados (titulo, descricao, categoria, prioridade, filial_id, solicitante_id, equipamento_id, setor_id)
  values (trim(p_titulo), trim(p_descricao), p_categoria, coalesce(p_prioridade, 'media'), v_filial, (select auth.uid()), p_equipamento_id, v_setor)
  returning id into v_id;

  select nome_completo into v_nome from public.usuarios where id = (select auth.uid());
  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link, referencia_id)
  select e, 'chamado_novo', 'Novo chamado #' || v_id || ' (' || coalesce(p_prioridade, 'media') || ')',
         trim(p_titulo) || coalesce(' · ' || v_eq.plaqueta, '') || ' · ' || coalesce(v_nome, ''), '/area/ti', null
  from public.equipe_ti() e where e <> (select auth.uid());

  perform public.registrar_atividade('ti', 'abriu_chamado', v_filial, jsonb_build_object('chamado', v_id, 'equipamento', p_equipamento_id));
  return v_id;
end;
$$;
