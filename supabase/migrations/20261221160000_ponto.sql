-- ⏱️ Relógio de Ponto: batidas dos relógios (AFD), ligadas ao colaborador do RH.
-- Relógios antigos (Portaria 1510) identificam a pessoa pelo PIS; os novos (671) pelo CPF.
-- Acesso: app 'ponto' — RH e DP gerenciam, diretoria vê, master tudo.

insert into public.aplicacoes (id, nome, grupo, ordem) values ('ponto', 'Relógio de Ponto', 'Administrativo', 45)
on conflict (id) do nothing;

create table if not exists public.ponto_relogios (
  id smallint generated always as identity primary key,
  numero_serie text not null unique check (numero_serie ~ '^\d{17}$'),
  cnpj text check (cnpj ~ '^\d{14}$'),
  razao_social text,
  formato text not null check (formato in ('1510', '671')),
  nome text check (length(nome) <= 60),
  filial_id smallint references public.filiais (id) on delete set null,
  ultimo_nsr bigint not null default 0,
  arquivo_gerado_em timestamptz,
  ultima_coleta timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists ponto_relogios_filial_idx on public.ponto_relogios (filial_id);

create table if not exists public.ponto_pessoas (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('pis', 'cpf')),
  numero text not null check (numero ~ '^\d{11}$'),
  nome_relogio text check (length(nome_relogio) <= 80),
  colaborador_id bigint references public.rh_colaboradores (id) on delete set null,
  vinculo text check (vinculo in ('cpf', 'nome', 'folha', 'manual')),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.usuarios (id) on delete set null,
  unique (tipo, numero)
);
create index if not exists ponto_pessoas_colab_idx on public.ponto_pessoas (colaborador_id);
create index if not exists ponto_pessoas_atualizado_por_idx on public.ponto_pessoas (atualizado_por);

create table if not exists public.ponto_batidas (
  id bigint generated always as identity primary key,
  relogio_id smallint not null references public.ponto_relogios (id) on delete cascade,
  nsr bigint not null,
  momento timestamptz not null,
  pessoa_id bigint not null references public.ponto_pessoas (id) on delete cascade,
  criado_em timestamptz not null default now(),
  unique (relogio_id, nsr)
);
create index if not exists ponto_batidas_pessoa_idx on public.ponto_batidas (pessoa_id, momento);
create index if not exists ponto_batidas_momento_idx on public.ponto_batidas (momento);

alter table public.ponto_relogios enable row level security;
alter table public.ponto_pessoas enable row level security;
alter table public.ponto_batidas enable row level security;
revoke all on public.ponto_relogios, public.ponto_pessoas, public.ponto_batidas from anon, authenticated;
grant select on public.ponto_relogios, public.ponto_pessoas, public.ponto_batidas to authenticated;
grant update (nome, filial_id) on public.ponto_relogios to authenticated;

drop policy if exists ponto_relogios_ver on public.ponto_relogios;
create policy ponto_relogios_ver on public.ponto_relogios for select to authenticated using ((select public.tem_acesso('ponto', 'ver')));
drop policy if exists ponto_relogios_editar on public.ponto_relogios;
create policy ponto_relogios_editar on public.ponto_relogios for update to authenticated
  using ((select public.tem_acesso('ponto', 'gerenciar'))) with check ((select public.tem_acesso('ponto', 'gerenciar')));
drop policy if exists ponto_pessoas_ver on public.ponto_pessoas;
create policy ponto_pessoas_ver on public.ponto_pessoas for select to authenticated using ((select public.tem_acesso('ponto', 'ver')));
drop policy if exists ponto_batidas_ver on public.ponto_batidas;
create policy ponto_batidas_ver on public.ponto_batidas for select to authenticated using ((select public.tem_acesso('ponto', 'ver')));

