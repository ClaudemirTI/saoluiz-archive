-- Perfil 'Só chamados': só abre e acompanha chamados (ti = lançar)
alter type public.papel add value if not exists 'chamados';
-- permissoes_padrao: when 'chamados' then '{"ti":"lancar"}' (aplicado pelo painel)
