-- 2.6: idades, dependentes e informações adicionais passam do SDR para o consultor
\set QUIET on
create temp table r(id serial, n text, got text, want text); grant all on r to public; grant usage on sequence r_id_seq to public;
insert into r(n,got,want) select 'guarda os três campos', public.rd_limpa('{"idades":" 34, 31, 5 ","dependentes":"Esposa e 1 filho","adicional":"Gestante\nQuer Einstein"}')::text, '{"idades": "34, 31, 5", "adicional": "Gestante\nQuer Einstein", "dependentes": "Esposa e 1 filho"}';
insert into r(n,got,want) select 'campo livre aceita até 1500', length(public.rd_limpa(jsonb_build_object('adicional',repeat('a',3000)))->>'adicional')::text, '1500';
insert into r(n,got,want) select 'os campos de antes continuam', public.rd_limpa('{"vidas":"4","valor":"10,00","opc":{"teto":"x"},"intruso":"y"}')::text, '{"opc": {"teto": "x"}, "valor": "10,00", "vidas": "4"}';
insert into r(n,got,want) select 'quem não manda os campos não apaga', (('{"idades":"34"}'::jsonb)||public.rd_limpa('{"vidas":"4"}'))->>'idades', '34';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null') end from r order by id;
