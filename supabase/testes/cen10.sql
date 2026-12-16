-- base limpa: 01 a 09. Cobre a 2.4.
\set ON_ERROR_STOP 1
\pset footer off
\pset tuples_only on
insert into equipe(email,nome,membro,area,papel,master) values
 ('fe@t.br','Fernanda Santos','fernanda','com','consultor',false),('ra@t.br','Rafael Paiva','rafael','com','consultor',false),
 ('er@t.br','Eric Dias','eric','com','gestor',false),('gu@t.br','Gustavo Oliveira','gustavo','adm','adm',false),
 ('sd@t.br','Pessoa SDR','sdr1','com','sdr',false),('ma@t.br','Master TP','master','adm','adm',true);
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000f1','fe@t.br'),('00000000-0000-0000-0000-0000000000a1','ra@t.br'),('00000000-0000-0000-0000-0000000000e1','er@t.br'),
 ('00000000-0000-0000-0000-0000000000b1','gu@t.br'),('00000000-0000-0000-0000-0000000000d1','sd@t.br'),('00000000-0000-0000-0000-0000000000c1','ma@t.br');
create temp table r(i serial, n text, got text, want text); grant all on r to authenticated; grant all on sequence r_i_seq to authenticated;
create function pg_temp.como(x text) returns void language sql as $$ select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000'||x,false) $$;
create function pg_temp.tenta(s text) returns text language plpgsql as $$ begin execute s; return 'passou'; exception when others then return sqlerrm; end $$;
create function pg_temp.c(x text) returns uuid language sql as $$ select id from clientes where nome = x $$;
create function pg_temp.et(x text) returns text language sql as $$ select etapa||' '||coalesce(retorno_em::text,'-') from rd_cartoes where cliente_id = pg_temp.c(x) $$;
grant execute on all functions in schema pg_temp to authenticated;
-- 2.5: funil novo. Antes do 10 já existem cartões em cada etapa antiga
create function pg_temp.fs(x text) returns text language plpgsql as $$ begin return (select fase||' '||etapa||' '||(retorno_em is not null) from rd_cartoes where cliente_id = pg_temp.c(x)); end $$; grant execute on all functions in schema pg_temp to authenticated;
insert into clientes(nome,consultor_id) select 'V'||n, case when n>1 then '00000000-0000-0000-0000-0000000000f1'::uuid end from generate_series(1,7) n;
insert into rd_cartoes(cliente_id,etapa,ordem_max) select pg_temp.c('V'||n), (array['novo','novo','contato','estudo','fechamento','ganho','declinado'])[n], (array[1,1,3,4,6,7,5])[n] from generate_series(1,7) n;
update rd_cartoes set criado_por='00000000-0000-0000-0000-0000000000f1' where cliente_id=pg_temp.c('V2');
\i 10_funil_novo.sql
\i 10_funil_novo.sql
insert into r(n,got,want) select 'migração', string_agg(fase,' ' order by c.nome), 'leads negociacao negociacao negociacao documentacao ganho declinado' from rd_cartoes join clientes c on c.id=cliente_id where c.nome ~ '^V[0-9]';
set role authenticated; select pg_temp.como('f1');
select rd_cadastrar('{"nome":"C1","valor":"1.200,00"}'); insert into r(n,got,want) select 'consultor cai em Negociação', pg_temp.fs('C1')||' '||(dados->>'valor'), 'negociacao negociacao false 1.200,00' from rd_cartoes where cliente_id=pg_temp.c('C1');
select rd_cadastrar('{"nome":"C2","fase":"leads"}'); insert into r(n,got,want) select 'escolhe Leads', pg_temp.fs('C2'), 'leads novo false';
select rd_retorno(pg_temp.c('C2'), now()+interval '45 day','x'); insert into r(n,got,want) select 'retorno sai de Leads', pg_temp.fs('C2'), 'retorno contato true';
select rd_retorno(pg_temp.c('C2'), null); insert into r(n,got,want) select 'feito volta para Ligação', pg_temp.fs('C2'), 'ligacao contato false';
insert into r(n,got,want) select 'retorno pede data', pg_temp.tenta($$select rd_fase(pg_temp.c('C2'),'retorno')$$), 'Escolha uma data de retorno no futuro.';
select rd_fase(pg_temp.c('C2'),'retorno',now()+interval '3 day'); select rd_fase(pg_temp.c('C2'),'negociacao'); insert into r(n,got,want) select 'negociação limpa o retorno', pg_temp.fs('C2'), 'negociacao negociacao false';
select rd_retorno(pg_temp.c('C2'), now()+interval '2 day'); insert into r(n,got,want) select 'em negociação o retorno é só lembrete', pg_temp.fs('C2'), 'negociacao negociacao true';
select rd_fase(pg_temp.c('C2'),'followup'); insert into r(n,got,want) select 'follow-up', pg_temp.fs('C2'), 'followup negociacao true';
insert into r(n,got,want) select 'pular documentação pede motivo', pg_temp.tenta($$select rd_fase(pg_temp.c('C2'),'emissao')$$), 'Conte por que pulou a etapa.';
select rd_fase(pg_temp.c('C2'),'implantacao',null,'Feito em reunião'); insert into r(n,got,want) select 'pulou e a ADM recebeu', fase||' '||(pulos ? 'emissao')||' '||(select count(*) from tarefas where titulo='Implantação: C2'), 'implantacao true 1' from rd_cartoes where cliente_id=pg_temp.c('C2');
select rd_fase(pg_temp.c('C2'),'documentacao'); select rd_fase(pg_temp.c('C2'),'emissao'); select rd_fase(pg_temp.c('C2'),'implantacao'); insert into r(n,got,want) select 'ADM recebe uma vez só; voltar limpa o pulo', (select count(*) from tarefas where titulo='Implantação: C2')||' '||pulos::text, '1 {}' from rd_cartoes where cliente_id=pg_temp.c('C2');
insert into r(n,got,want) select 'consultor não põe na Carteira', pg_temp.tenta($$select rd_fase(pg_temp.c('C2'),'ganho')$$), 'Só a Administração e o Master mexem na Carteira.';
select registrar_envio(jsonb_build_object('id',pg_temp.c('C1')),'planoacao','E','{"op":"Amil","plano":"S450","valor":"4.000,00"}');
insert into r(n,got,want) select 'e-mail troca o valor e não a etapa', fase||' '||(dados ? 'valor')||' '||(dados->'proposta'->>'vl'), 'negociacao false 4.000,00' from rd_cartoes where cliente_id=pg_temp.c('C1');
select rd_declinar(pg_temp.c('C1'),'Preço'); insert into r(n,got,want) select 'declinado', pg_temp.fs('C1'), 'declinado declinado false'; select rd_reabrir(pg_temp.c('C1')); insert into r(n,got,want) select 'reabre em Negociação', pg_temp.fs('C1'), 'negociacao negociacao false';
select rd_etapa(pg_temp.c('C1'),'fechamento'); insert into r(n,got,want) select 'programa 2.4 segue', pg_temp.fs('C1'), 'documentacao fechamento false';
reset role; create temp table idn as select pg_temp.c('C2') id, pg_temp.c('C1') id2; grant all on idn to authenticated; set role authenticated;
select pg_temp.como('b1');
insert into r(n,got,want) select 'ADM não mexe em venda', pg_temp.tenta($$select rd_fase(pg_temp.c('V3'),'documentacao')$$), 'Só o Comercial leva o cartão para esta etapa.';
select rd_fase(pg_temp.c('C2'),'ganho'); insert into r(n,got,want) select 'ADM põe na Carteira', fase||' '||(fechado_em is not null), 'ganho true' from rd_cartoes where cliente_id=pg_temp.c('C2');
select rd_fase(pg_temp.c('C2'),'implantacao'); insert into r(n,got,want) select 'ADM tira da Carteira', fase||' '||(fechado_em is null), 'implantacao true' from rd_cartoes where cliente_id=pg_temp.c('C2');
select pg_temp.como('a1'); insert into r(n,got,want) select 'colega não move', pg_temp.tenta($$select rd_fase((select id2 from idn),'emissao')$$), 'Este cliente não está com você.';
reset role; update perfis set papel='sdr' where id='00000000-0000-0000-0000-0000000000a1'; set role authenticated; select pg_temp.como('a1');
select rd_cadastrar('{"nome":"S1"}'); insert into r(n,got,want) select 'SDR cai em SDR', pg_temp.fs('S1'), 'sdr novo false'; select rd_fase(pg_temp.c('S1'),'ligacao'); insert into r(n,got,want) select 'SDR segue vendo na Ligação', pg_temp.fs('S1'), 'ligacao contato false';
insert into r(n,got,want) select 'sem consultor não vai para Negociação', pg_temp.tenta($$select rd_fase(pg_temp.c('S1'),'negociacao')$$), 'Escolha o consultor antes de avançar.';
reset role; insert into r(n,got,want) select 'visitante fora', has_function_privilege('anon','rd_fase(uuid,text,timestamptz,text,text)','execute')::text, 'false';
-- contas Master pelo arquivo do manual
insert into equipe(email,nome,membro,area,papel,ativo,master) values ('t@x.com','Tom Pires','tom','com','gestor',true,true);
select case when got is not distinct from want then 'ok   ' else 'FALHA' end, n, coalesce(got,'∅'), '(quer '||want||')' from r order by i;
