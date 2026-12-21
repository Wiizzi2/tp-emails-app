-- 2.12 Lote A: documentos, demandas, desligar, clientes do e-mail. Continua a base do cen16
truncate r; reset role;
-- documentos: gestora (b1) não anexa nem apaga em cliente de outro consultor
reset role; insert into documentos (cliente_id, nome, caminho, tipo, enviado_por) select c.id, 'x.pdf', c.id||'/x.pdf', 'outro', (select id from perfis where right(id::text,2)='e1') from clientes c where c.nome='Guardado';
update rd_cartoes set sdr_pessoa=pg_temp.p('Ana SDR'), fase='negociacao' where cliente_id=(select id from clientes where nome='Guardado'); update clientes set consultor_id=(select id from perfis where right(id::text,2)='e1') where nome='Guardado';
set role authenticated; select pg_temp.como('b1');
insert into r(n,got,want) select 'gestora não anexa no de outro', pg_temp.tenta($$insert into documentos (cliente_id,nome,caminho,tipo,enviado_por) select id,'y.pdf',id||'/y.pdf','outro',auth.uid() from clientes where nome='Guardado'$$) ~ 'row-level|policy' ::text, 'true';
delete from documentos where nome='x.pdf'; reset role; insert into r(n,got,want) select 'gestora não apaga no de outro', count(*)::text, '1' from documentos where nome='x.pdf'; set role authenticated;
-- demandas: ADM muda situação e resposta, não o pedido
reset role; select pg_temp.como('f1'); insert into tarefas (tipo,titulo,texto,area_resp,criado_por) values ('demanda','Pedido F','texto','adm',auth.uid());
set role authenticated; select pg_temp.como(pg_temp.adm());
insert into r(n,got,want) select 'ADM não muda o pedido', pg_temp.tenta($$update tarefas set titulo='trocado' where titulo='Pedido F'$$), 'A ADM muda só a situação e a resposta.';
insert into r(n,got,want) select 'ADM responde', pg_temp.tenta($$update tarefas set status='feita', resposta='ok', concluida_em=now() where titulo='Pedido F'$$), 'passou';
-- desligar
reset role; create temp table eqx as select right(f.id::text,2) k, to_jsonb(e)||'{"ativo":false}' j from equipe e join perfis f on f.email=e.email; grant select on eqx to authenticated; select pg_temp.como('c1'); set role authenticated;
insert into r(n,got,want) select 'abertos da Fernanda', (abertos_de((select email from perfis where right(id::text,2)='f1'))>0)::text, 'true';
insert into r(n,got,want) select 'não desliga com abertos', pg_temp.tenta($$select rd_equipe_salvar((select j from eqx where k='f1'))$$) ~ '^Redistribua os \d+ clientes? abertos? antes de desligar\.$' ::text, 'true';
reset role; update clientes set consultor_id=null where consultor_id=(select id from perfis where right(id::text,2)='a1') and id in (select cliente_id from rd_cartoes where fase not in ('ganho','declinado')); set role authenticated; select pg_temp.como('c1');
insert into r(n,got,want) select 'desliga quem só tem Carteira', pg_temp.tenta($$select rd_equipe_salvar((select j from eqx where k='a1'))$$), 'passou';
-- cliente criado por e-mail entra no RD
select pg_temp.como(pg_temp.adm()); select registrar_envio(jsonb_build_object('nome','Novo do Email','cnpj','12.345.678/0001-95'), 'proposta', 'Assunto', '{}');
reset role; insert into r(n,got,want) select 'e-mail cria cartão', coalesce((select r.fase from rd_cartoes r join clientes c on c.id=r.cliente_id where c.nome='Novo do Email'),'sem'), 'leads';
insert into r(n,got,want) select 'ninguém fora do RD', count(*)::text, '0' from clientes c where not exists (select 1 from rd_cartoes r where r.cliente_id=c.id);
-- cliente do dia a dia (já ativo) não volta para o RD pelo e-mail
reset role; insert into clientes (nome, etapa, consultor_id) values ('Antigo Ativo','ativo',(select id from perfis where right(id::text,2)='a1')); set role authenticated;
select pg_temp.como('e1'); select registrar_envio(jsonb_build_object('id',(select id from clientes where nome='Antigo Ativo')), 'boleto', 'Boleto', '{}'); reset role;
insert into r(n,got,want) select 'dia a dia não ganha cartão', count(*)::text, '0' from rd_cartoes r join clientes c on c.id=r.cliente_id where c.nome='Antigo Ativo';
insert into r(n,got,want) select 'Carteira antiga não bloqueia desligar', abertos_de((select email from perfis where right(id::text,2)='a1'))::text, '0';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
