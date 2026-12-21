-- 2.13 Discador · base das ligações. Continua a base do cen19. c1 = Master (papel adm), b1 = gestora dos SDRs, d1 = SDR, f1 e a1 = consultores
truncate r; reset role;
-- a1 volta a trabalhar; a2 é uma ADM sem Master
update equipe set ativo = true where email = 'ra@t.br';
insert into equipe(email,nome,membro,area,papel) values ('ad@t.br','Ana ADM','anaadm','adm','adm'); insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000a2','ad@t.br');
create temp table lg(k text primary key, id uuid, protocolo text); grant all on lg to authenticated;
create function pg_temp.l(x text) returns uuid language sql as $$ select id from lg where k = x $$;
-- a ponte (service_role) fecha a ligação
create function pg_temp.central(x uuid, at timestamptz, fim timestamptz, g text) returns text language plpgsql security definer as $$ begin perform ligacao_central(x, at, fim, g); return 'passou'; exception when others then return sqlerrm; end $$;
-- ligação de lista feita fora do horário do teste (o horário tem teste próprio)
create function pg_temp.de_lista(quem text, cont uuid) returns uuid language sql security definer as $$
  insert into ligacoes (protocolo, quem, contato_id, numero, direcao, canal) select proximo_protocolo(), ('00000000-0000-0000-0000-0000000000'||quem)::uuid, cont, numero, 'saida', 'central' from lista_contatos where id = cont returning id $$;
create function pg_temp.cli(x text) returns uuid language sql security definer as $$ select id from clientes where nome = x $$;
create function pg_temp.contato(lista text, num text) returns uuid language sql security definer as $$ select c.id from lista_contatos c join listas l on l.id = c.lista_id where l.nome = lista and c.numero = num $$;
grant execute on all functions in schema pg_temp to authenticated; set role authenticated;

-- telefone: os 5 formatos do Review Focus 2
insert into r(n,got,want) select 'fone com parênteses e espaço', fone_normal('(11) 9 8765-4321'), '+5511987654321';
insert into r(n,got,want) select 'fone só números', fone_normal('11987654321'), '+5511987654321';
insert into r(n,got,want) select 'fone com +55', fone_normal('+55 11 98765-4321'), '+5511987654321';
insert into r(n,got,want) select 'fixo com 8 dígitos', fone_normal('(11) 3456-7890'), '+551134567890';
insert into r(n,got,want) select 'sem DDD não vale', fone_normal('98765-4321'), null;
insert into r(n,got,want) select 'fone com 0 do DDD', fone_normal('011 98765-4321'), '+5511987654321';
insert into r(n,got,want) select 'fone de fora não vale', coalesce(fone_normal('+1 415 555 0100'), 'null'), 'null';

-- protocolo: um por ligação, em sequência no dia de São Paulo
select pg_temp.como('f1');
insert into lg select 'f1a', (x->>'id')::uuid, x->>'protocolo' from ligacao_iniciar('11987654321', null, null) x;
insert into lg select 'f1b', (x->>'id')::uuid, x->>'protocolo' from ligacao_iniciar('(11) 3456-7890', null, null) x;
insert into r(n,got,want) select 'protocolo 0001', protocolo, 'TP'||to_char(now() at time zone 'America/Sao_Paulo','YYMMDD')||'-0001' from lg where k='f1a';
insert into r(n,got,want) select 'protocolo 0002', protocolo, 'TP'||to_char(now() at time zone 'America/Sao_Paulo','YYMMDD')||'-0002' from lg where k='f1b';
insert into r(n,got,want) select 'número guardado em +55', numero||' '||direcao||' '||canal, '+5511987654321 saida central' from ligacoes where id=pg_temp.l('f1a');
insert into r(n,got,want) select 'número errado recusa', pg_temp.tenta($$select ligacao_iniciar('8765-4321', null, null)$$), 'Confira o número: falta o DDD ou sobram números.';

