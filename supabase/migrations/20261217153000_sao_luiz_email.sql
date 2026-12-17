-- São Luiz Email: ler e enviar e-mail (IMAP/SMTP) dentro do Archive.
-- Cada usuário cadastra as próprias contas. A senha é digitada na tela e guardada cifrada no Vault;
-- só a função de servidor (edge function "email", com a chave de serviço) consegue lê-la.

insert into public.aplicacoes (id, nome, grupo, ordem) values ('email', 'São Luiz Email', 'Administrativo', 75)
on conflict (id) do nothing;

create table if not exists public.email_contas (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(nome) between 1 and 60),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+$'),
  usuario text not null check (length(usuario) between 1 and 200),
  imap_host text not null check (imap_host ~ '^[A-Za-z0-9.-]{3,200}$'),
  imap_porta integer not null default 993 check (imap_porta between 1 and 65535),
  imap_seguro boolean not null default true,
  smtp_host text check (smtp_host ~ '^[A-Za-z0-9.-]{3,200}$'),
  smtp_porta integer default 465 check (smtp_porta between 1 and 65535),
  smtp_seguro boolean default true,
  senha_id uuid,
  criado_em timestamptz not null default now(),
  unique (user_id, email)
);
alter table public.email_contas enable row level security;
revoke all on public.email_contas from anon, authenticated;
grant select (id, user_id, nome, email, usuario, imap_host, imap_porta, imap_seguro, smtp_host, smtp_porta, smtp_seguro, criado_em) on public.email_contas to authenticated;
drop policy if exists email_contas_minhas on public.email_contas;
create policy email_contas_minhas on public.email_contas for select to authenticated
  using (user_id = (select auth.uid()) and public.tem_acesso('email', 'ver'));

-- cria ou altera uma conta; a senha (se vier) vai para o Vault
create or replace function public.email_salvar_conta(
  p_id bigint, p_nome text, p_email text, p_usuario text,
  p_imap_host text, p_imap_porta integer, p_imap_seguro boolean,
  p_smtp_host text, p_smtp_porta integer, p_smtp_seguro boolean, p_senha text
) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_sec uuid;
begin
  if auth.uid() is null or not public.tem_acesso('email', 'ver') then raise exception 'sem acesso'; end if;
  if p_id is null then
    if coalesce(p_senha, '') = '' then raise exception 'informe a senha'; end if;
    insert into public.email_contas (nome, email, usuario, imap_host, imap_porta, imap_seguro, smtp_host, smtp_porta, smtp_seguro)
    values (trim(p_nome), lower(trim(p_email)), trim(p_usuario), lower(trim(p_imap_host)), p_imap_porta, p_imap_seguro,
            nullif(lower(trim(p_smtp_host)), ''), p_smtp_porta, p_smtp_seguro)
    returning id into v_id;
    v_sec := vault.create_secret(p_senha, 'email_conta_' || v_id, 'Senha de e-mail do São Luiz Email');
    update public.email_contas set senha_id = v_sec where id = v_id;
  else
    select id, senha_id into v_id, v_sec from public.email_contas where id = p_id and user_id = auth.uid();
    if v_id is null then raise exception 'conta não encontrada'; end if;
    update public.email_contas set nome = trim(p_nome), email = lower(trim(p_email)), usuario = trim(p_usuario),
      imap_host = lower(trim(p_imap_host)), imap_porta = p_imap_porta, imap_seguro = p_imap_seguro,
      smtp_host = nullif(lower(trim(p_smtp_host)), ''), smtp_porta = p_smtp_porta, smtp_seguro = p_smtp_seguro
    where id = v_id;
    if coalesce(p_senha, '') <> '' then
      if v_sec is null then
        v_sec := vault.create_secret(p_senha, 'email_conta_' || v_id, 'Senha de e-mail do São Luiz Email');
        update public.email_contas set senha_id = v_sec where id = v_id;
      else
        perform vault.update_secret(v_sec, p_senha);
      end if;
    end if;
  end if;
  return v_id;
end $$;

create or replace function public.email_excluir_conta(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_sec uuid;
begin
  delete from public.email_contas where id = p_id and user_id = auth.uid() returning senha_id into v_sec;
  if v_sec is not null then delete from vault.secrets where id = v_sec; end if;
end $$;

-- só a função de servidor: dados de conexão + senha da conta do próprio usuário
create or replace function public.email_credenciais(p_id bigint, p_user uuid)
returns table (email text, usuario text, imap_host text, imap_porta integer, imap_seguro boolean,
               smtp_host text, smtp_porta integer, smtp_seguro boolean, senha text)
language sql security definer set search_path = '' as $$
  select c.email, c.usuario, c.imap_host, c.imap_porta, c.imap_seguro, c.smtp_host, c.smtp_porta, c.smtp_seguro, s.decrypted_secret
  from public.email_contas c join vault.decrypted_secrets s on s.id = c.senha_id
  where c.id = p_id and c.user_id = p_user
$$;

revoke all on function public.email_salvar_conta(bigint, text, text, text, text, integer, boolean, text, integer, boolean, text) from public, anon;
revoke all on function public.email_excluir_conta(bigint) from public, anon;
revoke all on function public.email_credenciais(bigint, uuid) from public, anon, authenticated;
grant execute on function public.email_salvar_conta(bigint, text, text, text, text, integer, boolean, text, integer, boolean, text) to authenticated;
grant execute on function public.email_excluir_conta(bigint) to authenticated;
grant execute on function public.email_credenciais(bigint, uuid) to service_role;
