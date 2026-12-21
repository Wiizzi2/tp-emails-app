-- 2.13 Discador · central (21): autorizar a saída e registrar a entrada. Continua a base do cen20. Roda como a ponte (service_role)
truncate r; reset role;
update perfis set ramal = '201', did = '+551130000001' where id = '00000000-0000-0000-0000-0000000000f1';
update perfis set ramal = '202', did = null, ativo = true where id = '00000000-0000-0000-0000-0000000000a1';
create temp table lg21(k text primary key, id uuid, protocolo text);
with x as (insert into ligacoes (protocolo, quem, numero, direcao, canal) values (proximo_protocolo(), '00000000-0000-0000-0000-0000000000f1', '+5511987654321', 'saida', 'central') returning id, protocolo) insert into lg21 select 'ok', id, protocolo from x;
with x as (insert into ligacoes (protocolo, quem, numero, direcao, canal, inicio) values (proximo_protocolo(), '00000000-0000-0000-0000-0000000000f1', '+5511987654321', 'saida', 'central', now() - interval '3 minutes') returning id, protocolo) insert into lg21 select 'velha', id, protocolo from x;
create function pg_temp.k(x text) returns uuid language sql as $$ select id from lg21 where k = x $$;

insert into r(n,got,want) select 'autoriza a ligação certa', ligacao_autorizar(pg_temp.k('ok'), '201', '11 98765-4321')::text, 'true';
insert into r(n,got,want) select 'id de outra pessoa (ramal 202) recusa', ligacao_autorizar(pg_temp.k('ok'), '202', '+5511987654321')::text, 'false';
insert into r(n,got,want) select 'id inventado recusa', ligacao_autorizar(gen_random_uuid(), '201', '+5511987654321')::text, 'false';
insert into r(n,got,want) select 'id velho recusa', ligacao_autorizar(pg_temp.k('velha'), '201', '+5511987654321')::text, 'false';
insert into r(n,got,want) select 'outro número recusa', ligacao_autorizar(pg_temp.k('ok'), '201', '+5511900001111')::text, 'false';
select ligacao_central(pg_temp.k('ok'), null, now(), null);
insert into r(n,got,want) select 'ligação já fechada recusa', ligacao_autorizar(pg_temp.k('ok'), '201', '+5511987654321')::text, 'false';

-- entrada no DID da f1
insert into lg21 select 'e1', (x->>'id')::uuid, x->>'protocolo' from ligacao_entrada('11987654321', '1130000001', '202') x;
insert into r(n,got,want) select 'entrada nasce no dono do DID, com protocolo', l.quem::text||' '||l.direcao||' '||l.canal||' '||l.numero||' '||(l.protocolo = g.protocolo and l.protocolo like 'TP%-____')::text, '00000000-0000-0000-0000-0000000000f1 entrada central +5511987654321 true' from ligacoes l join lg21 g on g.id = l.id where g.k='e1';
insert into r(n,got,want) select 'atendeu aceita', ligacao_entrada_atendeu(pg_temp.k('e1'), '202', now())::text, 'true';
insert into r(n,got,want) select 'quem atende vira o dono', quem::text||' '||(atendeu_em is not null)::text, '00000000-0000-0000-0000-0000000000a1 true' from ligacoes where id = pg_temp.k('e1');
select ligacao_central(pg_temp.k('e1'), null, now() + interval '30 seconds', '/gravacoes/x/e1.ogg');
insert into r(n,got,want) select 'entrada fecha com duração e gravação de 1 ano', (duracao_s between 29 and 31)::text||' '||(apagar_em = ((inicio at time zone 'America/Sao_Paulo')::date + interval '1 year')::date)::text, 'true true' from ligacoes where id = pg_temp.k('e1');
insert into r(n,got,want) select 'entrada fechada não muda de dono', ligacao_entrada_atendeu(pg_temp.k('e1'), '201', now())::text, 'false';
-- perdida: DID sem dono fica com o ramal que tocou primeiro; ninguém ativo: nada
insert into lg21 select 'e2', (x->>'id')::uuid, x->>'protocolo' from ligacao_entrada('11987654321', '1199999999', '202') x;
insert into r(n,got,want) select 'perdida aparece no ramal que tocou', quem::text||' '||(atendeu_em is null)::text, '00000000-0000-0000-0000-0000000000a1 true' from ligacoes where id = pg_temp.k('e2');
insert into r(n,got,want) select 'sem dono e sem ramal: nada', coalesce(ligacao_entrada('11987654321', '1199999999', '999')::text, 'null'), 'null';
insert into r(n,got,want) select 'saída não vira entrada atendida', ligacao_entrada_atendeu(pg_temp.k('velha'), '202', now())::text, 'false';

-- só a ponte executa
insert into r(n,got,want) select 'funções da central só para service_role', count(*)::text, '0' from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ligacao_autorizar','ligacao_entrada','ligacao_entrada_atendeu') and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'));
insert into r(n,got,want) select 'service_role executa', count(*)::text, '3' from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ligacao_autorizar','ligacao_entrada','ligacao_entrada_atendeu') and has_function_privilege('service_role', oid, 'execute');
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
