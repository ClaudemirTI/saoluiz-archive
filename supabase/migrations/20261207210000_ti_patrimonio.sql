-- Ecossistema de TI · Fase 1: Patrimônio (equipamentos com plaqueta/QR), setores, histórico, despesas
-- e chamados ligados ao equipamento. Visibilidade por filial e setor:
--   equipe de TI vê tudo; gerente vê todos os setores das filiais dele; demais veem só os setores marcados.

insert into public.aplicacoes (id, nome, grupo, ordem) values ('patrimonio', 'Patrimônio de TI', 'Administrativo', 61)
on conflict (id) do nothing;

-- ---------- Setores ----------
create table public.setores (
  id smallint generated always as identity primary key,
  nome text not null unique check (length(trim(nome)) >= 2),
  ativo boolean not null default true
);
insert into public.setores (nome) values
  ('Frente de caixa'), ('Hortifruti'), ('Açougue'), ('Padaria'), ('Frios e laticínios'), ('Mercearia'),
  ('Depósito'), ('Recebimento'), ('Escritório'), ('Gerência'), ('CPD / TI'), ('Financeiro'), ('RH / DP'),
  ('Diretoria'), ('Prevenção de perdas'), ('Estacionamento');

create table public.usuario_setores (
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  setor_id smallint not null references public.setores(id),
  primary key (usuario_id, setor_id)
);
create index on public.usuario_setores (setor_id);

alter table public.setores enable row level security;
alter table public.usuario_setores enable row level security;
create policy setores_ver on public.setores for select to authenticated using (true);
create policy setores_ger on public.setores for all to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar'))) with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy usuario_setores_ver on public.usuario_setores for select to authenticated
  using (usuario_id = (select auth.uid()) or (select public.sou_master()));

-- Setores que eu enxergo: equipe de TI, master, diretoria e gerente = todos; os demais = os marcados
create or replace function public.meus_setores()
returns setof smallint
language sql
stable
security definer
set search_path = ''
as $$
  select s.id from public.setores s
  where public.tem_acesso('ti', 'gerenciar') or public.meu_papel()::text in ('master', 'diretor', 'gestor', 'gerente_loja')
  union
  select us.setor_id from public.usuario_setores us where us.usuario_id = (select auth.uid()) and public.sou_ativo();
$$;

