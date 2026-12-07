-- Perfis Contabilidade e Controladoria; filiais que participam do HORT (todas menos a 01 - Utilidades).
alter type public.papel add value if not exists 'contabilidade';
alter type public.papel add value if not exists 'controladoria';

alter table public.filiais add column participa_hort boolean not null default true;
update public.filiais set participa_hort = false where codigo = '01';

create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'        then '{"loja":"gerenciar","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar"}'
    when 'diretor'       then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar"}'
    when 'gestor'        then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar"}'
    when 'financeiro'    then '{"hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar"}'
    when 'contabilidade' then '{"estoque_hort":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'controladoria' then '{"estoque_hort":"ver","hortifruti":"ver","recebimento":"ver","financeiro":"ver","abastecimento":"ver","ti":"lancar"}'
    when 'gerente_loja'  then '{"loja":"gerenciar","hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar"}'
    when 'rh'            then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'            then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'            then '{"ti":"gerenciar"}'
    when 'comprador'     then '{"hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'    then '{"hortifruti":"lancar","estoque_hort":"lancar","ti":"lancar"}'
    when 'conferente'    then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;

-- Perfis que enxergam todas as filiais
create or replace function public.minhas_filiais()
returns setof smallint
language sql
stable
security definer
set search_path = ''
as $$
  select f.id from public.filiais f
  where public.meu_papel()::text in ('master', 'diretor', 'gestor', 'comprador', 'financeiro', 'contabilidade', 'controladoria')
  union
  select uf.filial_id from public.usuario_filiais uf
  where uf.usuario_id = (select auth.uid()) and public.sou_ativo();
$$;