-- quem lê
insert into r(n,got,want) select 'consultor lê as suas', count(*)::text, '2' from ligacoes;
select pg_temp.como('a1'); insert into r(n,got,want) select 'outro consultor não lê', count(*)::text, '0' from ligacoes;
select pg_temp.como('c1'); insert into r(n,got,want) select 'Master lê todas', count(*)::text, '2' from ligacoes;

-- a ponte fecha a ligação: duração real, gravação e prazo de 1 ano
reset role; select pg_temp.central(pg_temp.l('f1a'), (select inicio + interval '10 second' from ligacoes where id=pg_temp.l('f1a')), (select inicio + interval '100 second' from ligacoes where id=pg_temp.l('f1a')), '2026/12/f1a.ogg');
insert into r(n,got,want) select 'duração real', duracao_s::text||' '||(apagar_em = ((inicio at time zone 'America/Sao_Paulo')::date + interval '1 year')::date)::text, '90 true' from ligacoes where id=pg_temp.l('f1a');
-- a ponte repete o evento sem o atendimento: nada se perde
select pg_temp.central(pg_temp.l('f1a'), null, null, null);
insert into r(n,got,want) select 'central repetida mantém atendimento e duração', (atendeu_em is not null)::text||' '||duracao_s::text||' '||gravacao, 'true 90 2026/12/f1a.ogg' from ligacoes where id=pg_temp.l('f1a');
select pg_temp.central(pg_temp.l('f1b'), now() - interval '1 day', now() - interval '1 day', null);
insert into r(n,got,want) select 'horário antes do início vira o início', (atendeu_em >= inicio and fim >= inicio)::text||' '||duracao_s::text, 'true 0' from ligacoes where id=pg_temp.l('f1b');
update ligacoes set atendeu_em = null where id=pg_temp.l('f1b');
select pg_temp.central(pg_temp.l('f1b'), null, now(), null);
insert into r(n,got,want) select 'sem atender: 0 s e resultado pendente', duracao_s::text||' '||coalesce(resultado,'pendente'), '0 pendente' from ligacoes where id=pg_temp.l('f1b');
insert into r(n,got,want) select 'usuário comum não executa a central', has_function_privilege('authenticated','ligacao_central(uuid,timestamptz,timestamptz,text)','execute')::text, 'false';
set role authenticated; select pg_temp.como('f1');
insert into r(n,got,want) select 'consultor chama a central: recusa', (pg_temp.tenta($$select ligacao_central(pg_temp.l('f1a'), now(), now(), 'x.ogg')$$) like 'permission denied%')::text, 'true';

-- quem ouve
insert into r(n,got,want) select 'dono ouve', posso_ouvir(pg_temp.l('f1a'))::text, 'true';
insert into r(n,got,want) select 'sem gravação não ouve', posso_ouvir(pg_temp.l('f1b'))::text, 'false';
select pg_temp.como('a1'); insert into r(n,got,want) select 'consultor não ouve ligação alheia', posso_ouvir(pg_temp.l('f1a'))::text, 'false';
select pg_temp.como('c1'); insert into r(n,got,want) select 'Master ouve todas', posso_ouvir(pg_temp.l('f1a'))::text, 'true';
-- SDR liga para o cliente dele; a gestora dos SDRs ouve, o consultor não
select pg_temp.como('d1'); select rd_cadastrar('{"nome":"Lead do SDR","fase":"sdr","telefone":"11 97777-0000"}');
insert into lg select 'd1a', (x->>'id')::uuid, x->>'protocolo' from ligacao_iniciar('11 97777-0000', (select id from clientes where nome='Lead do SDR'), null) x;
reset role; select pg_temp.central(pg_temp.l('d1a'), (select inicio + interval '1 second' from ligacoes where id=pg_temp.l('d1a')), (select inicio + interval '41 second' from ligacoes where id=pg_temp.l('d1a')), '2026/12/d1a.ogg'); set role authenticated;
select pg_temp.como('f1'); insert into r(n,got,want) select 'cliente de outro recusa', pg_temp.tenta($$select ligacao_iniciar('11987654321', pg_temp.cli('Lead do SDR'), null)$$), 'Este cliente não está com você.';
select pg_temp.como('b1'); insert into r(n,got,want) select 'gestora dos SDRs ouve cliente de SDR', posso_ouvir(pg_temp.l('d1a'))::text, 'true';
insert into r(n,got,want) select 'gestora lê a ligação do SDR', count(*)::text, '1' from ligacoes;
select pg_temp.como('f1'); insert into r(n,got,want) select 'consultor não ouve cliente de SDR', posso_ouvir(pg_temp.l('d1a'))::text, 'false';
reset role; update ligacoes set apagar_em = (now() at time zone 'America/Sao_Paulo')::date where id = pg_temp.l('f1a'); set role authenticated;
insert into r(n,got,want) select 'gravação vencida não abre', posso_ouvir(pg_temp.l('f1a'))::text, 'false';