create or replace function public.definir_setores(p_usuario uuid, p_setores smallint[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.sou_master() then raise exception 'apenas o master'; end if;
  delete from public.usuario_setores where usuario_id = p_usuario;
  insert into public.usuario_setores (usuario_id, setor_id) select p_usuario, unnest(coalesce(p_setores, '{}'));
  perform public.registrar_atividade('portal', 'alterou_setores', null, jsonb_build_object('usuario_id', p_usuario, 'setores', p_setores));
end;
$$;

-- ---------- Equipamentos ----------
create table public.ti_equipamentos (
  id bigint generated always as identity primary key,
  plaqueta text not null unique check (length(trim(plaqueta)) >= 1),
  tipo text not null check (tipo in ('computador', 'notebook', 'monitor', 'impressora', 'impressora_etiqueta', 'pdv', 'balanca', 'coletor',
                                     'celular', 'tablet', 'camera', 'dvr', 'roteador', 'switch', 'nobreak', 'servidor', 'leitor', 'outro')),
  marca text,
  modelo text,
  numero_serie text,
  descricao text,
  filial_id smallint not null references public.filiais(id),
  setor_id smallint references public.setores(id),
  responsavel text,
  compra_data date,
  compra_valor numeric(12,2) check (compra_valor is null or compra_valor >= 0),
  compra_nota text,
  fornecedor text,
  garantia_ate date,
  situacao text not null default 'em_uso' check (situacao in ('em_uso', 'reserva', 'manutencao', 'baixado')),
  observacao text,
  foto_path text,
  criado_por uuid references public.usuarios(id) default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index on public.ti_equipamentos (filial_id, setor_id);
create index on public.ti_equipamentos (setor_id);
create index on public.ti_equipamentos (criado_por);

create table public.ti_movimentacoes (
  id bigint generated always as identity primary key,
  equipamento_id bigint not null references public.ti_equipamentos(id),
  tipo text not null check (tipo in ('cadastro', 'movimentacao', 'situacao', 'edicao')),
  de_filial smallint references public.filiais(id),
  de_setor smallint references public.setores(id),
  para_filial smallint references public.filiais(id),
  para_setor smallint references public.setores(id),
  situacao text,
  motivo text,
  feito_por uuid references public.usuarios(id),
  feito_nome text,
  feito_em timestamptz not null default now()
);
create index on public.ti_movimentacoes (equipamento_id, feito_em desc);
create index on public.ti_movimentacoes (de_filial); create index on public.ti_movimentacoes (para_filial);
create index on public.ti_movimentacoes (de_setor); create index on public.ti_movimentacoes (para_setor);
create index on public.ti_movimentacoes (feito_por);

create table public.ti_despesas (
  id bigint generated always as identity primary key,
  equipamento_id bigint not null references public.ti_equipamentos(id),
  chamado_id bigint references public.chamados(id),
  data date not null default current_date,
  tipo text not null default 'peca' check (tipo in ('peca', 'servico', 'outro')),
  descricao text not null check (length(trim(descricao)) >= 2),
  valor numeric(12,2) not null check (valor >= 0),
  fornecedor text,
  nota text,
  lancado_por uuid not null default auth.uid() references public.usuarios(id),
  lancado_nome text,
  lancado_em timestamptz not null default now()
);
create index on public.ti_despesas (equipamento_id, data desc);
create index on public.ti_despesas (chamado_id);
create index on public.ti_despesas (lancado_por);

-- Chamado ligado ao equipamento e ao setor
alter table public.chamados add column equipamento_id bigint references public.ti_equipamentos(id), add column setor_id smallint references public.setores(id);
create index on public.chamados (equipamento_id);
create index on public.chamados (setor_id);
create index on public.chamados (filial_id);

-- Quem enxerga um equipamento (filial + setor)
create or replace function public.pode_ver_local(p_filial smallint, p_setor smallint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.tem_acesso('ti', 'gerenciar')
      or (p_filial in (select public.minhas_filiais())
          and (p_setor is null and public.meu_papel()::text in ('master', 'diretor', 'gestor', 'gerente_loja')
               or p_setor in (select public.meus_setores())));
$$;

alter table public.ti_equipamentos enable row level security;
alter table public.ti_movimentacoes enable row level security;
alter table public.ti_despesas enable row level security;
create policy ti_equip_ver on public.ti_equipamentos for select to authenticated
  using ((select public.tem_acesso('patrimonio', 'ver')) and public.pode_ver_local(filial_id, setor_id));
create policy ti_equip_ins on public.ti_equipamentos for insert to authenticated with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_equip_upd on public.ti_equipamentos for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar'))) with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_mov_ver on public.ti_movimentacoes for select to authenticated
  using (exists (select 1 from public.ti_equipamentos e where e.id = equipamento_id));
create policy ti_desp_ver on public.ti_despesas for select to authenticated
  using (exists (select 1 from public.ti_equipamentos e where e.id = equipamento_id));
create policy ti_desp_ins on public.ti_despesas for insert to authenticated
  with check ((select public.tem_acesso('patrimonio', 'gerenciar')) or (select public.tem_acesso('ti', 'gerenciar')));
create policy ti_desp_upd on public.ti_despesas for update to authenticated
  using ((select public.tem_acesso('patrimonio', 'gerenciar'))) with check ((select public.tem_acesso('patrimonio', 'gerenciar')));
create policy ti_desp_del on public.ti_despesas for delete to authenticated using ((select public.tem_acesso('patrimonio', 'gerenciar')));

-- Histórico automático: cadastro, mudança de lugar e de situação; nome de quem lançou a despesa
create or replace function public.ti_registrar_movimento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_nome text; v_eu uuid := (select auth.uid());
begin
  select nome_completo into v_nome from public.usuarios where id = v_eu;
  if tg_op = 'INSERT' then
    insert into public.ti_movimentacoes (equipamento_id, tipo, para_filial, para_setor, situacao, feito_por, feito_nome)
    values (new.id, 'cadastro', new.filial_id, new.setor_id, new.situacao, v_eu, v_nome);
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
  end if;
  return new;
end;
$$;
revoke execute on function public.ti_registrar_movimento() from anon, authenticated, public;
create trigger ti_equip_cadastro after insert on public.ti_equipamentos for each row execute function public.ti_registrar_movimento();
create trigger ti_equip_mudanca before update on public.ti_equipamentos for each row execute function public.ti_registrar_movimento();

create or replace function public.ti_nome_despesa()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select nome_completo into new.lancado_nome from public.usuarios where id = new.lancado_por;
  return new;
end;
$$;
revoke execute on function public.ti_nome_despesa() from anon, authenticated, public;
create trigger ti_despesas_nome before insert on public.ti_despesas for each row execute function public.ti_nome_despesa();

-- Mover / mudar situação com motivo (o motivo vai para o histórico)
create or replace function public.ti_mover_equipamento(p_id bigint, p_filial smallint, p_setor smallint, p_situacao text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.tem_acesso('patrimonio', 'gerenciar') then raise exception 'sem acesso'; end if;
  perform set_config('ti.motivo', coalesce(trim(p_motivo), ''), true);
  update public.ti_equipamentos set filial_id = coalesce(p_filial, filial_id), setor_id = p_setor, situacao = coalesce(p_situacao, situacao)
  where id = p_id;
  perform public.registrar_atividade('patrimonio', 'moveu_equipamento', p_filial, jsonb_build_object('equipamento', p_id, 'motivo', p_motivo));
end;
$$;
revoke execute on function public.ti_mover_equipamento(bigint, smallint, smallint, text, text) from anon, public;
grant execute on function public.ti_mover_equipamento(bigint, smallint, smallint, text, text) to authenticated;

-- ---------- Chamados: quem vê, abrir com equipamento ----------
create or replace function public.pode_ver_chamado(p_solicitante uuid, p_filial smallint, p_setor smallint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_solicitante = (select auth.uid())
      or public.tem_acesso('ti', 'gerenciar')
      or (p_filial is not null and (p_setor is not null or public.meu_papel()::text in ('master', 'diretor', 'gestor', 'gerente_loja'))
          and public.pode_ver_local(p_filial, p_setor));
$$;

drop policy chamados_ver on public.chamados;
create policy chamados_ver on public.chamados for select to authenticated
  using (public.pode_ver_chamado(solicitante_id, filial_id, setor_id));
drop policy chamado_mensagens_ver on public.chamado_mensagens;
create policy chamado_mensagens_ver on public.chamado_mensagens for select to authenticated
  using (exists (select 1 from public.chamados c where c.id = chamado_id));

drop function public.abrir_chamado(text, text, text, text, smallint);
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
revoke execute on function public.abrir_chamado(text, text, text, text, smallint, bigint, smallint) from anon, public;
grant execute on function public.abrir_chamado(text, text, text, text, smallint, bigint, smallint) to authenticated;

-- quem vê o chamado também pode comentar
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

  if not public.tem_acesso('ti', 'gerenciar') then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    select e, 'chamado_resposta', 'Resposta no chamado #' || p_id, c.titulo, '/area/ti'
    from public.equipe_ti() e
    where e <> eu and (c.responsavel_id is null or e = c.responsavel_id);
  end if;
  if eu <> c.solicitante_id then
    insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link)
    values (c.solicitante_id, 'chamado_resposta', 'Nova mensagem no chamado #' || p_id, c.titulo, '/area/ti');
  end if;
end;
$$;

create or replace function public.nomes_chamado(p_ids uuid[])
returns table (id uuid, nome_completo text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nome_completo from public.usuarios u
  where u.id = any(p_ids)
    and exists (
      select 1 from public.chamados c
      where public.pode_ver_chamado(c.solicitante_id, c.filial_id, c.setor_id)
        and (c.solicitante_id = u.id or c.responsavel_id = u.id
             or exists (select 1 from public.chamado_mensagens m where m.chamado_id = c.id and m.autor_id = u.id))
    );
$$;

-- ---------- Modelos de acesso ----------
create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'        then '{"loja":"gerenciar","hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar","patrimonio":"gerenciar"}'
    when 'diretor'       then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar","patrimonio":"ver"}'
    when 'gestor'        then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'financeiro'    then '{"hortifruti":"ver","estoque_hort":"ver","entrada_nf":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar"}'
    when 'contabilidade' then '{"estoque_hort":"ver","entrada_nf":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'controladoria' then '{"estoque_hort":"ver","entrada_nf":"ver","hortifruti":"ver","recebimento":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'gerente_loja'  then '{"loja":"gerenciar","hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'rh'            then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'            then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'            then '{"ti":"gerenciar","patrimonio":"gerenciar"}'
    when 'comprador'     then '{"hortifruti":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'    then '{"estoque_hort":"lancar"}'
    when 'lancador_nf'   then '{"estoque_hort":"lancar","entrada_nf":"lancar"}'
    when 'conferente'    then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;
