-- Logo da bandeira de cada loja no mapa (Início → Nossas lojas). Editável no cadastro da filial.
alter table public.filiais add column if not exists logo text not null default 'bomdia'
  check (logo in ('bomdia', 'atacadista', 'utilidades', 'cd', 'nenhuma'));
update public.filiais set logo = 'atacadista' where codigo = '77';
update public.filiais set logo = 'utilidades' where codigo = '01';
update public.filiais set logo = 'cd' where codigo = '63';
