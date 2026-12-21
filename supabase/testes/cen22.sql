-- 2.13 Discador · listas (22): trocar o dono. Continua a base do cen21. e1 = gestor, c1 = Master, f1 e a1 = consultores, d1 = SDR, a2 = ADM
truncate r; reset role;
insert into listas (nome, dono) values ('Lista G', '00000000-0000-0000-0000-0000000000f1');
insert into lista_contatos (lista_id, numero, dados) select id, '+5511966667777', '{"nome":"Empresa G"}' from listas where nome = 'Lista G';
create function pg_temp.lg(x text) returns uuid language sql security definer as $$ select id from listas where nome = x $$;
create function pg_temp.dono(x text) returns text language sql security definer as $$ select dono::text from listas where nome = x $$;
grant execute on all functions in schema pg_temp to authenticated; set role authenticated;

select pg_temp.como('f1'); insert into r(n,got,want) select 'consultor não troca dono', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000a1')$$), 'Só o gestor ou o Master troca o dono da lista.';
select pg_temp.como('d1'); insert into r(n,got,want) select 'SDR não troca dono', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000a1')$$), 'Só o gestor ou o Master troca o dono da lista.';
select pg_temp.como('a2'); insert into r(n,got,want) select 'ADM não troca dono', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000a1')$$), 'Só o gestor ou o Master troca o dono da lista.';
insert into r(n,got,want) select 'nada mudou', pg_temp.dono('Lista G'), '00000000-0000-0000-0000-0000000000f1';

select pg_temp.como('e1');
insert into r(n,got,want) select 'gestor vê a lista do consultor', count(*)::text, '1' from lista_contatos where numero = '+5511966667777';
insert into r(n,got,want) select 'gestor troca o dono', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000a1')$$), 'passou';
insert into r(n,got,want) select 'dono novo', pg_temp.dono('Lista G'), '00000000-0000-0000-0000-0000000000a1';
select pg_temp.como('f1'); insert into r(n,got,want) select 'quem perdeu a lista não vê mais', count(*)::text, '0' from lista_contatos where numero = '+5511966667777';
select pg_temp.como('a1'); insert into r(n,got,want) select 'quem recebeu vê', count(*)::text, '1' from lista_contatos where numero = '+5511966667777';
insert into r(n,got,want) select 'quem recebeu pode ligar dela', pg_temp.tenta($$select ligacao_iniciar('11 96666-7777', null, (select id from lista_contatos where numero='+5511966667777'))$$) not like 'Este contato não está nas suas listas.', 'true';

select pg_temp.como('e1');
insert into r(n,got,want) select 'ADM não recebe lista', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000a2')$$), 'A Administração e o TP Select não ligam de listas.';
insert into r(n,got,want) select 'pessoa inventada recusa', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), gen_random_uuid())$$), 'Escolha uma pessoa com acesso.';
insert into r(n,got,want) select 'sem dono recusa', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), null)$$), 'Escolha uma pessoa com acesso.';
insert into r(n,got,want) select 'lista inventada recusa', pg_temp.tenta($$select lista_dono(gen_random_uuid(), '00000000-0000-0000-0000-0000000000f1')$$), 'Lista não encontrada.';
reset role; update perfis set ativo = false where id = '00000000-0000-0000-0000-0000000000f1'; set role authenticated; select pg_temp.como('e1');
insert into r(n,got,want) select 'pessoa sem acesso não recebe', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000f1')$$), 'Escolha uma pessoa com acesso.';
reset role; update perfis set ativo = true where id = '00000000-0000-0000-0000-0000000000f1'; set role authenticated;
insert into r(n,got,want) select 'dono segue o mesmo depois dos recusos', pg_temp.dono('Lista G'), '00000000-0000-0000-0000-0000000000a1';

select pg_temp.como('c1');
insert into r(n,got,want) select 'Master troca para o SDR', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000d1')$$), 'passou';
insert into r(n,got,want) select 'Master: dono novo', pg_temp.dono('Lista G'), '00000000-0000-0000-0000-0000000000d1';
insert into r(n,got,want) select 'repetir a troca passa', pg_temp.tenta($$select lista_dono(pg_temp.lg('Lista G'), '00000000-0000-0000-0000-0000000000d1')$$), 'passou';

reset role;
insert into r(n,got,want) select 'visitante não executa lista_dono', has_function_privilege('anon', 'public.lista_dono(uuid,uuid)', 'execute')::text, 'false';
insert into r(n,got,want) select 'logado executa lista_dono', has_function_privilege('authenticated', 'public.lista_dono(uuid,uuid)', 'execute')::text, 'true';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