-- resultado
select pg_temp.como('a1'); insert into r(n,got,want) select 'resultado de outro recusa', pg_temp.tenta($$select ligacao_resultado(pg_temp.l('f1a'),'conversou',null,null,null)$$), 'Esta ligação não é sua.';
select pg_temp.como('d1');
insert into r(n,got,want) select 'retornar pede data', pg_temp.tenta($$select ligacao_resultado(pg_temp.l('d1a'),'retornar',null,null,null)$$), 'Escolha uma data de retorno no futuro.';
insert into r(n,got,want) select 'resultado desconhecido recusa', pg_temp.tenta($$select ligacao_resultado(pg_temp.l('d1a'),'talvez',null,null,null)$$), 'Escolha o resultado da ligação.';
select ligacao_resultado(pg_temp.l('d1a'),'retornar',now() + interval '2 day','Pediu para ligar quarta',null);
insert into r(n,got,want) select 'retornar grava no cartão', fase||' '||(retorno_em is not null)::text, 'retorno true' from rd_cartoes where cliente_id=(select id from clientes where nome='Lead do SDR');
insert into r(n,got,want) select 'retornar fica na ligação', resultado||' '||(retorno_em is not null)::text||' '||nota, 'retornar true Pediu para ligar quarta' from ligacoes where id=pg_temp.l('d1a');
select pg_temp.como('f1'); select ligacao_resultado(pg_temp.l('f1b'),'nao_ligar',null,null,null);
insert into r(n,got,want) select 'não ligar mais fica guardado', count(*)::text, '1' from nao_ligar where numero='+551134567890';

-- listas
select pg_temp.como('d1');
insert into r(n,got,want) select 'importar: entram, repetidos, bloqueados e inválidos', (x - 'id')::text, '{"entraram": 3, "invalidos": [{"linha": 4, "motivo": "Telefone sem DDD."}, {"linha": 6, "motivo": "Sem telefone."}, {"linha": 7, "motivo": "Telefone fora do padrão."}], "repetidos": 1, "bloqueados": 1}'
  from lista_importar('Lista SDR', '[{"numero":"(11) 9 1111-2222","dados":{"nome":"Empresa A","cnpj":"45.723.174/0001-10"}},{"numero":"11911112222","dados":{"socio":"Ana"}},{"numero":"(11) 3456-7890"},{"numero":"98765-4321"},{"numero":"+55 11 92222-3333","dados":{"nome":"Empresa B"}},{"numero":""},{"numero":"123"},{"numero":"11 93333-4444","dados":{"nome":"Empresa C"}}]') x;
