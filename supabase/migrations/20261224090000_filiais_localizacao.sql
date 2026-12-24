-- Local de cada loja no mapa (Início → Nossas lojas). Marcado pelo master: localizado pelo endereço e ajustável clicando no mapa.
alter table public.filiais
  add column if not exists latitude double precision check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision check (longitude is null or longitude between -180 and 180),
  add column if not exists local_aproximado boolean not null default false;
comment on column public.filiais.latitude is 'Local da loja no mapa (marcado pelo master; aproximado quando veio só da cidade)';
