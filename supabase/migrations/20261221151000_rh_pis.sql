-- PIS/NIS do colaborador (o relógio de ponto Topdata identifica a pessoa pelo PIS no AFD).
-- Vem do relatório de documentação (CPF) da folha; também editável na ficha.
alter table public.rh_colaboradores add column if not exists pis text;
alter table public.rh_colaboradores drop constraint if exists rh_colaboradores_pis_formato;
alter table public.rh_colaboradores add constraint rh_colaboradores_pis_formato check (pis is null or pis ~ '^\d{11}$');
create unique index if not exists rh_colaboradores_pis_unico on public.rh_colaboradores (pis) where pis is not null;

CREATE OR REPLACE FUNCTION public.rh_importar(p_tipo text, p_linhas jsonb, p_empresa jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l jsonb; v_novos int := 0; v_atual int := 0; v_emp bigint; v_nome text; v_cargo text; v_fil smallint; v_pulados jsonb := '[]'::jsonb; v_quem text;
begin
  if not public.tem_acesso('rh', 'gerenciar') then raise exception 'sem permissão'; end if;
  if p_tipo not in ('cargos', 'cpf', 'ctps', 'admissao', 'escala', 'relacao') then raise exception 'tipo inválido'; end if;
  if p_empresa is not null and nullif(p_empresa->>'razao_social', '') is not null then
    if nullif(p_empresa->>'cnpj', '') is not null then
      insert into public.rh_empresas (codigo, razao_social, cnpj) values (p_empresa->>'codigo', p_empresa->>'razao_social', p_empresa->>'cnpj')
      on conflict (cnpj) do update set codigo = coalesce(excluded.codigo, rh_empresas.codigo) returning id into v_emp;
    else
      select id into v_emp from public.rh_empresas where razao_social = p_empresa->>'razao_social' limit 1;
      if v_emp is null then insert into public.rh_empresas (codigo, razao_social) values (p_empresa->>'codigo', p_empresa->>'razao_social') returning id into v_emp; end if;
    end if;
  end if;
  for l in select * from jsonb_array_elements(p_linhas) loop
    v_nome := upper(trim(l->>'nome'));
    v_cargo := nullif(upper(trim(l->>'cargo')), '');
    v_fil := case when p_tipo in ('cargos', 'relacao', 'escala') then nullif(l->>'filial_id', '')::smallint end;
    begin
    if nullif(l->>'id', '') is null then
      insert into public.rh_colaboradores (nome, matricula, empresa_id, cargo, setor, salario, filial_id, lotacao_empresa, cpf, pis, ctps, admissao,
        turno, dias_trabalho, dias_repouso, entrada, intervalo_inicio, intervalo_fim, saida, domingo_inicio, domingo_fim)
      values (v_nome, nullif(trim(l->>'matricula'), ''), v_emp,
        case when p_tipo in ('cargos', 'relacao') then v_cargo end,
        case when p_tipo in ('cargos', 'escala') then nullif(trim(l->>'setor'), '') end,
        case when p_tipo = 'cargos' then (l->>'salario')::numeric end,
        v_fil, false,
        case when p_tipo in ('cpf', 'relacao') then nullif(l->>'cpf', '') end,
        case when p_tipo = 'cpf' then nullif(l->>'pis', '') end,
        case when p_tipo = 'ctps' then nullif(trim(l->>'ctps'), '') end,
        case when p_tipo in ('admissao', 'relacao') then nullif(l->>'admissao', '')::date end,
        case when p_tipo = 'escala' then nullif(trim(l->>'turno'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'dias_trabalho'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'dias_repouso'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'entrada'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'intervalo_inicio'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'intervalo_fim'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'saida'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'domingo_inicio'), '') end,
        case when p_tipo = 'escala' then nullif(trim(l->>'domingo_fim'), '') end);
      v_novos := v_novos + 1;
    else
      update public.rh_colaboradores c set
        nome = case when length(v_nome) > length(c.nome) then v_nome else c.nome end,
        matricula = coalesce(nullif(trim(l->>'matricula'), ''), c.matricula),
        empresa_id = coalesce(v_emp, c.empresa_id),
        cargo = case
          when p_tipo = 'cargos' then coalesce(v_cargo, c.cargo)
          when p_tipo = 'relacao' then case when v_cargo is null or (c.cargo is not null and upper(c.cargo) like v_cargo || '%') then c.cargo else v_cargo end
          else c.cargo end,
        setor = case when p_tipo in ('cargos', 'escala') then coalesce(nullif(trim(l->>'setor'), ''), c.setor) else c.setor end,
        turno = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'turno'), ''), c.turno) else c.turno end,
        dias_trabalho = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'dias_trabalho'), ''), c.dias_trabalho) else c.dias_trabalho end,
        dias_repouso = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'dias_repouso'), ''), c.dias_repouso) else c.dias_repouso end,
        entrada = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'entrada'), ''), c.entrada) else c.entrada end,
        intervalo_inicio = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'intervalo_inicio'), ''), c.intervalo_inicio) else c.intervalo_inicio end,
        intervalo_fim = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'intervalo_fim'), ''), c.intervalo_fim) else c.intervalo_fim end,
        saida = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'saida'), ''), c.saida) else c.saida end,
        domingo_inicio = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'domingo_inicio'), ''), c.domingo_inicio) else c.domingo_inicio end,
        domingo_fim = case when p_tipo = 'escala' then coalesce(nullif(trim(l->>'domingo_fim'), ''), c.domingo_fim) else c.domingo_fim end,
        salario = case when p_tipo = 'cargos' then coalesce((l->>'salario')::numeric, c.salario) else c.salario end,
        filial_id = case when p_tipo = 'escala' then coalesce(c.filial_id, case when c.lotacao_empresa then null else v_fil end) else coalesce(v_fil, c.filial_id) end,
        lotacao_empresa = case when v_fil is not null and p_tipo <> 'escala' then false else c.lotacao_empresa end,
        cpf = case when p_tipo in ('cpf', 'relacao') then coalesce(nullif(l->>'cpf', ''), c.cpf) else c.cpf end,
        pis = case when p_tipo = 'cpf' then coalesce(nullif(l->>'pis', ''), c.pis) else c.pis end,
        ctps = case when p_tipo = 'ctps' then coalesce(nullif(trim(l->>'ctps'), ''), c.ctps) else c.ctps end,
        admissao = case when p_tipo in ('admissao', 'relacao') then coalesce(nullif(l->>'admissao', '')::date, c.admissao) else c.admissao end
      where c.id = (l->>'id')::bigint;
      v_atual := v_atual + 1;
    end if;
    exception when unique_violation then
      select c.nome into v_quem from public.rh_colaboradores c
       where (nullif(l->>'cpf', '') is not null and c.cpf = l->>'cpf')
          or (nullif(l->>'pis', '') is not null and c.pis = l->>'pis')
          or (nullif(trim(l->>'matricula'), '') is not null and c.matricula = trim(l->>'matricula') and c.empresa_id is not distinct from v_emp)
       limit 1;
      v_pulados := v_pulados || jsonb_build_object('nome', v_nome, 'motivo', case when v_quem is not null then 'CPF, PIS ou matrícula já é de ' || v_quem else 'CPF, PIS ou matrícula repetido' end);
    end;
  end loop;
  perform public.registrar_atividade('rh', 'importou_planilha', null, jsonb_build_object('tipo', p_tipo, 'novos', v_novos, 'atualizados', v_atual, 'pulados', jsonb_array_length(v_pulados), 'empresa', v_emp));
  return jsonb_build_object('novos', v_novos, 'atualizados', v_atual, 'pulados', v_pulados);
end $function$;