insert into r(n,got,want) select 'repetido une os dados', (dados->>'nome')||' '||(dados->>'socio'), 'Empresa A Ana' from lista_contatos where numero='+5511911112222';
insert into r(n,got,want) select 'bloqueado fica de fora', count(*)::text, '0' from lista_contatos where numero='+551134567890';
select pg_temp.como('a1'); insert into r(n,got,want) select 'consultor não vê lista alheia', count(*)::text, '0' from lista_contatos;
select pg_temp.como('a2'); insert into r(n,got,want) select 'ADM não importa lista', pg_temp.tenta($$select lista_importar('Lista ADM','[{"numero":"11988887777"}]')$$), 'A Administração e o TP Select não ligam de listas.';
select pg_temp.como('c2'); insert into r(n,got,want) select 'Master vê as listas', count(*)::text, '3' from lista_contatos;

-- conversou em contato de lista: SDR cria cartão sdr; ADM não cria
select pg_temp.como('d1'); insert into lg select 'd1b', pg_temp.de_lista('d1', pg_temp.contato('Lista SDR','+5511911112222')), null;
select ligacao_resultado(pg_temp.l('d1b'),'conversou',null,'Quer cotação',null);
insert into r(n,got,want) select 'SDR: conversou vira cartão sdr', r.fase||' '||(r.sdr_id = '00000000-0000-0000-0000-0000000000d1')::text||' '||(c.consultor_id is null)::text||' '||c.nome, 'sdr true true Empresa A'
  from lista_contatos k join clientes c on c.id = k.cliente_id join rd_cartoes r on r.cliente_id = c.id where k.numero='+5511911112222';
insert into r(n,got,want) select 'ligação ligada ao cliente', ((select cliente_id from ligacoes where id=pg_temp.l('d1b')) = (select cliente_id from lista_contatos where numero='+5511911112222'))::text, 'true';
select ligacao_resultado(pg_temp.l('d1b'),'conversou',null,'De novo',null);
insert into r(n,got,want) select 'marcar de novo não duplica', count(*)::text, '1' from clientes where nome='Empresa A';
reset role; insert into lg select 'a2a', pg_temp.de_lista('a2', pg_temp.contato('Lista SDR','+5511922223333')), null; set role authenticated;
select pg_temp.como('a2'); select ligacao_resultado(pg_temp.l('a2a'),'conversou',null,null,null); reset role;
insert into r(n,got,want) select 'ADM: conversou não cria cliente', (select count(*) from clientes where nome='Empresa B')::text||' '||coalesce((select cliente_id::text from lista_contatos where numero='+5511922223333'),'sem'), '0 sem'; set role authenticated;
-- consultor: cai em Negociação no nome dele
reset role; insert into listas (nome, dono) values ('Lista F', '00000000-0000-0000-0000-0000000000f1');
insert into lista_contatos (lista_id, numero, dados) select id, '+5511955556666', '{"nome":"Empresa F"}' from listas where nome='Lista F';
insert into lg select 'f1c', pg_temp.de_lista('f1', pg_temp.contato('Lista F','+5511955556666')), null; set role authenticated;
select pg_temp.como('f1'); select ligacao_resultado(pg_temp.l('f1c'),'conversou',null,null,null);
insert into r(n,got,want) select 'consultor: conversou vira Negociação', r.fase||' '||(c.consultor_id = '00000000-0000-0000-0000-0000000000f1')::text, 'negociacao true'
  from clientes c join rd_cartoes r on r.cliente_id = c.id where c.nome='Empresa F';
-- mesmo telefone de um cliente que já existe: liga a ele, sem duplicar
reset role; insert into lista_contatos (lista_id, numero, dados) select id, '+5511977770000', '{"nome":"Lead Repetido"}' from listas where nome='Lista SDR';
insert into lg select 'd1c', pg_temp.de_lista('d1', pg_temp.contato('Lista SDR','+5511977770000')), null; set role authenticated;
select pg_temp.como('d1'); select ligacao_resultado(pg_temp.l('d1c'),'conversou',null,null,null);
insert into r(n,got,want) select 'telefone já cliente: liga sem duplicar', (select count(*) from clientes where nome='Lead Repetido')::text||' '||((select cliente_id from lista_contatos where numero='+5511977770000') = (select id from clientes where nome='Lead do SDR'))::text, '0 true';

