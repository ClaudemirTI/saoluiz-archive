-- Tema visual escolhido por cada usuário
alter table public.usuarios
  add column tema text not null default 'escuro'
  check (tema in ('escuro', 'claro', 'sao-luiz'));

-- Cada pessoa troca só o próprio tema (não dá para mexer em mais nada do cadastro por aqui)
create or replace function public.definir_meu_tema(p_tema text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'não autenticado';
  end if;
  if p_tema not in ('escuro', 'claro', 'sao-luiz') then
    raise exception 'tema inválido';
  end if;
  update public.usuarios set tema = p_tema where id = (select auth.uid());
end;
$$;

revoke all on function public.definir_meu_tema(text) from public, anon;
grant execute on function public.definir_meu_tema(text) to authenticated;
