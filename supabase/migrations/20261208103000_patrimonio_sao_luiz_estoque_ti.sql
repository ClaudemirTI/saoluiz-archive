-- Patrimônio São Luiz: reserva / retaguarda fica sempre no setor TI (Estoque TI)
update public.aplicacoes set nome = 'Patrimônio São Luiz' where id = 'patrimonio';

create or replace function public.ti_reserva_no_setor_ti()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.situacao = 'reserva' then
    new.setor_id := coalesce((select s.id from public.setores s where s.nome = 'TI' limit 1), new.setor_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.ti_reserva_no_setor_ti() from public, anon, authenticated;

create trigger ti_equipamentos_reserva_setor_ti before insert or update of situacao, setor_id on public.ti_equipamentos
  for each row execute function public.ti_reserva_no_setor_ti();

-- as que já estão como reserva vão para o setor TI
update public.ti_equipamentos set setor_id = setor_id where situacao = 'reserva';
