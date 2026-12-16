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
set role authenticated; select pg_temp.como('f1');
select rd_cadastrar('{"nome":"N9","cnpj":"77777777000177"}');
insert into r(n,got,want) select 'cadastro fica em Novos, sem data', pg_temp.et('N9'), 'novo -';
insert into r(n,got,want) select 'consultor é o dono', (consultor_id=auth.uid())::text, 'true' from clientes where nome='N9';
select registrar_envio(jsonb_build_object('id',pg_temp.c('N9')),'cotacao','E','{"vidas":"10","dest":0,"opts":[{"op":"Amil","pl":"S450","vl":"4.000,00"}]}');
insert into r(n,got,want) select 'e-mail não move', pg_temp.et('N9')||' '||(dados->>'vidas')||' '||(feitos?'cotacao')||' '||pulos::text, 'novo - 10 true {}' from rd_cartoes where cliente_id=pg_temp.c('N9');
select rd_etapa(pg_temp.c('N9'),'contato'); insert into r(n,got,want) select 'anda uma etapa', pg_temp.et('N9'), 'contato -';
insert into r(n,got,want) select 'pular pede motivo', pg_temp.tenta($$select rd_etapa(pg_temp.c('N9'),'negociacao')$$), 'Conte por que pulou a etapa.';
insert into r(n,got,want) select 'Outro pede texto', pg_temp.tenta($$select rd_etapa(pg_temp.c('N9'),'negociacao','Outro')$$), 'Conte o motivo em poucas palavras.';
select rd_etapa(pg_temp.c('N9'),'negociacao','Feito em reunião');
insert into r(n,got,want) select 'pulou com motivo', etapa||' '||(pulos->'estudo'->>'motivo'), 'negociacao Feito em reunião' from rd_cartoes where cliente_id=pg_temp.c('N9');
select rd_retorno(pg_temp.c('N9'), now()+interval '1 day'); insert into r(n,got,want) select 'marca retorno', (retorno_em is not null)::text, 'true' from rd_cartoes where cliente_id=pg_temp.c('N9');
select rd_etapa(pg_temp.c('N9'),'estudo'); insert into r(n,got,want) select 'voltar mantém retorno e tira o pulo', (retorno_em is not null)||' '||pulos::text, 'true {}' from rd_cartoes where cliente_id=pg_temp.c('N9');
select rd_retorno(pg_temp.c('N9'),null,'Retorno feito'); insert into r(n,got,want) select 'retorno feito', pg_temp.et('N9'), 'estudo -';
insert into r(n,got,want) select 'passado não vale', pg_temp.tenta($$select rd_retorno(pg_temp.c('N9'), now()-interval '1 day')$$), 'Escolha uma data de retorno no futuro.';
select rd_declinar(pg_temp.c('N9'),'Preço'); select rd_reabrir(pg_temp.c('N9')); insert into r(n,got,want) select 'reabre na mais adiantada', pg_temp.et('N9'), 'negociacao -';
insert into r(n,got,want) select 'não devolve para Distribuir', pg_temp.tenta($$select rd_etapa(pg_temp.c('N9'),'distribuir')$$), 'Este cliente já tem consultor. Use Trocar consultor.';
-- documentos
insert into storage.objects(bucket_id,name,owner) values ('documentos', pg_temp.c('N9')||'/a.pdf', auth.uid());
insert into documentos(cliente_id,nome,caminho,tamanho) values (pg_temp.c('N9'),'Contrato social.pdf',pg_temp.c('N9')||'/a.pdf',10);
insert into r(n,got,want) select 'documento no histórico', descricao, 'Documento: Contrato social.pdf' from eventos where cliente_id=pg_temp.c('N9') and tipo='documento';
insert into r(n,got,want) select 'caminho de outro cliente não passa', left(pg_temp.tenta($$insert into documentos(cliente_id,nome,caminho) values (pg_temp.c('N9'),'x','00000000-0000-0000-0000-000000000000/x.pdf')$$),20), 'new row for relation';
create temp table idn as select pg_temp.c('N9') id; 
select pg_temp.como('a1');
insert into r(n,got,want) select 'colega não vê documento nem arquivo', (select count(*) from documentos)||' '||(select count(*) from storage.objects), '0 0';
insert into r(n,got,want) select 'colega não envia arquivo', left(pg_temp.tenta($$insert into storage.objects(bucket_id,name,owner) select 'documentos', id||'/z.pdf', auth.uid() from idn$$),30), 'new row violates row-level sec';
insert into r(n,got,want) select 'pasta estranha não quebra', left(pg_temp.tenta($$insert into storage.objects(bucket_id,name,owner) values ('documentos','solto.pdf',auth.uid())$$),30), 'new row violates row-level sec';
select pg_temp.como('b1');
insert into r(n,got,want) select 'ADM vê o documento', (select count(*) from documentos)||' '||(select count(*) from storage.objects), '1 1';
insert into r(n,got,want) select 'ADM não move venda', pg_temp.tenta($$select rd_etapa(pg_temp.c('N9'),'fechamento')$$), 'Só o Comercial move o cartão.';
-- ajustes
insert into tarefas(tipo,titulo,area_resp,status,criado_por,urgencia) values ('demanda','T1','adm','pendente',auth.uid(),'normal');
create temp table pz as select prazo from tarefas where titulo='T1';
select ajustes_salvar(4,'16:00',3,array[(now()+interval '400 day')::date]);
update tarefas set status='andamento' where titulo='T1';
insert into r(n,got,want) select 'regra nova não muda pedido aberto', ((select prazo from pz)=prazo)::text, 'true' from tarefas where titulo='T1';
reset role;
insert into r(n,got,want) select 'urgente com 4 h', (prazo_util('2027-03-01 10:00-03','urgente') at time zone 'America/Sao_Paulo')::text, '2027-03-01 14:00:00';
insert into r(n,got,want) select 'normal com 3 dias úteis', (prazo_util('2027-03-04 10:00-03','normal') at time zone 'America/Sao_Paulo')::text, '2027-03-09 18:00:00';
update ajustes set feriados='{2027-03-05}';
insert into r(n,got,want) select 'feriado não conta', (prazo_util('2027-03-04 10:00-03','normal') at time zone 'America/Sao_Paulo')::text, '2027-03-10 18:00:00';
update ajustes set urgente_horas=2,hoje_ate='17:00',normal_dias=1,feriados='{}';
insert into r(n,got,want) select 'padrão igual ao de antes', (prazo_util('2027-03-04 16:30-03','hoje') at time zone 'America/Sao_Paulo')||' '||(prazo_util('2027-03-05 17:00-03','urgente') at time zone 'America/Sao_Paulo'), '2027-03-05 17:00:00 2027-03-08 10:00:00';
set role authenticated; select pg_temp.como('f1');
insert into r(n,got,want) select 'consultor não muda prazos', pg_temp.tenta($$select ajustes_salvar(2,'17:00',1,'{}')$$), 'Só a Administração muda os prazos.';
select rd_etapa(pg_temp.c('N9'),'ganho','Feito em reunião');
insert into r(n,got,want) select 'assinado avisa a ADM', etapa||' '||(select count(*) from tarefas where titulo='Contrato assinado: N9'), 'ganho 1' from rd_cartoes where cliente_id=pg_temp.c('N9');
select rd_cadastrar('{"nome":"V23"}'); select rd_mover(pg_temp.c('V23'),'estudo',null,'Ligação: falou','ligacao'); insert into r(n,got,want) select 'programa 2.3 segue', pg_temp.et('V23'), 'estudo -';
reset role;
insert into r(n,got,want) select 'visitante fora', has_function_privilege('anon','rd_etapa(uuid,text,text,text)','execute')||' '||has_table_privilege('anon','documentos','select'), 'false false';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end, n, coalesce(got,'∅'), '(quer '||want||')' from r order by i;
