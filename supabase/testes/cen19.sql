-- 2.12 Lote B. Continua a base do cen18. c1 = Tom
truncate r; reset role;
create temp table vx as select (select id from clientes where nome='Venda Um') um, (select id from clientes where nome='Enviado') env; grant select on vx to authenticated;
select pg_temp.como('c1');
create function pg_temp.cf(p text, i jsonb) returns text language plpgsql security definer as $$ begin perform pag_conferir(pg_temp.p(p), i); return 'passou'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated; set role authenticated;
insert into r(n,got,want) select 'comissão certa passa', pg_temp.cf('Vera Venda', jsonb_build_array(jsonb_build_object('t','bonus','c',(select um from vx),'v',517))), 'passou';
insert into r(n,got,want) select 'comissão a mais recusa', pg_temp.cf('Vera Venda', jsonb_build_array(jsonb_build_object('t','bonus','c',(select um from vx),'v',600))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'venda sem boleto recusa', pg_temp.cf('Vera Venda', jsonb_build_array(jsonb_build_object('t','bonus','c',(select env from vx),'v',1))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'venda de outro recusa', pg_temp.cf('Ana SDR', jsonb_build_array(jsonb_build_object('t','bonus','c',(select um from vx),'v',1))), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'VT certo passa', pg_temp.cf('Ana SDR', '[{"t":"vt","n":20,"u":10,"v":200},{"t":"extra","v":-35.5}]'), 'passou';
insert into r(n,got,want) select 'VT com valor de dia errado', pg_temp.cf('Ana SDR', '[{"t":"vt","n":20,"u":12,"v":240}]'), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'fixo acima do combinado', pg_temp.cf('Ana SDR', '[{"t":"fixo","v":2000}]'), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'item desconhecido', pg_temp.cf('Ana SDR', '[{"t":"premio","v":50}]'), 'O valor não bate com a conta da base. Atualize o programa.';
insert into r(n,got,want) select 'pagar usa a conferência', pg_temp.tenta($$select pag_pagar(pg_temp.p('Ana SDR'),'2026-12-01','2026-12-15','2026-12-15','[{"t":"fixo","v":2000}]',2000,null,null)$$), 'O valor não bate com a conta da base. Atualize o programa.';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
