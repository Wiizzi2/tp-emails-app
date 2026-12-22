-- 2.16 aba Clientes (25). Continua a base do cen24. Espera a tabela temporária antes25 (foto da base antes do 25), criada no db.sh.
-- 5a = gestor, 5b = Master, 5c = ADM, 5d = TP Select, 5e = consultor, 5f = SDR, 6a = gestor desligado
truncate r; reset role;
insert into equipe(email,nome,membro,area,papel,ativo,master) values
 ('g25@t.br','Gestor Painel','g25','com','gestor',true,false),('m25@t.br','Master Painel','m25','adm','adm',true,true),('a25@t.br','ADM Painel','a25','adm','adm',true,false),
 ('s25@t.br','Select Painel','s25','adm','select',true,false),('c25@t.br','Consultor Painel','c25','com','consultor',true,false),('d25@t.br','SDR Painel','d25','com','sdr',true,false),
 ('x25@t.br','Gestor Saiu','x25','com','gestor',false,false);
insert into auth.users(id,email) values ('00000000-0000-0000-0000-00000000005a','g25@t.br'),('00000000-0000-0000-0000-00000000005b','m25@t.br'),('00000000-0000-0000-0000-00000000005c','a25@t.br'),
 ('00000000-0000-0000-0000-00000000005d','s25@t.br'),('00000000-0000-0000-0000-00000000005e','c25@t.br'),('00000000-0000-0000-0000-00000000005f','d25@t.br'),('00000000-0000-0000-0000-00000000006a','x25@t.br');
update perfis set ativo = false where id = '00000000-0000-0000-0000-00000000006a';

-- o 25 não mexeu em nada que já existia
insert into r(n,got,want) select 'o 25 não muda clientes, cartões, vendas, vidas nem pagamentos', pg_temp.foto25(), (select f from antes25);
insert into r(n,got,want) select 'tabela nova começa vazia', count(*)::text, '0' from clientes_info;

-- contas de apoio
insert into r(n,got,want) select 'reais em texto', concat_ws(' ', cli_reais('R$ 1.234,56'), cli_reais('1234.5'), cli_reais('1.234'), coalesce(cli_reais('abc')::text,'nulo'), coalesce(cli_reais(null)::text,'nulo')), '1234.56 1234.50 1234.00 nulo nulo';
insert into r(n,got,want) select 'data em texto', concat_ws(' ', cli_data('01/02/2027'), cli_data('2027-03-04'), coalesce(cli_data('31/02/2027')::text,'nulo'), coalesce(cli_data('março')::text,'nulo')), '2027-02-01 2027-03-04 nulo nulo';
insert into r(n,got,want) select 'próximo aniversário', concat_ws(' ', cli_aniv('2020-05-10','2026-12-22'), cli_aniv('2024-02-29','2027-01-10'), cli_aniv('2027-03-10','2026-12-22'), cli_aniv('2020-12-22','2026-12-22')), '2027-05-10 2027-02-28 2027-03-10 2026-12-22';

