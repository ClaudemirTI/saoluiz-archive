-- Entrada de NF do HORT: XML da NF-e ou nota de produtor rural (manual).
-- Só NF movimenta estoque (soma e atualiza o custo médio). Pedido nunca movimenta.
-- Não precisa de aprovação; fica o registro de quem lançou.
alter type public.papel add value if not exists 'lancador_nf';