-- nome para comparar: maiúsculo, sem acento e sem espaço repetido
create or replace function public.ponto_chave_nome(p text) returns text language sql immutable set search_path = '' as $$
  select trim(regexp_replace(regexp_replace(translate(upper(coalesce(p, '')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'AAAAAEEEEIIIIOOOOOUUUUCN'), '[^A-Z ]', ' ', 'g'), '\s+', ' ', 'g'))
$$;

-- liga sozinho: CPF igual ao do RH; ou nome do relógio igual a um único colaborador do RH
create or replace function public.ponto_vincular_auto() returns integer language plpgsql security definer set search_path = '' as $$
declare n1 int; n2 int;
begin
  update public.ponto_pessoas p set colaborador_id = c.id, vinculo = 'cpf', atualizado_em = now()
    from public.rh_colaboradores c
   where p.tipo = 'cpf' and p.colaborador_id is null and c.cpf = p.numero;
  get diagnostics n1 = row_count;
  update public.ponto_pessoas p set colaborador_id = x.id, vinculo = 'nome', atualizado_em = now()
    from (select trim(public.ponto_chave_nome(c.nome)) k, min(c.id) id from public.rh_colaboradores c group by 1 having count(*) = 1) x
   where p.colaborador_id is null and p.nome_relogio is not null and trim(public.ponto_chave_nome(p.nome_relogio)) = x.k;
  get diagnostics n2 = row_count;
  return n1 + n2;
end $$;

-- grava o que veio de um AFD (usada pela tela e pela coleta automática). Não chamar direto.
create or replace function public.ponto_gravar(p_relogio jsonb, p_pessoas jsonb, p_batidas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_rel smallint; v_novas int; v_total int; v_cnpj text := nullif(p_relogio->>'cnpj', ''); v_ult bigint;
begin
  insert into public.ponto_relogios (numero_serie, cnpj, razao_social, formato, filial_id)
  values (p_relogio->>'numero_serie', v_cnpj, nullif(trim(p_relogio->>'razao_social'), ''), p_relogio->>'formato',
          (select f.id from public.filiais f where regexp_replace(coalesce(f.cnpj, ''), '\D', '', 'g') = v_cnpj limit 1))
  on conflict (numero_serie) do update set cnpj = excluded.cnpj, razao_social = excluded.razao_social, formato = excluded.formato,
    filial_id = coalesce(public.ponto_relogios.filial_id, excluded.filial_id)
  returning id into v_rel;

  -- pessoas com nome (registro de inclusão/alteração do relógio)
  insert into public.ponto_pessoas (tipo, numero, nome_relogio)
  select distinct on (x->>'tipo', x->>'numero') x->>'tipo', x->>'numero', left(nullif(trim(x->>'nome'), ''), 80)
    from jsonb_array_elements(coalesce(p_pessoas, '[]'::jsonb)) x
   where x->>'numero' ~ '^\d{11}$' and x->>'tipo' in ('pis', 'cpf')
  on conflict (tipo, numero) do update set nome_relogio = coalesce(excluded.nome_relogio, public.ponto_pessoas.nome_relogio);

  -- quem bateu e ainda não existe
  insert into public.ponto_pessoas (tipo, numero)
  select distinct x->>'tipo', x->>'numero' from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x
   where x->>'numero' ~ '^\d{11}$' and x->>'tipo' in ('pis', 'cpf')
  on conflict (tipo, numero) do nothing;

  select count(*) into v_total from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb));
  insert into public.ponto_batidas (relogio_id, nsr, momento, pessoa_id)
  select v_rel, (x->>'nsr')::bigint, (x->>'momento')::timestamptz, p.id
    from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x
    join public.ponto_pessoas p on p.tipo = x->>'tipo' and p.numero = x->>'numero'
  on conflict (relogio_id, nsr) do nothing;
  get diagnostics v_novas = row_count;

  select greatest(coalesce((p_relogio->>'ultimo_nsr')::bigint, 0), coalesce(max((x->>'nsr')::bigint), 0)) into v_ult
    from jsonb_array_elements(coalesce(p_batidas, '[]'::jsonb)) x;
  update public.ponto_relogios set ultimo_nsr = greatest(ultimo_nsr, v_ult), ultima_coleta = now(),
    arquivo_gerado_em = coalesce(nullif(p_relogio->>'gerado_em', '')::timestamptz, arquivo_gerado_em)
   where id = v_rel;

  perform public.ponto_vincular_auto();
  return jsonb_build_object('relogio_id', v_rel, 'novas', v_novas, 'repetidas', v_total - v_novas);
