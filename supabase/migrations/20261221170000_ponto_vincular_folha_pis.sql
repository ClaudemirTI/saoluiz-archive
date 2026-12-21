-- Ponto: ligar o PIS pelos relatórios da folha.
--  • "Funcionários Documentação" (PIS + CPF): acha o colaborador pelo CPF.
--  • "Relação PIS geral" (PIS + código/matrícula, com o CNPJ da loja no cabeçalho): acha pela matrícula na loja.
-- Se não achar por nenhum dos dois, tenta o nome igual a um único colaborador. Não mexe no que foi ligado à mão.
drop function if exists public.ponto_vincular_folha(jsonb);
create or replace function public.ponto_vincular_folha(p_itens jsonb, p_filial smallint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n int; v_total int;
begin
  if not public.tem_acesso('ponto', 'gerenciar') then raise exception 'sem permissão'; end if;
  select count(*) into v_total from jsonb_array_elements(p_itens) x where x->>'pis' ~ '^\d{11}$';
  insert into public.ponto_pessoas (tipo, numero, nome_relogio)
  select distinct on (x->>'pis') 'pis', x->>'pis', left(nullif(trim(x->>'nome'), ''), 80)
    from jsonb_array_elements(p_itens) x where x->>'pis' ~ '^\d{11}$'
  on conflict (tipo, numero) do update set nome_relogio = coalesce(public.ponto_pessoas.nome_relogio, excluded.nome_relogio);
  with i as (
    select x->>'pis' pis, nullif(x->>'cpf', '') cpf, nullif(x->>'matricula', '') matricula, nullif(trim(x->>'nome'), '') nome
      from jsonb_array_elements(p_itens) x where x->>'pis' ~ '^\d{11}$'
  ), par as (
    select i.pis, coalesce(
      (select c.id from public.rh_colaboradores c where i.cpf is not null and c.cpf = i.cpf limit 1),
      (select min(c.id) from public.rh_colaboradores c where i.matricula is not null and p_filial is not null and c.matricula = i.matricula and c.filial_id = p_filial having count(*) = 1),
      (select min(c.id) from public.rh_colaboradores c where i.nome is not null and public.ponto_chave_nome(c.nome) = public.ponto_chave_nome(i.nome) having count(*) = 1)
    ) colab from i
  )
  update public.ponto_pessoas p set colaborador_id = par.colab, vinculo = 'folha', atualizado_em = now(), atualizado_por = auth.uid()
    from par where par.colab is not null and p.tipo = 'pis' and p.numero = par.pis and (p.colaborador_id is null or p.vinculo in ('nome', 'folha'));
  get diagnostics n = row_count;
  perform public.registrar_atividade('ponto', 'vinculou_folha', null, jsonb_build_object('lidos', v_total, 'ligados', n, 'filial', p_filial));
  return jsonb_build_object('lidos', v_total, 'ligados', n);
end $$;
revoke all on function public.ponto_vincular_folha(jsonb, smallint) from public, anon;
grant execute on function public.ponto_vincular_folha(jsonb, smallint) to authenticated;
