-- App "Estoque HORT", dentro do Hortifruti, com acesso próprio.
insert into public.aplicacoes (id, nome, grupo, ordem) values
  ('estoque_hort', 'Estoque HORT', 'Operação', 12);

-- Modelos de acesso por perfil, agora com o Estoque HORT
create or replace function public.permissoes_padrao(p_papel public.papel)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case p_papel::text
    when 'master'       then '{"loja":"gerenciar","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"gerenciar","dp":"gerenciar","escalas":"gerenciar","diretoria":"gerenciar","ti":"gerenciar"}'
    when 'diretor'      then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"gerenciar","abastecimento":"gerenciar","rh":"ver","dp":"ver","escalas":"ver","diretoria":"gerenciar","ti":"lancar"}'
    when 'gestor'       then '{"loja":"ver","hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"gerenciar","financeiro":"ver","abastecimento":"ver","rh":"ver","dp":"ver","escalas":"ver","diretoria":"ver","ti":"lancar"}'
    when 'financeiro'   then '{"hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","financeiro":"gerenciar","abastecimento":"gerenciar","escalas":"ver","ti":"lancar"}'
    when 'gerente_loja' then '{"loja":"gerenciar","hortifruti":"ver","estoque_hort":"ver","recebimento":"ver","escalas":"ver","ti":"lancar"}'
    when 'rh'           then '{"rh":"gerenciar","dp":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'dp'           then '{"dp":"gerenciar","rh":"ver","escalas":"gerenciar","ti":"lancar"}'
    when 'ti'           then '{"ti":"gerenciar"}'
    when 'comprador'    then '{"hortifruti":"gerenciar","estoque_hort":"gerenciar","recebimento":"ver","ti":"lancar"}'
    when 'lider_hort'   then '{"hortifruti":"lancar","estoque_hort":"lancar","ti":"lancar"}'
    when 'conferente'   then '{"recebimento":"lancar","ti":"lancar"}'
    else '{"ti":"lancar"}'
  end::jsonb;
$$;