end $$;
revoke all on function public.ponto_gravar(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.ponto_gravar(jsonb, jsonb, jsonb) to service_role;
revoke all on function public.ponto_vincular_auto() from public, anon, authenticated;
grant execute on function public.ponto_vincular_auto() to service_role;

-- importação pela tela (RH/DP)
create or replace function public.ponto_importar(p_relogio jsonb, p_pessoas jsonb, p_batidas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.tem_acesso('ponto', 'gerenciar') then raise exception 'sem permissão'; end if;
  r := public.ponto_gravar(p_relogio, p_pessoas, p_batidas);
  perform public.registrar_atividade('ponto', 'importou_afd', null, jsonb_build_object('relogio', p_relogio->>'numero_serie', 'novas', r->'novas'));
  return r;
end $$;

-- ligar uma pessoa do relógio a um colaborador (ou desligar com null)
create or replace function public.ponto_vincular(p_pessoa bigint, p_colaborador bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.tem_acesso('ponto', 'gerenciar') then raise exception 'sem permissão'; end if;
  update public.ponto_pessoas set colaborador_id = p_colaborador, vinculo = case when p_colaborador is null then null else 'manual' end,
    atualizado_em = now(), atualizado_por = auth.uid() where id = p_pessoa;
end $$;

-- ligar PIS pelo relatório da folha (PIS + CPF): o CPF acha o colaborador no RH
create or replace function public.ponto_vincular_folha(p_itens jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.tem_acesso('ponto', 'gerenciar') then raise exception 'sem permissão'; end if;
  insert into public.ponto_pessoas (tipo, numero, nome_relogio)
  select 'pis', x->>'pis', left(nullif(trim(x->>'nome'), ''), 80) from jsonb_array_elements(p_itens) x where x->>'pis' ~ '^\d{11}$'
  on conflict (tipo, numero) do nothing;
  update public.ponto_pessoas p set colaborador_id = c.id, vinculo = 'folha', atualizado_em = now(), atualizado_por = auth.uid()
    from jsonb_array_elements(p_itens) x join public.rh_colaboradores c on c.cpf = x->>'cpf'
   where p.tipo = 'pis' and p.numero = x->>'pis' and (p.colaborador_id is null or p.vinculo in ('nome', 'folha'));
  get diagnostics n = row_count;
  perform public.registrar_atividade('ponto', 'vinculou_folha', null, jsonb_build_object('ligados', n));
  return n;
end $$;

-- colaboradores para o ponto (sem CPF, salário ou documentos)
create or replace function public.ponto_colaboradores() returns table (
  id bigint, nome text, filial_id smallint, cargo text, setor text, turno text, dias_trabalho text, dias_repouso text,
  entrada text, intervalo_inicio text, intervalo_fim text, saida text, domingo_inicio text, domingo_fim text, ativo boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.tem_acesso('ponto', 'ver') then raise exception 'sem permissão'; end if;
  return query select c.id, c.nome, c.filial_id, c.cargo, c.setor, c.turno, c.dias_trabalho, c.dias_repouso,
    c.entrada, c.intervalo_inicio, c.intervalo_fim, c.saida, c.domingo_inicio, c.domingo_fim, c.ativo
    from public.rh_colaboradores c order by c.nome;
end $$;

-- religar automático (botão na tela)
create or replace function public.ponto_religar() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  if not public.tem_acesso('ponto', 'gerenciar') then raise exception 'sem permissão'; end if;
  return public.ponto_vincular_auto();
end $$;

revoke all on function public.ponto_importar(jsonb, jsonb, jsonb), public.ponto_vincular(bigint, bigint), public.ponto_vincular_folha(jsonb),
  public.ponto_colaboradores(), public.ponto_religar() from public, anon;
grant execute on function public.ponto_importar(jsonb, jsonb, jsonb), public.ponto_vincular(bigint, bigint), public.ponto_vincular_folha(jsonb),
  public.ponto_colaboradores(), public.ponto_religar() to authenticated;

-- acessos: RH e DP gerenciam, diretoria vê
create or replace function public.permissoes_padrao(p_papel public.papel)
 returns jsonb language sql immutable set search_path = '' as $function$
  select case p_papel::text
    when 'master'        then '{"correspondencia":"gerenciar","loja":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","controladoria":"gerenciar","contabilidade":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar","patrimonio":"gerenciar","ponto":"gerenciar"}'
    when 'diretor'       then '{"correspondencia":"ver","loja":"ver","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","controladoria":"ver","contabilidade":"ver","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar","patrimonio":"ver","ponto":"ver"}'
    when 'gestor'        then '{"correspondencia":"ver","loja":"ver","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'financeiro'    then '{"estoque_hort":"ver","entrada_nf":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'contabilidade' then '{"contabilidade":"gerenciar","escalas":"ver","estoque_hort":"ver","entrada_nf":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'controladoria' then '{"controladoria":"gerenciar","estoque_hort":"ver","entrada_nf":"ver","recebimento":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'gerente_loja'  then '{"correspondencia":"lancar","loja":"gerenciar","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'rh'            then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar","ponto":"gerenciar"}'
    when 'dp'            then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar","ponto":"gerenciar"}'
    when 'ti'            then '{"ti":"gerenciar","patrimonio":"gerenciar"}'
    when 'comprador'     then '{"estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'    then '{"estoque_hort":"lancar","ti":"lancar"}'
    when 'lancador_nf'   then '{"estoque_hort":"lancar","entrada_nf":"lancar","ti":"lancar"}'
    when 'conferente'    then '{"recebimento":"lancar","ti":"lancar"}'
    when 'chamados'      then '{"ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$function$;

-- quem já existe: perfil RH/DP (ou quem gerencia RH ou DP) → gerenciar; diretoria → ver
insert into public.permissoes (usuario_id, aplicacao_id, nivel)
select u.id, 'ponto', case when u.papel::text in ('rh', 'dp') or exists (select 1 from public.permissoes p where p.usuario_id = u.id and p.aplicacao_id in ('rh', 'dp') and p.nivel = 'gerenciar') then 'gerenciar'::public.nivel_acesso else 'ver'::public.nivel_acesso end
  from public.usuarios u
 where u.papel::text in ('rh', 'dp', 'diretor')
    or exists (select 1 from public.permissoes p where p.usuario_id = u.id and p.aplicacao_id in ('rh', 'dp') and p.nivel = 'gerenciar')
    or exists (select 1 from public.permissoes p where p.usuario_id = u.id and p.aplicacao_id = 'diretoria' and p.nivel = 'gerenciar')
on conflict (usuario_id, aplicacao_id) do nothing;
