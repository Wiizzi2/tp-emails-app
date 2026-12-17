-- 2.9: fotos e CNPJ com letras. Continua a base do cen13
truncate r; reset role; set role authenticated; select pg_temp.como('c2');
select pag_foto(pg_temp.p('Ana SDR'),'data:image/webp;base64,AAAA'); select pag_foto(pg_temp.p('Duda Chefe'),'data:image/webp;base64,BBBB');
insert into r(n,got,want) select 'foto estranha não entra', pg_temp.tenta($$select pag_foto(pg_temp.p('Ana SDR'),'data:image/svg+xml;base64,AAAA')$$), 'Esta foto não serve. Use PNG, JPG ou WEBP.';
insert into r(n,got,want) select 'Master vê as duas', count(*)::text, '2' from sdr_fotos(); insert into r(n,got,want) select 'a foto não pesa no quadro', count(*)::text, '0' from jsonb_array_elements(pag_quadro()->'pessoas') x where x ? 'foto';
select pg_temp.como('f1'); insert into r(n,got,want) select 'consultora vê só a do SDR', string_agg(foto,','), 'data:image/webp;base64,AAAA' from sdr_fotos(); insert into r(n,got,want) select 'consultora não troca foto', pg_temp.tenta($$select pag_foto(pg_temp.p('Ana SDR'),null)$$), 'Só o Master vê os pagamentos.';
select rd_cadastrar('{"nome":"Letras Um","cnpj":"12.ABC.345/01DE-35"}'); select rd_cadastrar('{"nome":"Letras Dois","cnpj":"12.XYZ.345/01FG-35"}');
insert into r(n,got,want) select 'CNPJs com letras não se confundem', count(*)::text, '2' from clientes where nome like 'Letras%';
insert into r(n,got,want) select 'o mesmo CNPJ é reconhecido', rd_cadastrar('{"nome":"Outro Nome","cnpj":"12abc34501de35"}')->>'existe', 'true';
insert into r(n,got,want) select 'CNPJ pela metade', pg_temp.tenta($$select rd_cadastrar('{"nome":"Meio","cnpj":"12.ABC"}')$$), 'Confira o CNPJ ou CPF: faltam ou sobram números.';
insert into r(n,got,want) select 'trocar para um CNPJ de outro', pg_temp.tenta($$select rd_salvar(pg_temp.c('Letras Dois'),'{"cnpj":"12ABC34501DE35"}')$$), 'Este CNPJ já é de outro cliente. Fale com o gestor.';
reset role; insert into r(n,got,want) select 'ninguém mais joga a letra fora', string_agg(proname,','), null from pg_proc where pronamespace='public'::regnamespace and proname in ('rd_cadastrar','rd_salvar','registrar_envio') and position($q$'\D'$q$ in prosrc)>0;
insert into r(n,got,want) select 'visitante não executa', string_agg(p.proname,','), null from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('pag_foto','sdr_fotos','pag_quadro','rd_cadastrar') and has_function_privilege('anon',p.oid,'execute');
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
