-- "Abastecimento 2.0" passa a se chamar "Gestão de Frota" (o código interno 'abastecimento' continua o mesmo, então os acessos não mudam)
update public.aplicacoes set nome = 'Gestão de Frota' where id = 'abastecimento';
