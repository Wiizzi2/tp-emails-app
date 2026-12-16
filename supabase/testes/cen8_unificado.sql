-- roda depois do cen7_rd.sql, na mesma base de teste
\set ON_ERROR_STOP 1
\pset footer off
\pset tuples_only on
create temp table r(i serial, n text, got text, want text); grant all on r to authenticated; grant all on sequence r_i_seq to authenticated;
create function pg_temp.como(x text) returns void language sql as $$ select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000'||x,false) $$;
create function pg_temp.tenta(s text) returns text language plpgsql as $$ begin execute s; return 'passou'; exception when others then return sqlerrm; end $$;
create function pg_temp.c(x text) returns uuid language sql as $$ select id from clientes where nome = x $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated; select pg_temp.como('f1');
select rd_cadastrar('{"nome":"Uni","cnpj":"66666666000166","origem":"Indicação","indicador":"João"}');
insert into r(n,got,want) select 'cadastro guarda origem', dados->>'origem'||' '||(dados->>'indicador'), 'Indicação João' from rd_cartoes where cliente_id=pg_temp.c('Uni');
-- e-mail ensina o cartão
select registrar_envio(jsonb_build_object('id',pg_temp.c('Uni')),'primeiro','Oi','{"opAtual":"Amil","atual":"5.000,00","origem":"Site","indicador":""}');
insert into r(n,got,want) select 'primeiro: feito e aprende', etapa||' '||(feitos?'primeiro')||' '||(dados->>'plano_hoje')||' '||(dados->>'custo_hoje')||' '||(dados->>'origem')||' '||(dados->>'indicador'), 'estudo true Amil 5.000,00 Site João' from rd_cartoes where cliente_id=pg_temp.c('Uni');
select registrar_envio(jsonb_build_object('id',pg_temp.c('Uni')),'cotacao','E','{"vidas":"10","opAtual":"","dest":1,"opts":[{"op":"Amil","pl":"A","vl":"1,00"},{"op":"Porto Saúde","pl":"P400","ac":"Apartamento","co":"Sem coparticipação","vl":"4.200,00","x":"lixo"}]}');
insert into r(n,got,want) select 'estudo: opções e recomendada', jsonb_array_length(dados->'opcoes')||' '||(dados->'proposta'->>'pl')||' '||(dados->>'plano_hoje')||' '||(dados->'proposta'?'x'), '2 P400 Amil false' from rd_cartoes where cliente_id=pg_temp.c('Uni');
select registrar_envio(jsonb_build_object('id',pg_temp.c('Uni')),'planoacao','P','{"op":"Porto Saúde","plano":"P400","valor":"4.100,00","vig":"2027-02-01"}');
insert into r(n,got,want) select 'plano de ação completa a proposta', (dados->'proposta'->>'vl')||' '||(dados->'proposta'->>'ac')||' '||(dados->>'vigencia')||' '||etapa, '4.100,00 Apartamento 2027-02-01 negociacao' from rd_cartoes where cliente_id=pg_temp.c('Uni');
-- pular
insert into r(n,got,want) select 'pular exige motivo', pg_temp.tenta($$select rd_pular(pg_temp.c('Uni'),'pedido','')$$), 'Escolha o motivo.';
insert into r(n,got,want) select 'Outro exige explicação', pg_temp.tenta($$select rd_pular(pg_temp.c('Uni'),'pedido','Outro','  ')$$), 'Conte o motivo em poucas palavras.';
select rd_pular(pg_temp.c('Uni'),'pedido','Outro','Assinou no portal');
insert into r(n,got,want) select 'pula e avança com motivo', etapa||' '||(pulos->'pedido'->>'detalhe'), 'fechamento Assinou no portal' from rd_cartoes where cliente_id=pg_temp.c('Uni');
insert into r(n,got,want) select 'motivo na história', descricao, 'Sem e-mail: Pedido para assinatura. Motivo: Outro (Assinou no portal)' from eventos where cliente_id=pg_temp.c('Uni') and tipo='pulo';
select rd_mover(pg_temp.c('Uni'),'negociacao');
insert into r(n,got,want) select 'voltar desfaz o pulo, não o feito', (pulos?'pedido')||' '||(feitos?'cotacao'), 'false true' from rd_cartoes where cliente_id=pg_temp.c('Uni');
select rd_declinar(pg_temp.c('Uni'),'Preço'); select rd_reabrir(pg_temp.c('Uni'));
insert into r(n,got,want) select 'reabre onde parou', etapa, 'negociacao' from rd_cartoes where cliente_id=pg_temp.c('Uni');
select registrar_envio(jsonb_build_object('id',pg_temp.c('Uni')),'repasse','R','{"op":"Porto Saúde","plano":"P400"}');
insert into r(n,got,want) select 'e-mail adiantado marca o que faltou dizer', etapa||' '||(pulos->'pedido'->>'motivo'), 'ganho Não informado' from rd_cartoes where cliente_id=pg_temp.c('Uni');
select rd_pular(pg_temp.c('Uni'),'pedido','Feito por WhatsApp');
insert into r(n,got,want) select 'dá para explicar depois, sem duplicar ganho', etapa||' '||(pulos->'pedido'->>'motivo')||' '||(select count(*) from tarefas where titulo='Contrato assinado: Uni'), 'ganho Feito por WhatsApp 0' from rd_cartoes where cliente_id=pg_temp.c('Uni');
-- pular direto até assinado
select rd_cadastrar('{"nome":"Rapido"}'); select rd_pular(pg_temp.c('Rapido'),'repasse','Feito em reunião');
insert into r(n,got,want) select 'pular tudo fecha e avisa a ADM', r.etapa||' '||(select count(*) from jsonb_object_keys(r.pulos))||' '||(select count(*) from tarefas where titulo='Contrato assinado: Rapido'), 'ganho 5 1' from rd_cartoes r where cliente_id=pg_temp.c('Rapido');
-- só comercial; e versão antiga do programa continua
select rd_cadastrar('{"nome":"Velho"}'); select rd_mover(pg_temp.c('Velho'),'estudo',null,'Ligação: falou com o cliente','ligacao');
insert into r(n,got,want) select 'programa 2.0 segue funcionando', etapa||' '||(pulos->'primeiro'->>'motivo'), 'estudo Ligação: falou com o cliente' from rd_cartoes where cliente_id=pg_temp.c('Velho');
select rd_salvar(pg_temp.c('Velho'),'{"proposta":{"op":"Amil","vl":"9,00"},"vidas":"3"}');
insert into r(n,got,want) select 'salvar parcial não mexe no nome', k.nome||' '||(c.dados->'proposta'->>'op'), 'Velho Amil' from rd_cartoes c join clientes k on k.id=c.cliente_id where k.nome='Velho';
select pg_temp.como('b1');
insert into r(n,got,want) select 'ADM não pula', pg_temp.tenta($$select rd_pular(pg_temp.c('Velho'),'cotacao','Feito em reunião')$$), 'Só o Comercial pula etapas.';
select registrar_envio(jsonb_build_object('id',pg_temp.c('Velho')),'efetivacao','Ef');
insert into r(n,got,want) select 'ADM efetiva sem cobrar motivo', etapa||' '||(pulos?'cotacao'), 'ganho false' from rd_cartoes where cliente_id=pg_temp.c('Velho');
reset role;
insert into r(n,got,want) select 'visitante não pula', has_function_privilege('anon','rd_pular(uuid,text,text,text)','execute')::text, 'false';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end, n, coalesce(got,'∅'), '(quer '||want||')' from r order by i;