-- quem vê: Master, gestor, ADM e TP Select; consultor, SDR, desligado e visitante não
create function pg_temp.vc(x text) returns text language plpgsql as $$ begin perform pg_temp.como(x); perform clientes_painel(); perform clientes_lista_painel(); return 'vê'; exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
insert into r(n,got,want) select 'Master vê', pg_temp.vc('5b'), 'vê';
insert into r(n,got,want) select 'gestor vê', pg_temp.vc('5a'), 'vê';
insert into r(n,got,want) select 'ADM vê', pg_temp.vc('5c'), 'vê';
insert into r(n,got,want) select 'TP Select vê', pg_temp.vc('5d'), 'vê';
insert into r(n,got,want) select 'consultor é recusado', pg_temp.vc('5e'), 'Só a Administração, o TP Select, os gestores e o Master veem esta aba.';
insert into r(n,got,want) select 'SDR é recusado', pg_temp.vc('5f'), 'Só a Administração, o TP Select, os gestores e o Master veem esta aba.';
insert into r(n,got,want) select 'gestor desligado é recusado', pg_temp.vc('6a'), 'Só a Administração, o TP Select, os gestores e o Master veem esta aba.';
select pg_temp.como('5e');
insert into r(n,got,want) select 'consultor não lê a tabela nova direto', pg_temp.tenta($$select * from clientes_info$$), 'permission denied for table clientes_info';
insert into r(n,got,want) select 'consultor não chama a conta interna', pg_temp.tenta($$select * from cli_linhas()$$), 'permission denied for function cli_linhas';
insert into r(n,got,want) select 'consultor não corrige', pg_temp.tenta($$select clientes_info_salvar((select id from clientes limit 1), '{"vidas":"3"}')$$), 'Só a Administração, o TP Select, os gestores e o Master corrigem estes dados.';
select pg_temp.como('5f');
insert into r(n,got,want) select 'SDR não corrige', pg_temp.tenta($$select clientes_info_salvar((select id from clientes limit 1), '{"vidas":"3"}')$$), 'Só a Administração, o TP Select, os gestores e o Master corrigem estes dados.';
reset role;
insert into r(n,got,want) select 'visitante fora', (has_function_privilege('anon','clientes_painel()','execute') or has_function_privilege('anon','clientes_lista_painel()','execute') or has_function_privilege('anon','clientes_info_salvar(uuid,jsonb)','execute'))::text, 'false';
insert into r(n,got,want) select 'logado sem acesso direto à tabela', has_table_privilege('authenticated','clientes_info','select')::text, 'false';

-- a conta: foto do painel antes, clientes de teste, foto depois
set role authenticated; select pg_temp.como('5b');
create temp table p0 as select clientes_painel() j; reset role; grant all on p0 to authenticated;
create function pg_temp.hj() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.an(d date) returns text language sql security definer as $$ select cli_aniv(d, pg_temp.hj())::text $$; grant execute on all functions in schema pg_temp to authenticated;
insert into clientes (nome, cnpj, operadora) values
 ('AAA Painel K0', null, null),
 ('Painel K1', '11.111.111/0001-11', 'ZOp Alfa'),
 ('Painel K2', '22.222.222/0001-22', 'zop alfa '),
 ('Painel K3', '123.456.789-09', 'ZÓp Alfa'),
 ('Painel K4', null, 'ZOp Beta'),
 ('Painel K5', '55.555.555/0001-55', 'ZOp Beta'),
 ('Painel K6', '66.666.666/0001-66', 'ZOp Beta'),
 ('Painel K7', '77.777.777/0001-77', 'ZOp Beta'),
 ('Painel K8 vazio', null, null);
insert into clientes_info (cliente_id, vidas, valor_mensal, reajuste_em) values (pg_temp.c('Painel K1'), 10, 1000, pg_temp.hj() + 10), (pg_temp.c('AAA Painel K0'), null, null, pg_temp.hj());
insert into rd_cartoes (cliente_id, fase, dados, fechado_em) values
 (pg_temp.c('Painel K2'), 'ganho', jsonb_build_object('vidas','5','valor','2.500,50','vigencia', to_char(pg_temp.hj() - interval '1 year' + interval '40 days', 'DD/MM/YYYY')), now()),
 (pg_temp.c('Painel K3'), 'ganho', jsonb_build_object('tipo','pf','vidas','4','reajuste', (array['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'])[extract(month from pg_temp.hj() + 70)::int]), now() - interval '70 days'),
 (pg_temp.c('Painel K5'), 'negociacao', '{"vidas":"50","valor":"9.000,00"}', null),
 (pg_temp.c('Painel K6'), 'ganho', '{"vidas":"8","valor":"700,00"}', now()),
 (pg_temp.c('Painel K7'), 'declinado', '{"vidas":"9"}', now());
