-- 2.7: pagamentos e SDR de origem. Continua a base do cen10
\set ON_ERROR_STOP 1
\pset tuples_only on
truncate r; update equipe set membro='tom' where email='ma@t.br'; update perfis set membro='tom', master=true where email='ma@t.br';
insert into equipe(email,nome,membro,area,papel,master) values ('m2@t.br','Outro Master','gab','com','gestor',true); insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000c2','m2@t.br');
create function pg_temp.p(x text) returns uuid language sql security definer as $$ select id from pag_pessoas where nome=x $$; grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
do $$ declare x text; begin foreach x in array array['f1','e1','b1','d1'] loop perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000'||x,false); insert into r(n,got,want) select x||' não vê pagamentos', pg_temp.tenta('select pag_quadro()'), 'Só o Master vê os pagamentos.'; insert into r(n,got,want) select x||' não mexe', pg_temp.tenta($q$select pag_pessoa_salvar('{"nome":"Eu"}')$q$), 'Só o Master vê os pagamentos.'; end loop; end $$;
insert into r(n,got,want) select 'ninguém lê a tabela direto', pg_temp.tenta('select * from pag_pessoas'), 'permission denied for table pag_pessoas';
select pg_temp.como('c2');
select pag_pessoa_salvar('{"nome":"Ana SDR","email":"SD@t.br","nivel":"junior","fixo":1001,"vt":10,"vr":20,"inicio":"2026-12-16"}'); select pag_pessoa_salvar('{"nome":"Duda Chefe","variavel":"percentual","pct":30,"desconto":6,"fixo":1500,"traz":false,"inicio":"2026-12-16"}'); select pag_pessoa_salvar('{"nome":"Beto SDR"}');
select pag_regras_salvar('{"dias":[30,15],"lembrar":3,"faixas":{"limites":[5000,11000],"junior":[1,2,3],"pleno":[4,5,6],"senior":[7,8,9]}}');
insert into r(n,got,want) select 'regras guardadas', (pag_quadro()->'regras'->'dias')::text||(pag_quadro()->'regras'->>'lembrar'), '[15, 30]3';
insert into r(n,got,want) select 'limite invertido', pg_temp.tenta($$select pag_regras_salvar('{"dias":[15],"lembrar":1,"faixas":{"limites":[9,5],"junior":[1,2,3],"pleno":[1,2,3],"senior":[1,2,3]}}')$$), 'O segundo limite precisa ser maior que o primeiro.';
insert into r(n,got,want) select 'e-mail repetido', pg_temp.tenta($$select pag_pessoa_salvar('{"nome":"X Y","email":"sd@t.br"}')$$), 'Este e-mail já é de outra pessoa.';
insert into r(n,got,want) select 'outro Master não marca como pago', pg_temp.tenta($$select pag_pagar(pg_temp.p('Ana SDR'),'2026-12-16','2026-12-31','2026-12-30','[]',0)$$), 'Só o Tom marca um pagamento como feito.';
select pag_ajustar(pg_temp.p('Ana SDR'),'2026-12-16',9,'[{"d":"Falta","v":-50},{"d":"nada","v":0}]'); insert into r(n,got,want) select 'ajuste', (pag_quadro()->'pagamentos'->0->'extras')::text||(pag_quadro()->'pagamentos'->0->>'dias'), '[{"d": "Falta", "v": -50.00}]9';
select pg_temp.como('d1'); select rd_cadastrar('{"nome":"Do SDR","fase":"sdr","valor":"4.000,00"}'); insert into r(n,got,want) select 'SDR com login: origem automática', (select sdr_pessoa=pg_temp.p('Ana SDR') from rd_cartoes where cliente_id=pg_temp.c('Do SDR'))::text, 'true';
insert into r(n,got,want) select 'lista de SDR sem valores e sem quem não traz', string_agg(nome,','), 'Ana SDR,Beto SDR' from sdr_lista();
insert into r(n,got,want) select 'SDR não troca a origem', pg_temp.tenta($$select rd_sdr(pg_temp.c('Do SDR'),pg_temp.p('Beto SDR'))$$), 'Só o gestor ou o Master troca o SDR do cliente.';
select pg_temp.como('f1'); select rd_cadastrar('{"nome":"Da Fe","valor":"6.000,00"}'); select rd_sdr(pg_temp.c('Da Fe'),pg_temp.p('Beto SDR')); insert into r(n,got,want) select 'consultora marca uma vez', pg_temp.tenta($$select rd_sdr(pg_temp.c('Da Fe'),null)$$), 'Só o gestor ou o Master troca o SDR do cliente.';
insert into r(n,got,want) select 'cliente de outro', pg_temp.tenta($$select rd_sdr(pg_temp.c('Do SDR'),null)$$), 'Você não tem acesso a este cliente.';
select pg_temp.como('e1'); select rd_sdr(pg_temp.c('Da Fe'),pg_temp.p('Ana SDR')); insert into r(n,got,want) select 'gestor troca', (select sdr_pessoa=pg_temp.p('Ana SDR') from rd_cartoes where cliente_id=pg_temp.c('Da Fe'))::text, 'true';
reset role; update rd_cartoes set fase='ganho', fechado_em=now()+interval '30 day' where cliente_id=pg_temp.c('Da Fe'); set role authenticated; select pg_temp.como('c1');
insert into r(n,got,want) select 'contrato chega no quadro', x->>'nome'||' '||(x->'dados'->>'valor')||' '||(x->>'consultor')||' '||((x->>'sdr')::uuid=pg_temp.p('Ana SDR')), 'Da Fe 6.000,00 Fernanda Santos true' from jsonb_array_elements(pag_quadro()->'contratos') x where x->>'nome'='Da Fe';
insert into r(n,got,want) select 'soma errada não passa', pg_temp.tenta($$select pag_pagar(pg_temp.p('Ana SDR'),'2026-12-16','2026-12-31','2026-12-30','[{"t":"fixo","v":10}]',11)$$), 'A soma não bate. Abra a tela de novo.';
select pag_pagar(pg_temp.p('Ana SDR'),'2026-12-16','2026-12-31','2026-12-30',jsonb_build_array(jsonb_build_object('t','bonus','c',pg_temp.c('Da Fe'),'v',2)),2);
insert into r(n,got,want) select 'pago guarda quem', x->>'quem'||' '||(x->>'total'), 'Master TP 2.00' from jsonb_array_elements(pag_quadro()->'pagamentos') x;
insert into r(n,got,want) select 'duas vezes', pg_temp.tenta($$select pag_pagar(pg_temp.p('Ana SDR'),'2026-12-16','2026-12-31','2026-12-30','[]',0)$$), 'Este pagamento já estava marcado.';
insert into r(n,got,want) select 'mesmo contrato em outro período', pg_temp.tenta(format($$select pag_pagar(pg_temp.p('Ana SDR'),'2027-01-01','2027-01-15','2027-01-15','[{"c":"%s","v":2}]',2)$$,pg_temp.c('Da Fe'))), 'Um destes contratos já foi pago.';
insert into r(n,got,want) select 'pago não se ajusta', pg_temp.tenta($$select pag_ajustar(pg_temp.p('Ana SDR'),'2026-12-16',1,'[]')$$), 'Este pagamento já foi feito. Desfaça para ajustar.';
select pag_desfazer(pg_temp.p('Ana SDR'),'2026-12-16'); insert into r(n,got,want) select 'desfazer mantém o ajuste', coalesce(x->>'pago_em','aberto')||(x->>'dias'), 'aberto9' from jsonb_array_elements(pag_quadro()->'pagamentos') x;
reset role; insert into r(n,got,want) select 'visitante não executa', string_agg(p.proname,','), null from pg_proc p where p.pronamespace='public'::regnamespace and (p.proname like 'pag\_%' or p.proname in ('sdr_lista','rd_sdr')) and has_function_privilege('anon',p.oid,'execute');
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