-- limites das listas: não ligar mais, 3 tentativas em 7 dias, dias úteis das 9h às 18h
reset role; insert into nao_ligar (numero, por) values ('+5511933334444', '00000000-0000-0000-0000-0000000000f1');
insert into ligacoes (protocolo, quem, contato_id, numero, direcao, canal, inicio) select 'T'||g, '00000000-0000-0000-0000-0000000000d1', pg_temp.contato('Lista SDR','+5511922223333'), '+5511922223333', 'saida', 'central', now() - make_interval(days => g) from generate_series(1,2) g;
set role authenticated; select pg_temp.como('d1');
insert into r(n,got,want) select 'lista respeita não ligar mais', pg_temp.tenta($$select ligacao_iniciar('11 93333-4444', null, pg_temp.contato('Lista SDR','+5511933334444'))$$), 'Este número pediu para não receber mais ligações.';
insert into r(n,got,want) select 'lista: 3 tentativas em 7 dias', pg_temp.tenta($$select ligacao_iniciar('11 92222-3333', null, pg_temp.contato('Lista SDR','+5511922223333'))$$), 'Este número já teve 3 tentativas nos últimos 7 dias.';
insert into r(n,got,want) select 'contato de outra lista recusa', pg_temp.tenta($$select ligacao_iniciar('11 95555-6666', null, pg_temp.contato('Lista F','+5511955556666'))$$), 'Este contato não está nas suas listas.';
insert into r(n,got,want) select 'manual para número bloqueado é livre', pg_temp.tenta($$select ligacao_iniciar('11 93333-4444', null, null)$$), 'passou';
insert into r(n,got,want) select 'horário de lista', hora_de_lista('2026-12-21 10:00-03')::text||hora_de_lista('2026-12-21 18:30-03')::text||hora_de_lista('2026-12-20 10:00-03')::text||hora_de_lista('2027-01-01 10:00-03')::text||hora_de_lista('2026-12-21 08:59-03')::text, 'truefalsefalsefalsefalse';

-- registrar ligação de WhatsApp ou celular
select pg_temp.como('a2');
insert into lg select 'a2b', (x->>'id')::uuid, x->>'protocolo' from ligacao_registrar('celular', '0800 701 2192', null, 'Amil', 'Boleto de dezembro', 'conversou', 'Protocolo deles 123') x;
insert into r(n,got,want) select 'registro com operadora gera protocolo', direcao||' '||canal||' '||operadora||' '||assunto||' '||resultado||' '||(protocolo ~ '^TP[0-9]{6}-[0-9]{4}$')::text, 'registro celular Amil Boleto de dezembro conversou true' from ligacoes where id=pg_temp.l('a2b');
insert into r(n,got,want) select 'registro não usa a central', pg_temp.tenta($$select ligacao_registrar('central', '11987654321', null, null, null, 'conversou', null)$$), 'Escolha WhatsApp ou celular.';
insert into r(n,got,want) select 'registro pede resultado', pg_temp.tenta($$select ligacao_registrar('whatsapp', '11987654321', null, null, null, null, null)$$), 'Escolha o resultado da ligação.';
insert into r(n,got,want) select 'ADM lê as dos clientes que vê, não a sem cliente do consultor', (select count(*) from ligacoes where id=pg_temp.l('d1a'))::text||(select count(*) from ligacoes where id=pg_temp.l('f1a'))::text, '10';
insert into r(n,got,want) select 'protocolos não repetem', (count(*) = count(distinct protocolo))::text, 'true' from (select protocolo from lg where protocolo is not null) x;

