-- QR público: cada equipamento tem um código aleatório (não dá para adivinhar).
-- Quem escaneia vê a ficha resumida sem login; abrir chamado ou alterar pede login.
alter table public.ti_equipamentos
  add column codigo_publico text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
create unique index ti_equipamentos_codigo_publico_uk on public.ti_equipamentos (codigo_publico);

-- Ficha pública (só para a função de servidor "ficha-publica"; sem valores, NF, fornecedor nem conversas)
create or replace function public.ti_ficha_publica(p_codigo text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id, 'plaqueta', e.plaqueta, 'tipo', e.tipo, 'marca', e.marca, 'modelo', e.modelo, 'numero_serie', e.numero_serie,
    'filial', f.codigo || ' · ' || f.nome, 'setor', s.nome, 'situacao', e.situacao, 'garantia_ate', e.garantia_ate,
    'responsavel', e.responsavel,
    'terceiro', (select coalesce(t.empresa || ' · ', '') || t.nome from public.ti_tecnicos t where t.id = e.terceiro_id),
    'ultimo_tecnico', (select coalesce(t.empresa || ' · ', '') || t.nome || ' (' || to_char(c.atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ')'
                         from public.chamados c join public.ti_tecnicos t on t.id = c.tecnico_id
                        where c.equipamento_id = e.id order by c.atualizado_em desc limit 1),
    'movimentacoes', coalesce((select jsonb_agg(jsonb_build_object('tipo', m.tipo, 'quando', m.feito_em, 'motivo', m.motivo, 'situacao', m.situacao,
                                 'de', (select x.codigo || ' · ' || x.nome from public.filiais x where x.id = m.de_filial),
                                 'para', (select x.codigo || ' · ' || x.nome from public.filiais x where x.id = m.para_filial)) order by m.feito_em desc)
                               from public.ti_movimentacoes m where m.equipamento_id = e.id), '[]'::jsonb),
    'chamados', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo, 'status', c.status, 'criado_em', c.criado_em,
                                 'tecnico', (select coalesce(t.empresa || ' · ', '') || t.nome from public.ti_tecnicos t where t.id = c.tecnico_id)) order by c.criado_em desc)
                          from public.chamados c where c.equipamento_id = e.id), '[]'::jsonb),
    'fotos', coalesce((select jsonb_agg(ft.path order by ft.enviado_em desc) from public.ti_fotos ft where ft.equipamento_id = e.id), '[]'::jsonb)
  )
  from public.ti_equipamentos e
  join public.filiais f on f.id = e.filial_id
  left join public.setores s on s.id = e.setor_id
  where e.codigo_publico = p_codigo and length(p_codigo) >= 12;
$$;
revoke execute on function public.ti_ficha_publica(text) from public, anon, authenticated;
grant execute on function public.ti_ficha_publica(text) to service_role;
