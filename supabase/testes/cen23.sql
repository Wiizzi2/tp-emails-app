-- 2.13 Discador · próximo da lista (23). Continua a base do cen22. f1 = consultor dono, a1 = consultor, e1 = gestor, a2 = ADM, c1 = Master
truncate r; reset role;
insert into listas (nome, dono) values ('Lista P', '00000000-0000-0000-0000-0000000000f1'), ('Lista Q', '00000000-0000-0000-0000-0000000000a1'), ('Lista R', '00000000-0000-0000-0000-0000000000f1');
-- 70 contatos que pediram para não ser ligados, sem nenhuma tentativa: ficam no topo da ordem e não podem esconder os outros
insert into lista_contatos (lista_id, numero) select (select id from listas where nome = 'Lista P'), '+55119' || lpad(i::text, 8, '0') from generate_series(1, 70) i;
insert into nao_ligar (numero) select numero from lista_contatos where lista_id = (select id from listas where nome = 'Lista P') on conflict do nothing;
-- A: 3 ligações esta semana por outra lista (Q) → a base recusaria; B: 5 tentativas na vida, 1 recente; D: 1 tentativa
insert into lista_contatos (lista_id, numero, tentativas, ultima_em) select id, '+5511955550001', 0, null from listas where nome = 'Lista P';
insert into lista_contatos (lista_id, numero, tentativas, ultima_em) select id, '+5511955550002', 5, now() - interval '1 hour' from listas where nome = 'Lista P';
insert into lista_contatos (lista_id, numero, tentativas, ultima_em) select id, '+5511955550001', 3, now() - interval '1 day' from listas where nome = 'Lista Q';
insert into ligacoes (protocolo, quem, contato_id, numero, direcao, canal, inicio)
  select proximo_protocolo(), '00000000-0000-0000-0000-0000000000a1', c.id, '+5511955550001', 'saida', 'central', now() - (i || ' hours')::interval
  from lista_contatos c join listas l on l.id = c.lista_id, generate_series(1, 3) i where l.nome = 'Lista Q' and c.numero = '+5511955550001';
insert into ligacoes (protocolo, quem, contato_id, numero, direcao, canal, inicio)
  select proximo_protocolo(), '00000000-0000-0000-0000-0000000000f1', c.id, '+5511955550002', 'saida', 'central', now() - (case when i = 1 then interval '1 hour' else (i * 3 || ' days')::interval + interval '5 days' end)
  from lista_contatos c join listas l on l.id = c.lista_id, generate_series(1, 5) i where l.nome = 'Lista P' and c.numero = '+5511955550002';
-- R: só tem um contato bloqueado
insert into lista_contatos (lista_id, numero) select id, '+5511900000001' from listas where nome = 'Lista R';
insert into nao_ligar (numero) values ('+5511900000001') on conflict do nothing;
create function pg_temp.lid(x text) returns uuid language sql security definer as $$ select id from listas where nome = x $$;
create function pg_temp.prox(x text) returns text language plpgsql as $$ begin return coalesce(public.lista_proximo(pg_temp.lid(x))->'contato'->>'numero', 'nenhum'); exception when others then return sqlerrm; end $$;
grant execute on all functions in schema pg_temp to authenticated; set role authenticated;

select pg_temp.como('f1');
insert into r(n,got,want) select 'mais de 60 bloqueados no topo: devolve o que pode ligar', pg_temp.prox('Lista P'), '+5511955550002';
insert into r(n,got,want) select '5 tentativas na vida e 1 recente não é recusado', (lista_proximo(pg_temp.lid('Lista P'))->'contato'->>'tentativas'), '5';
insert into r(n,got,want) select 'diz se está fora do horário (true/false)', jsonb_typeof(lista_proximo(pg_temp.lid('Lista P'))->'fora_horario'), 'boolean';
insert into r(n,got,want) select 'lista só com bloqueado: nenhum', pg_temp.prox('Lista R'), 'nenhum';
insert into r(n,got,want) select 'contagem das listas numa consulta', (select total::text||' '||ligados||' '||clientes from listas_contagem() where lista_id = pg_temp.lid('Lista P')), '72 1 0';
reset role; insert into lista_contatos (lista_id, numero, tentativas, ultima_em) select id, '+5511955550003', 1, now() - interval '2 days' from listas where nome = 'Lista P'; set role authenticated; select pg_temp.como('f1');
insert into r(n,got,want) select 'menos tentativas primeiro', pg_temp.prox('Lista P'), '+5511955550003';
reset role; insert into lista_contatos (lista_id, numero, tentativas, ultima_em) select id, '+5511955550004', 1, now() - interval '5 days' from listas where nome = 'Lista P'; set role authenticated; select pg_temp.como('f1');
insert into r(n,got,want) select 'empate: última ligação mais antiga primeiro', pg_temp.prox('Lista P'), '+5511955550004';
reset role; update lista_contatos set cliente_id = (select id from clientes limit 1) where numero = '+5511955550004'; set role authenticated; select pg_temp.como('f1');
insert into r(n,got,want) select 'quem já virou cliente sai', pg_temp.prox('Lista P'), '+5511955550003';
-- a mesma regra da base: o que a lista oferece, ligacao_iniciar aceita (só a hora pode recusar)
insert into r(n,got,want) select 'a base recusa o número que a lista pulou', pg_temp.tenta($$select ligacao_iniciar('11 95555-0001', null, (select id from lista_contatos where numero='+5511955550001' and lista_id = pg_temp.lid('Lista P')))$$), 'Este número já teve 3 tentativas nos últimos 7 dias.';

select pg_temp.como('a1'); insert into r(n,got,want) select 'outro consultor não pega a lista alheia', pg_temp.prox('Lista P'), 'Esta lista não está nas suas listas.';
select pg_temp.como('e1'); insert into r(n,got,want) select 'gestor que não é dono recusa', pg_temp.prox('Lista P'), 'Esta lista não está nas suas listas.';
select pg_temp.como('a2'); insert into r(n,got,want) select 'ADM recusa', pg_temp.prox('Lista P'), 'A Administração e o TP Select não ligam de listas.';
select pg_temp.como('f1'); insert into r(n,got,want) select 'lista inventada recusa', coalesce((select 'x' where false), (select pg_temp.tenta($$select lista_proximo(gen_random_uuid())$$))), 'Esta lista não está nas suas listas.';

reset role;
insert into r(n,got,want) select 'visitante não executa lista_proximo', has_function_privilege('anon', 'public.lista_proximo(uuid)', 'execute')::text, 'false';
insert into r(n,got,want) select 'logado executa lista_proximo', has_function_privilege('authenticated', 'public.lista_proximo(uuid)', 'execute')::text, 'true';
insert into r(n,got,want) select 'logado não executa a contagem da regra direto', has_function_privilege('authenticated', 'public.tentativas_7d(text)', 'execute')::text, 'false';
insert into r(n,got,want) select 'visitante não executa listas_contagem', has_function_privilege('anon', 'public.listas_contagem()', 'execute')::text, 'false';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