-- painel com o alcance do RD
select pg_temp.como('f1'); insert into r(n,got,want) select 'painel do consultor: só ele', (select string_agg(distinct x->>'nome', ',') from jsonb_array_elements(painel_ligacoes(current_date - 1, current_date + 1)) x), 'Fernanda Santos';
select pg_temp.como('b1'); insert into r(n,got,want) select 'painel da gestora: ela e os SDRs', (select string_agg(distinct x->>'nome', ',') from jsonb_array_elements(painel_ligacoes(current_date - 1, current_date + 1)) x), 'Pessoa SDR';
select pg_temp.como('c1'); insert into r(n,got,want) select 'painel do Master soma a equipe', (select string_agg(distinct x->>'nome', ',' order by x->>'nome') from jsonb_array_elements(painel_ligacoes(current_date - 1, current_date + 1)) x), 'Ana ADM,Fernanda Santos,Pessoa SDR';
insert into r(n,got,want) select 'painel da Fernanda hoje', (select (x->>'ligacoes')||' '||(x->>'atendidas')||' '||(x->>'segundos')||' '||(x->>'viraram') from jsonb_array_elements(painel_ligacoes(current_date - 1, current_date + 1)) x where x->>'nome'='Fernanda Santos' and x->>'dia' = ((now() at time zone 'America/Sao_Paulo')::date)::text), '3 2 90 1';
insert into r(n,got,want) select 'central só fecha ligação da central', pg_temp.central(pg_temp.l('a2b'), now(), now(), null)||' '||(select coalesce(duracao_s::text,'-') from ligacoes where id=pg_temp.l('a2b')), 'Só ligações da central têm atendimento e gravação. -';
insert into r(n,got,want) select 'painel pede período curto', pg_temp.tenta($$select painel_ligacoes('2026-01-01','2026-12-31')$$), 'Escolha um período de até 93 dias.';

-- ramal, número e WhatsApp em Acessos
select rd_equipe_salvar('{"email":"fe@t.br","nome":"Fernanda Santos","papel":"consultor","ramal":"201","did":"(11) 3000-0001","whatsapp":"11 98888-0001"}');
insert into r(n,got,want) select 'Acessos grava ramal, número e WhatsApp', (select ramal||' '||did||' '||whatsapp from perfis where email='fe@t.br'), '201 +551130000001 +5511988880001';
select rd_equipe_salvar('{"email":"fe@t.br","nome":"Fernanda Santos","papel":"consultor"}');
insert into r(n,got,want) select 'salvar sem os campos mantém', (select ramal from perfis where email='fe@t.br'), '201';
insert into r(n,got,want) select 'ramal repetido recusa', pg_temp.tenta($$select rd_equipe_salvar('{"email":"ra@t.br","nome":"Rafael Paiva","papel":"consultor","ramal":"201"}')$$), 'Este ramal já é de outra pessoa.';
insert into r(n,got,want) select 'número repetido recusa', pg_temp.tenta($$select rd_equipe_salvar('{"email":"ra@t.br","nome":"Rafael Paiva","papel":"consultor","did":"11 3000-0001"}')$$), 'Este número já é de outra pessoa.';
insert into r(n,got,want) select 'ramal só números', pg_temp.tenta($$select rd_equipe_salvar('{"email":"ra@t.br","nome":"Rafael Paiva","papel":"consultor","ramal":"2a"}')$$), 'O ramal tem de 3 a 6 números.';
insert into r(n,got,want) select 'Acessos mostra o ramal', (select ramal||' '||did from rd_equipe() where email='fe@t.br'), '201 +551130000001';
select pg_temp.como('f1'); insert into r(n,got,want) select 'consultor não muda ramal', pg_temp.tenta($$select rd_equipe_salvar('{"email":"fe@t.br","nome":"Fernanda Santos","papel":"consultor","ramal":"202"}')$$), 'Só o Master muda os acessos.';

