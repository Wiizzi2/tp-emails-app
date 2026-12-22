-- 2.14 FDI (24). Continua a base do cen23. c1 = Tom, c2 = outro Master, a1 = consultor dono do FDI, f1 = outra consultora, d1 = SDR
-- Espera a tabela temporária antes24 (pagamentos feitos antes de rodar o 24), criada no db.sh.
truncate r; reset role;
update pag_regras set custas_pct = 50, fdi_pct = 10;
update pag_pessoas set email = null where lower(email) = 'ra@t.br';
insert into pag_pessoas (nome, email, grupo, variavel, alcance, pct, desconto, fixo, traz, inicio) values
  ('Cris FDI', 'ra@t.br', 'vendas', 'percentual', 'proprias', 50, 6, 0, false, '2026-01-01'),
  ('Sid FDI', null, 'sdr', 'percentual', 'todas', 10, 0, 0, true, '2026-01-01'),
  ('Ada FDI', null, 'sdr', 'nenhum', 'sdr', 0, 0, 1000, false, '2026-01-01');
insert into clientes (nome, consultor_id) select x, '00000000-0000-0000-0000-0000000000a1' from unnest(array['FDI A','FDI B','FDI C','FDI D','FDI E','FDI R']) x;
-- A: 1.000 com advogado (cliente paga 50%); B: 2.000; C: 1.500; D: paga antes do FDI; E: cancela depois de paga; R: arredondamento
insert into vendas (cliente_id, consultor, pessoa, valor, custo_hoje, cancelamento, paga, custas, vence, boleto_em)
select pg_temp.c(n), '00000000-0000-0000-0000-0000000000a1', pg_temp.p('Cris FDI'), v, 0, k, pg, cu, '2026-11-01', '2026-11-05'
from (values ('FDI A',1000,'advogado',50,836), ('FDI B',2000,'sem',0,0), ('FDI C',1500,'sem',0,0), ('FDI D',1200,'sem',0,0), ('FDI E',1000,'sem',0,0), ('FDI R',1001,'sem',0,0)) t(n,v,k,pg,cu);
insert into storage.objects (bucket_id, name) select 'comprovantes', pg_temp.p('Cris FDI') || '/' || x || '.pdf' from unnest(array['nov','dez','jan']) x;
-- um mês pago antes do FDI existir: a venda D saiu inteira, sem item de FDI
insert into pagamentos (pessoa, ini, fim, vence, itens, total, pago_em) values (pg_temp.p('Cris FDI'), '2026-10-01', '2026-10-31', '2026-10-30',
  jsonb_build_array(jsonb_build_object('t','bonus','c',pg_temp.c('FDI D'),'v',564)), 564, '2026-10-30');
create function pg_temp.cf24(p text, i jsonb) returns text language plpgsql security definer as $$ begin perform pag_conferir(pg_temp.p(p), i); return 'passou'; exception when others then return sqlerrm; end $$;
create function pg_temp.it(n text, v numeric, t text default 'bonus', a int default 2026) returns jsonb language sql as $$
  select case t when 'bonus' then jsonb_build_object('t','bonus','c',pg_temp.c(n),'v',v) when 'custas' then jsonb_build_object('t','custas','k',pg_temp.c(n),'v',v)
    when 'estorno' then jsonb_build_object('t','estorno','e',pg_temp.c(n),'v',v) when 'fdiano' then jsonb_build_object('t','fdiano','a',a,'v',v) else jsonb_build_object('t','fdi','f',pg_temp.c(n),'a',a,'v',v) end $$;
create function pg_temp.paga(p text, ini date, fim date, i jsonb, arq text) returns text language plpgsql as $$
  begin perform pag_pagar(pg_temp.p(p), ini, fim, fim, i, (select coalesce(sum((e->>'v')::numeric),0) from jsonb_array_elements(i) e), case when arq is null then null else pg_temp.p(p) || '/' || arq || '.pdf' end, arq); return 'passou';
  exception when others then return sqlerrm; end $$;
