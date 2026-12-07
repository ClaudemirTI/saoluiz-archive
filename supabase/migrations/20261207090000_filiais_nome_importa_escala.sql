-- Filiais: campo "nome" (como a loja é chamada); CNPJ e razão social passam a ser opcionais
-- (continuam validados quando preenchidos). Importa as 8 filiais lidas do sistema de escalas
-- (somente leitura lá; nada foi alterado no projeto da escala).
alter table public.filiais add column nome text;
alter table public.filiais alter column cnpj drop not null;
alter table public.filiais drop constraint filiais_cnpj_check;
alter table public.filiais add constraint filiais_cnpj_check check (cnpj is null or public.cnpj_valido(cnpj));
alter table public.filiais alter column razao_social drop not null;

insert into public.filiais (codigo, nome, cidade, ativa) values
  ('01', 'São Luiz Utilidades', 'Engenheiro Beltrão', true),
  ('10', 'Peabiru', 'Peabiru', true),
  ('18', 'Engenheiro Beltrão', 'Engenheiro Beltrão', true),
  ('44', 'Araruna', 'Araruna', true),
  ('63', 'CD', 'Engenheiro Beltrão', true),
  ('64', 'São Pedro do Ivaí', 'São Pedro do Ivaí', true),
  ('66', 'Campo Mourão', 'Campo Mourão', true),
  ('77', 'Atacadista São Luiz', 'Terra Boa', true);

alter table public.filiais alter column nome set not null;
alter table public.filiais add constraint filiais_nome_check check (length(trim(nome)) >= 2);