-- "viraram cliente" conta só cliente criado pela ligação
-- (a) liga a cliente que já existia: não conta; (b) segunda ligação para contato que já virou: não conta
reset role; insert into lg select 'd1d', pg_temp.de_lista('d1', pg_temp.contato('Lista SDR','+5511911112222')), null; set role authenticated;
select pg_temp.como('d1'); select ligacao_resultado(pg_temp.l('d1d'),'conversou',null,'Segunda conversa',null);
insert into r(n,got,want) select 'painel do SDR: 1 cliente criado, não 3', (select x->>'viraram' from jsonb_array_elements(painel_ligacoes(current_date - 1, current_date + 1)) x where x->>'dia' = ((now() at time zone 'America/Sao_Paulo')::date)::text), '1';
-- cliente de outra pessoa: não liga ao contato nem à ligação, só avisa quem distribui
reset role; insert into lista_contatos (lista_id, numero, dados) select id, '+5511911112222', '{"nome":"Empresa A de novo"}' from listas where nome='Lista F';
insert into lg select 'f1d', pg_temp.de_lista('f1', pg_temp.contato('Lista F','+5511911112222')), null; set role authenticated;
select pg_temp.como('f1'); select ligacao_resultado(pg_temp.l('f1d'),'conversou',null,null,null); reset role;
insert into r(n,got,want) select 'cliente de outra pessoa não é ligado', coalesce((select cliente_id::text from lista_contatos where id = pg_temp.contato('Lista F','+5511911112222')),'sem')||' '||coalesce((select cliente_id::text from ligacoes where id=pg_temp.l('f1d')),'sem')||' '||(select count(*) from clientes where nome like 'Empresa A%')::text||' '||(select count(*) from tentativas_dup where quem='00000000-0000-0000-0000-0000000000f1' and cliente_id=pg_temp.cli('Empresa A'))::text, 'sem sem 1 1';
-- ADM com lista que o gestor passou para ela: não liga de lista
insert into listas (nome, dono) values ('Lista passada', '00000000-0000-0000-0000-0000000000a2');
insert into lista_contatos (lista_id, numero) select id, '+5511944445555' from listas where nome='Lista passada'; set role authenticated;
select pg_temp.como('a2'); insert into r(n,got,want) select 'ADM não liga de lista', pg_temp.tenta($$select ligacao_iniciar('11 94444-5555', null, pg_temp.contato('Lista passada','+5511944445555'))$$), 'A Administração e o TP Select não ligam de listas.';

-- visitante não executa nada
reset role;
insert into r(n,got,want) select 'visitante: nenhuma função do discador', count(*)::text, '0' from pg_proc where pronamespace = 'public'::regnamespace and proname in ('fone_normal','proximo_protocolo','hora_de_lista','vejo_ligacao','posso_ouvir','ligacao_iniciar','ligacao_central','ligacao_resultado','ligacao_registrar','ligacao_efeitos','lista_importar','painel_ligacoes') and has_function_privilege('anon', oid, 'execute');
insert into r(n,got,want) select 'visitante: nenhuma tabela do discador', count(*)::text, '0' from unnest(array['ligacoes','protocolos_dia','nao_ligar','listas','lista_contatos']) t where has_table_privilege('anon', 'public.'||t, 'select');
insert into r(n,got,want) select 'ninguém escreve direto nas ligações', has_table_privilege('authenticated', 'public.ligacoes', 'insert')::text||has_table_privilege('authenticated', 'public.protocolos_dia', 'select')::text, 'falsefalse';
insert into r(n,got,want) select 'funções internas fechadas', count(*)::text, '0' from pg_proc where pronamespace = 'public'::regnamespace and proname in ('proximo_protocolo','ligacao_efeitos') and has_function_privilege('authenticated', oid, 'execute');
select case when got is not distinct from want then 'ok   ' else 'FALHA' end||' '||n||case when got is not distinct from want then '' else ' got='||coalesce(got,'null')||' want='||coalesce(want,'null') end from r order by i;
