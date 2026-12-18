-- RH: a escala também pode trazer a loja (filial_id), mas só para quem entra como novo ou está sem loja
-- (não move ninguém de loja e não mexe em quem é lotado na empresa).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.rh_importar(text,jsonb,jsonb)'::regprocedure);
  d := replace(d, $a$v_fil := case when p_tipo in ('cargos', 'relacao') then$a$, $a$v_fil := case when p_tipo in ('cargos', 'relacao', 'escala') then$a$);
  d := replace(d, $a$filial_id = coalesce(v_fil, c.filial_id),$a$,
    $a$filial_id = case when p_tipo = 'escala' then coalesce(c.filial_id, case when c.lotacao_empresa then null else v_fil end) else coalesce(v_fil, c.filial_id) end,$a$);
  d := replace(d, $a$lotacao_empresa = case when v_fil is not null then false else c.lotacao_empresa end,$a$,
    $a$lotacao_empresa = case when v_fil is not null and p_tipo <> 'escala' then false else c.lotacao_empresa end,$a$);
  execute d;
end $$;
