-- Filiais: código, CNPJ, razão social e cidade. Novos temas.

-- CNPJ válido: aceita o formato numérico e o alfanumérico (12 caracteres 0-9/A-Z + 2 dígitos verificadores)
create or replace function public.cnpj_valido(p_cnpj text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c text := upper(coalesce(p_cnpj, ''));
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  s int;
  r int;
  dv1 int;
  dv2 int;
  i int;
begin
  if c !~ '^[0-9A-Z]{12}[0-9]{2}$' then
    return false;
  end if;
  if c ~ '^(.)\1{13}$' then
    return false;
  end if;
  s := 0;
  for i in 1..12 loop s := s + (ascii(substr(c, i, 1)) - 48) * pesos1[i]; end loop;
  r := s % 11; dv1 := case when r < 2 then 0 else 11 - r end;
  s := 0;
  for i in 1..13 loop
    s := s + (case when i = 13 then dv1 else ascii(substr(c, i, 1)) - 48 end) * pesos2[i];
  end loop;
  r := s % 11; dv2 := case when r < 2 then 0 else 11 - r end;
  return dv1 = (ascii(substr(c, 13, 1)) - 48) and dv2 = (ascii(substr(c, 14, 1)) - 48);
end;
$$;

-- A tabela está vazia: "nome" passa a ser a razão social
alter table public.filiais rename column nome to razao_social;
alter table public.filiais
  add column cnpj char(14) not null unique check (public.cnpj_valido(cnpj)),
  add column cidade text not null check (length(trim(cidade)) >= 2);
alter table public.filiais
  add constraint filiais_razao_social_check check (length(trim(razao_social)) >= 3);

-- Temas novos
alter table public.usuarios drop constraint usuarios_tema_check;
alter table public.usuarios
  add constraint usuarios_tema_check
  check (tema in ('escuro', 'claro', 'sao-luiz', 'prata', 'azul-dourado', 'executivo'));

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
  if p_tema not in ('escuro', 'claro', 'sao-luiz', 'prata', 'azul-dourado', 'executivo') then
    raise exception 'tema inválido';
  end if;
  update public.usuarios set tema = p_tema where id = (select auth.uid());
end;
$$;
