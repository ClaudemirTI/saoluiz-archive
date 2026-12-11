-- Finalizar chamado: solução, valor do conserto e NF (número + arquivo, foto ou PDF). Aplicada pelo painel.
alter table public.chamados add column solucao text, add column custo numeric(12,2), add column nf_numero text, add column nf_fornecedor text, add column nf_path text;
alter table public.ti_despesas add column anexo_path text;
update storage.buckets set allowed_mime_types = array['image/webp','image/jpeg','image/png','application/pdf'], file_size_limit = 5242880 where id = 'ti-fotos';
-- função public.finalizar_chamado(p_id, p_solucao, p_valor, p_fornecedor, p_nota, p_anexo):
--   só equipe de TI; grava solução/valor/NF no chamado; valor > 0 vira ti_despesas (servico) do equipamento com o anexo;
--   mensagem "✅ Chamado finalizado…" na conversa; chama atualizar_chamado(p_id, 'resolvido') (segue para aprovação do master).