insert into vendas (cliente_id, valor, cancelamento, vence) values (pg_temp.c('Painel K2'), 3000, 'sem', pg_temp.hj());
insert into vendas (cliente_id, valor, cancelamento, vence, cancelou_em) values (pg_temp.c('Painel K6'), 700, 'sem', pg_temp.hj(), now());
insert into beneficiarios (cliente_id, nome, valor, ativo) values (pg_temp.c('Painel K4'),'B1',100,true),(pg_temp.c('Painel K4'),'B2',200,true),(pg_temp.c('Painel K4'),'B3',300,true),(pg_temp.c('Painel K4'),'B4',999,false);

set role authenticated; select pg_temp.como('5a');
create temp table p1 as select clientes_painel() j; create temp table l1 as select x from jsonb_array_elements(clientes_lista_painel()) x where x->>'nome' like '%Painel K%';
create function pg_temp.op(j jsonb, k text) returns text language sql as $$ select concat_ws(' ', e->>'cnpjs', e->>'clientes', e->>'vidas', e->>'valor') from jsonb_array_elements(j->'operadoras') e where lower(translate(regexp_replace(e->>'operadora','\s','','g'),'Óó','Oo')) = k $$;
create function pg_temp.d(k text, f text) returns text language sql as $$ select ((select (j->k->>f)::numeric from p1) - (select (j->k->>f)::numeric from p0))::text $$;
create function pg_temp.li(n text, f text) returns text language sql as $$ select coalesce(x->>f, 'nulo') from l1 where x->>'nome' = n $$;
insert into r(n,got,want) select 'CNPJs diferentes por operadora (nome sem acento/maiúscula/espaço, CPF não conta, funil/cancelado/declinado fora)', pg_temp.op(j,'zopalfa'), '2 3 19 4000.00' from p1;
insert into r(n,got,want) select 'operadora só com cliente sem documento', pg_temp.op(j,'zopbeta'), '0 1 3 600.00' from p1;
insert into r(n,got,want) select 'total: clientes da carteira', pg_temp.d('total','clientes'), '6';
insert into r(n,got,want) select 'total: CNPJs', pg_temp.d('total','cnpjs'), '2';
insert into r(n,got,want) select 'total: vidas', pg_temp.d('total','vidas'), '22';
insert into r(n,got,want) select 'total: valor mensal', pg_temp.d('total','valor'), '4600.00';
insert into r(n,got,want) select 'total: quantos têm valor', pg_temp.d('total','com_valor'), '3';
insert into r(n,got,want) select 'total: famílias', pg_temp.d('total','familias'), '1';
insert into r(n,got,want) select 'sem consultor', pg_temp.d('sem_consultor','carteira')||' '||pg_temp.d('sem_consultor','funil'), '6 1';
insert into r(n,got,want) select 'ganhos no mês (K3 fechou há 70 dias, K6 cancelou)', pg_temp.d('ganhos_mes','clientes')||' '||pg_temp.d('ganhos_mes','valor'), '1 3000.00';
insert into r(n,got,want) select 'funil por etapa', ((select coalesce((j->'etapas'->>'negociacao')::int,0) from p1) - (select coalesce((j->'etapas'->>'negociacao')::int,0) from p0))::text, '1';
insert into r(n,got,want) select 'faixa de 30 dias', pg_temp.d('faixas','d30'), '2';
insert into r(n,got,want) select 'reajuste mais perto é o de hoje', concat_ws(' ', j->'proximo'->>'nome', j->'proximo'->>'dias', j->'proximo'->>'fonte'), 'AAA Painel K0 0 adm' from p1;
insert into r(n,got,want) select 'situação de cada um', string_agg(x->>'nome'||'='||(x->>'situacao'), ' ' order by x->>'nome'), 'AAA Painel K0=carteira Painel K1=carteira Painel K2=carteira Painel K3=carteira Painel K4=carteira Painel K5=funil Painel K6=cancelado Painel K7=declinado Painel K8 vazio=carteira' from l1;
insert into r(n,got,want) select 'vidas e de onde vêm', string_agg(coalesce(x->>'vidas','-')||'/'||coalesce(x->>'vidas_fonte','-'), ' ' order by x->>'nome'), '-/- 10/adm 5/rd 4/rd 3/vidas 50/rd 8/rd 9/rd -/-' from l1;
insert into r(n,got,want) select 'valor e de onde vem (venda vale mais que o cartão, cancelada não vale)', string_agg(coalesce(x->>'valor','-')||'/'||coalesce(x->>'valor_fonte','-'), ' ' order by x->>'nome'), '-/- 1000.00/adm 3000.00/venda -/- 600.00/vidas 9000.00/rd 700.00/rd -/- -/-' from l1;
insert into r(n,got,want) select 'reajuste: ordem e fonte', string_agg(x->>'nome'||'/'||(x->>'reajuste_fonte'), ' ' order by (x->>'reajuste')::date, x->>'nome') filter (where x->>'reajuste' is not null), 'AAA Painel K0/adm Painel K1/adm Painel K2/vigencia Painel K3/mes' from l1;
insert into r(n,got,want) select 'reajuste da vigência e do mês', pg_temp.li('Painel K2','reajuste')||' '||pg_temp.li('Painel K3','reajuste'), (pg_temp.hj()+40)::text||' '||date_trunc('month', pg_temp.hj()+70)::date::text;
insert into r(n,got,want) select 'cliente sem nada fica vazio', concat_ws(' ', pg_temp.li('Painel K8 vazio','vidas'), pg_temp.li('Painel K8 vazio','valor'), pg_temp.li('Painel K8 vazio','reajuste'), pg_temp.li('Painel K8 vazio','operadora')), 'nulo nulo nulo nulo';
insert into r(n,got,want) select 'família pelo cartão e pelo CPF', pg_temp.li('Painel K3','tipo')||' '||pg_temp.li('Painel K1','tipo'), 'familia empresa';

