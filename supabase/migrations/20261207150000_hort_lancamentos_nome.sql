-- Aba "Lançamentos": cada lançamento guarda o nome de quem lançou; líder pode excluir item do pedido ainda não respondido.
alter table public.hort_contagens add column lancado_nome text;
alter table public.hort_perdas add column lancado_nome text;

create or replace function public.hort_nome_lancador()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select u.nome_completo into new.lancado_nome from public.usuarios u where u.id = new.lancado_por;
  return new;
end;
$$;
revoke execute on function public.hort_nome_lancador() from anon, authenticated, public;

create trigger hort_contagens_nome before insert or update of lancado_por on public.hort_contagens
  for each row execute function public.hort_nome_lancador();
create trigger hort_perdas_nome before insert or update of lancado_por on public.hort_perdas
  for each row execute function public.hort_nome_lancador();

update public.hort_contagens c set lancado_nome = u.nome_completo from public.usuarios u where u.id = c.lancado_por;
update public.hort_perdas p set lancado_nome = u.nome_completo from public.usuarios u where u.id = p.lancado_por;

-- Excluir item do pedido que o comprador ainda não respondeu
create or replace function public.hort_excluir_pedido(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_ped public.hort_pedidos;
begin
  select * into v_ped from public.hort_pedidos where id = p_id and filial_id in (select public.minhas_filiais());
  if not found then raise exception 'pedido não encontrado'; end if;
  if v_ped.status <> 'pendente' then raise exception 'o comprador já respondeu este item'; end if;
  if not (public.tem_acesso('estoque_hort', 'gerenciar') or (public.tem_acesso('estoque_hort', 'lancar'))) then
    raise exception 'sem acesso';
  end if;
  delete from public.hort_pedidos where id = p_id;
  perform public.registrar_atividade('estoque_hort', 'excluiu_pedido_hort', v_ped.filial_id,
    jsonb_build_object('produto_id', v_ped.produto_id, 'quantidade', v_ped.quantidade, 'data', v_ped.data));
end;
$$;
revoke execute on function public.hort_excluir_pedido(bigint) from anon, public;
grant execute on function public.hort_excluir_pedido(bigint) to authenticated;
