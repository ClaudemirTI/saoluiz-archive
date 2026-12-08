-- Setores novos
insert into public.setores (nome)
select v from (values ('Controladoria'), ('Contabilidade')) t(v)
where not exists (select 1 from public.setores s where s.nome = t.v);

-- Financeiro e Contabilidade: veem (sem alterar) HORT, patrimônio (inventário) e chamados de todos os setores
create or replace function public.meus_setores()
returns setof smallint language sql stable security definer set search_path = ''
as $$
  select s.id from public.setores s
  where public.tem_acesso('ti', 'gerenciar') or public.meu_papel()::text in ('master', 'diretor', 'gestor', 'gerente_loja', 'financeiro', 'contabilidade')
  union
  select us.setor_id from public.usuario_setores us where us.usuario_id = (select auth.uid()) and public.sou_ativo();
$$;

create or replace function public.pode_ver_local(p_filial smallint, p_setor smallint)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.tem_acesso('ti', 'gerenciar')
      or (p_filial in (select public.minhas_filiais())
          and (p_setor is null and public.meu_papel()::text in ('master', 'diretor', 'gestor', 'gerente_loja', 'financeiro', 'contabilidade')
               or p_setor in (select public.meus_setores())));
$$;

create or replace function public.pode_ver_chamado(p_solicitante uuid, p_filial smallint, p_setor smallint)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_solicitante = (select auth.uid())
      or public.tem_acesso('ti', 'gerenciar')
      or (p_filial is not null and (p_setor is not null or public.meu_papel()::text in ('master', 'diretor', 'gestor', 'gerente_loja', 'financeiro', 'contabilidade'))
          and public.pode_ver_local(p_filial, p_setor));
$$;

-- Modelo do perfil: Patrimônio = ver (HORT e NF já eram ver; chamados = abrir os próprios)
create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb language sql immutable set search_path = ''
as $$
  select case p_papel::text
    when 'master'        then '{"loja":"gerenciar","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar","patrimonio":"gerenciar"}'
    when 'diretor'       then '{"loja":"ver","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar","patrimonio":"ver"}'
    when 'gestor'        then '{"loja":"ver","estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'financeiro'    then '{"estoque_hort":"ver","entrada_nf":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'contabilidade' then '{"estoque_hort":"ver","entrada_nf":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'controladoria' then '{"estoque_hort":"ver","entrada_nf":"ver","recebimento":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'gerente_loja'  then '{"loja":"gerenciar","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar","patrimonio":"ver"}'
    when 'rh'            then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'            then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'            then '{"ti":"gerenciar","patrimonio":"gerenciar"}'
    when 'comprador'     then '{"estoque_hort":"gerenciar","entrada_nf":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'    then '{"estoque_hort":"lancar"}'
    when 'lancador_nf'   then '{"estoque_hort":"lancar","entrada_nf":"lancar"}'
    when 'conferente'    then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;

-- Quem já tem esses perfis ganha o "ver" no Patrimônio (sem rebaixar nada)
insert into public.permissoes (usuario_id, aplicacao_id, nivel)
select u.id, 'patrimonio', 'ver' from public.usuarios u
where u.papel::text in ('financeiro', 'contabilidade')
on conflict do nothing;