-- corrigir: ADM grava, chave vazia apaga a correção, erros claros
select pg_temp.como('5c');
insert into r(n,got,want) select 'vidas com letra', pg_temp.tenta($$select clientes_info_salvar(pg_temp.c('Painel K2'), '{"vidas":"dez"}')$$), 'Vidas: só números.';
insert into r(n,got,want) select 'data que não existe', pg_temp.tenta($$select clientes_info_salvar(pg_temp.c('Painel K2'), '{"reajuste_em":"31/02/2027"}')$$), 'Data do reajuste: use dia, mês e ano.';
insert into r(n,got,want) select 'ADM corrige', (select concat_ws(' ', x->>'vidas', x->>'valor', x->>'valor_fonte', x->>'operadora', x->>'reajuste') from (select clientes_info_salvar(pg_temp.c('Painel K2'), '{"vidas":"7","valor_mensal":"3.100,00","operadora":"Omint","reajuste_em":"2020-06-15"}') x) z), '7 3100.00 adm Omint '||pg_temp.an('2020-06-15');
select pg_temp.como('5d');
insert into r(n,got,want) select 'TP Select apaga só as vidas', (select concat_ws(' ', x->>'vidas', x->>'vidas_fonte', x->>'valor') from (select clientes_info_salvar(pg_temp.c('Painel K2'), '{"vidas":""}') x) z), '5 rd 3100.00';
reset role;
insert into r(n,got,want) select 'a correção fica registrada no histórico', count(*)::text, '2' from eventos where cliente_id = pg_temp.c('Painel K2') and descricao = 'Dados da carteira corrigidos na aba Clientes.';
insert into r(n,got,want) select 'a operadora do cliente foi trocada', operadora, 'Omint' from clientes where nome = 'Painel K2';
insert into r(n,got,want) select 'quem corrigiu', (select membro from perfis where id = mudou_por), 's25' from clientes_info where cliente_id = pg_temp.c('Painel K2');
-- rodar o 25 de novo não apaga o que a ADM corrigiu
\i 25_clientes_painel.sql
insert into r(n,got,want) select 'rodar de novo mantém as correções', concat_ws(' ', valor_mensal, reajuste_em), '3100.00 2020-06-15' from clientes_info where cliente_id = pg_temp.c('Painel K2');
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