create function pg_temp.tot(p text, d date) returns text language sql security definer as $$ select total::text from pagamentos where pessoa = pg_temp.p(p) and ini = d $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into r(n,got,want) select 'pagamentos de antes do 24 não mudaram', (select count(*) from antes24 a join pagamentos g using (pessoa, ini) where g.total is not distinct from a.total and g.itens is not distinct from a.itens and g.pago_em is not null)::text, (select count(*) from antes24)::text;
insert into r(n,got,want) select 'a reserva começa vazia', count(*)::text, '0' from fdi_mov;

set role authenticated; select pg_temp.como('c1');
-- a conta: A = comissão 470 − custas 209 = 261 → FDI 26,10; B = 940 → 94; C = 705 → 70,50; E = 470 → 47; R = 470,47 → 47,047 → 47,05
insert into r(n,got,want) select 'ninguém fora da base calcula o FDI', pg_temp.tenta($$select fdi_venda(null, null)$$), 'permission denied for function fdi_venda';
reset role;
insert into r(n,got,want) select 'FDI da venda com advogado', fdi_venda(x, pg_temp.c('FDI A'))::text, '26.10' from pag_pessoas x where nome='Cris FDI';
insert into r(n,got,want) select 'arredonda para o centavo mais perto', fdi_venda(x, pg_temp.c('FDI R'))::text, '47.05' from pag_pessoas x where nome='Cris FDI';
insert into r(n,got,want) select 'SDR não tem FDI', fdi_venda(x, pg_temp.c('FDI A'))::text, '0' from pag_pessoas x where nome='Sid FDI';
set role authenticated; select pg_temp.como('c1');
insert into r(n,got,want) select 'venda de consultor com 10% retido passa', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI A',470), pg_temp.it('FDI A',-209,'custas'), pg_temp.it('FDI A',-26.10,'fdi'))), 'passou';
insert into r(n,got,want) select 'programa antigo (sem FDI) é recusado', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI A',470), pg_temp.it('FDI A',-209,'custas'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'FDI errado é recusado', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI A',470), pg_temp.it('FDI A',-209,'custas'), pg_temp.it('FDI A',-47,'fdi'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'FDI duas vezes na mesma venda', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI A',470), pg_temp.it('FDI A',-209,'custas'), pg_temp.it('FDI A',-26.10,'fdi'), pg_temp.it('FDI A',-26.10,'fdi'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'FDI sem a venda no pagamento', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI A',-26.10,'fdi'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'SDR: venda sem FDI passa', pg_temp.cf24('Sid FDI', jsonb_build_array(pg_temp.it('FDI B',200))), 'passou';
insert into r(n,got,want) select 'SDR: FDI recusado', pg_temp.cf24('Sid FDI', jsonb_build_array(pg_temp.it('FDI B',200), pg_temp.it('FDI B',-20,'fdi'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'ADM: FDI recusado', pg_temp.cf24('Ada FDI', '[{"t":"fixo","v":1000}]'::jsonb || jsonb_build_array(pg_temp.it('FDI B',100,'fdiano'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'ano do FDI tem que ser o do período', pg_temp.paga('Cris FDI', '2026-11-01', '2026-11-30', jsonb_build_array(pg_temp.it('FDI A',470), pg_temp.it('FDI A',-209,'custas'), pg_temp.it('FDI A',-26.10,'fdi',2025)), 'nov'), 'O valor não bate com a conta da base. Atualize o programa.';
-- novembro: A e E, com o FDI de cada uma retido
insert into r(n,got,want) select 'novembro pago com o FDI retido', pg_temp.paga('Cris FDI', '2026-11-01', '2026-11-30', jsonb_build_array(pg_temp.it('FDI A',470), pg_temp.it('FDI A',-209,'custas'), pg_temp.it('FDI A',-26.10,'fdi'), pg_temp.it('FDI E',470), pg_temp.it('FDI E',0,'custas'), pg_temp.it('FDI E',-47,'fdi')), 'nov'), 'passou';
insert into r(n,got,want) select 'consultor recebeu 90%', pg_temp.tot('Cris FDI','2026-11-01'), '657.90';
insert into r(n,got,want) select 'a reserva guardou as duas vendas', string_agg(valor::text, ',' order by valor), '26.10,47.00' from fdi_mov where tipo = 'retido';
insert into r(n,got,want) select 'liberar fora de dezembro é recusado', pg_temp.paga('Cris FDI', '2026-12-01', '2026-12-15', jsonb_build_array(pg_temp.it('',73.10,'fdiano')), 'dez'), 'O valor não bate com a conta da base. Atualize o programa.';
-- E cancela e o Tom desconta: volta só o que ela recebeu (470 − 47). O FDI dela fica com a TP
reset role; update vendas set cancelou_em = now(), desconta = true where cliente_id = pg_temp.c('FDI E'); set role authenticated; select pg_temp.como('c1');
insert into r(n,got,want) select 'estorno da comissão inteira é recusado', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI E',-470,'estorno'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'estorno do que saiu passa', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI E',-423,'estorno'))), 'passou';
reset role; update vendas set cancelou_em = now(), desconta = true where cliente_id = pg_temp.c('FDI D'); set role authenticated; select pg_temp.como('c1');
insert into r(n,got,want) select 'estorno de venda paga antes do FDI: comissão inteira', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('FDI D',-564,'estorno'))), 'passou';
-- dezembro: B entra, E é estornada e o FDI do ano (A 26,10 + B 94) é liberado
insert into r(n,got,want) select 'dezembro sem o FDI do ano é recusado', pg_temp.paga('Cris FDI', '2026-12-16', '2026-12-31', jsonb_build_array(pg_temp.it('FDI B',940), pg_temp.it('FDI B',0,'custas'), pg_temp.it('FDI B',-94,'fdi'), pg_temp.it('FDI E',-423,'estorno')), 'dez'), 'O FDI do ano precisa entrar no pagamento de dezembro. Atualize o programa.';
insert into r(n,got,want) select 'dezembro com o FDI do ano errado', pg_temp.paga('Cris FDI', '2026-12-16', '2026-12-31', jsonb_build_array(pg_temp.it('FDI B',940), pg_temp.it('FDI B',0,'custas'), pg_temp.it('FDI B',-94,'fdi'), pg_temp.it('FDI E',-423,'estorno'), pg_temp.it('',167.10,'fdiano')), 'dez'), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'dezembro soma o FDI do ano', pg_temp.paga('Cris FDI', '2026-12-16', '2026-12-31', jsonb_build_array(pg_temp.it('FDI B',940), pg_temp.it('FDI B',0,'custas'), pg_temp.it('FDI B',-94,'fdi'), pg_temp.it('FDI E',-423,'estorno'), pg_temp.it('',120.10,'fdiano')), 'dez'), 'passou';
insert into r(n,got,want) select 'total de dezembro', pg_temp.tot('Cris FDI','2026-12-16'), '543.10';
insert into r(n,got,want) select 'o ano não libera duas vezes', pg_temp.cf24('Cris FDI', jsonb_build_array(pg_temp.it('',120.10,'fdiano'))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'não desfaz novembro depois de liberar', pg_temp.tenta($$select pag_desfazer(pg_temp.p('Cris FDI'),'2026-11-01')$$), 'O FDI deste ano já foi liberado em dezembro. Desfaça primeiro o pagamento de dezembro.';
-- o ano seguinte começa do zero
insert into r(n,got,want) select 'janeiro com FDI de 2027', pg_temp.paga('Cris FDI', '2027-01-01', '2027-01-15', jsonb_build_array(pg_temp.it('FDI C',705), pg_temp.it('FDI C',0,'custas'), pg_temp.it('FDI C',-70.50,'fdi',2027)), 'jan'), 'passou';
reset role;
insert into r(n,got,want) select 'saldo de 2027 começa do zero', fdi_saldo(pg_temp.p('Cris FDI'), 2027, '[]')::text, '70.50';
insert into r(n,got,want) select 'reserva: retido e liberado', string_agg(ano||' '||tipo||' '||valor, ', ' order by ano, tipo, valor), '2026 liberado 120.10, 2026 retido 26.10, 2026 retido 47.00, 2026 retido 94.00, 2027 retido 70.50' from fdi_mov;
set role authenticated; select pg_temp.como('c1');
insert into r(n,got,want) select 'Tom vê o FDI perdido da venda cancelada', (select string_agg((m->>'nome')||':'||(m->>'perdido'), ',' order by m->>'nome') from jsonb_array_elements(x->'mov') m where m->>'tipo' = 'retido' and (m->>'ano')::int = 2026), 'FDI A:false,FDI B:false,FDI E:true'
  from jsonb_array_elements(fdi_quadro()->'pessoas') x where x->>'nome' = 'Cris FDI';
insert into r(n,got,want) select 'Tom não vê SDR nem ADM na aba', (select count(*) from jsonb_array_elements(fdi_quadro()->'pessoas') x where x->>'nome' in ('Sid FDI','Ada FDI'))::text, '0';
select pg_temp.como('c2'); insert into r(n,got,want) select 'outro Master vê todos', (select count(*) from fdi_mov)::text, '5';
-- o consultor vê só o dele
select pg_temp.como('a1');
insert into r(n,got,want) select 'consultor vê o próprio FDI', (select count(*) from fdi_mov)::text || ' ' || jsonb_array_length(fdi_quadro()->'pessoas') || ' ' || (fdi_quadro()->'pessoas'->0->>'nome'), '5 1 Cris FDI';
select pg_temp.como('f1');
insert into r(n,got,want) select 'outra consultora não vê o FDI dele', (select count(*) from fdi_mov)::text || ' ' || coalesce((select count(*) from jsonb_array_elements(fdi_quadro()->'pessoas') x where x->>'nome' = 'Cris FDI'),0), '0 0';
insert into r(n,got,want) select 'consultora não escreve na reserva', pg_temp.tenta($$insert into fdi_mov (pessoa, ini, ano, tipo, valor, em) values (pg_temp.p('Cris FDI'), '2026-01-01', 2026, 'liberado', 1, now())$$), 'permission denied for table fdi_mov';
select pg_temp.como('d1'); insert into r(n,got,want) select 'SDR não tem aba de FDI', coalesce(fdi_quadro()::text, 'nada'), 'nada';
insert into r(n,got,want) select 'SDR não paga', pg_temp.tenta($$select pag_pagar(pg_temp.p('Cris FDI'),'2027-01-16','2027-01-31','2027-01-29','[]',0,null,null)$$), 'Só o Master vê os pagamentos.';
select pg_temp.como('a1'); insert into r(n,got,want) select 'meus ganhos traz o FDI da venda paga', (select string_agg(i->>'t', ',' order by i->>'t') from jsonb_array_elements(meus_ganhos()->'vendas') v, jsonb_array_elements(v->'itens') i where v->>'nome' = 'FDI A'), 'bonus,custas,fdi';
insert into r(n,got,want) select 'meus ganhos traz a porcentagem', meus_ganhos()->'regras'->>'fdi_pct', '10.00';
reset role;
insert into r(n,got,want) select 'logado não chama as contas internas', (has_function_privilege('authenticated','public.fdi_saldo(uuid,int,jsonb)','execute') or has_function_privilege('authenticated','public.pag_conferir(uuid,jsonb)','execute'))::text, 'false';
-- desfazer dezembro tira a liberação da reserva
set role authenticated; select pg_temp.como('c1'); select pag_desfazer(pg_temp.p('Cris FDI'),'2027-01-01'); select pag_desfazer(pg_temp.p('Cris FDI'),'2026-12-16'); reset role;
insert into r(n,got,want) select 'desfazer tira da reserva', string_agg(tipo||' '||valor, ', ' order by valor), 'retido 26.10, retido 47.00' from fdi_mov;
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
