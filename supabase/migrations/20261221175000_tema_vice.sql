-- Tema novo: Vice (roxo profundo, rosa neon e pôr do sol laranja)
alter table public.usuarios drop constraint if exists usuarios_tema_check;
alter table public.usuarios add constraint usuarios_tema_check
  check (tema in ('escuro', 'claro', 'sao-luiz', 'prata', 'azul-dourado', 'executivo', 'vice'));

create or replace function public.definir_meu_tema(p_tema text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'não autenticado';
  end if;
  if p_tema not in ('escuro', 'claro', 'sao-luiz', 'prata', 'azul-dourado', 'executivo', 'vice') then
    raise exception 'tema inválido';
  end if;
  update public.usuarios set tema = p_tema where id = (select auth.uid());
end $$;
