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
grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;
-- SDR cadastra
select pg_temp.como('d1'); select rd_cadastrar('{"nome":"Padaria","cnpj":"11.111.111/0001-11","vidas":"8","opc":{"rede":"ABC"}}');
insert into r(n,got,want) select 'SDR: entra em Novos', etapa||' '||(dados->'opc'->>'rede')||' '||(retorno_em>now()), 'novo ABC true' from rd_cartoes;
insert into r(n,got,want) select 'SDR não distribui', pg_temp.tenta($$select rd_distribuir(pg_temp.c('Padaria'),'00000000-0000-0000-0000-0000000000f1')$$), 'Só o gestor distribui clientes.';
insert into r(n,got,want) select 'SDR não avança sem consultor', pg_temp.tenta($$select rd_mover(pg_temp.c('Padaria'),'contato')$$), 'Escolha o consultor antes de avançar.';
select rd_mover(pg_temp.c('Padaria'),'distribuir',null,'Ligação: quer um Estudo','ligacao');
-- consultora não vê, e não descobre nada pelo CNPJ
select pg_temp.como('f1');
insert into r(n,got,want) select 'consultora não vê o que não é dela', count(*)::text, '0' from rd_cartoes;
insert into r(n,got,want) select 'CNPJ repetido: só aviso', pg_temp.tenta($$select rd_cadastrar('{"nome":"X","cnpj":"11111111000111"}')$$), 'Este cliente já está na TP com outra pessoa. Fale com o gestor.';
insert into r(n,got,want) select 'e-mail não fura a distribuição', pg_temp.tenta($$select registrar_envio('{"nome":"X","cnpj":"11111111000111"}','cotacao','a')$$), 'Este cliente ainda vai ser distribuído pelo gestor.';
-- ADM comum vê, mas não distribui nem exclui
select pg_temp.como('b1');
insert into r(n,got,want) select 'ADM vê tudo', count(*)::text, '1' from rd_cartoes;
insert into r(n,got,want) select 'ADM não exclui', pg_temp.tenta($$select rd_excluir((select cliente_id from rd_cartoes))$$), 'Só o Master exclui clientes.';
insert into r(n,got,want) select 'ADM não vê acessos', pg_temp.tenta($$select * from rd_equipe()$$), 'Só o Master vê os acessos.';
-- gestor distribui
select pg_temp.como('e1'); select rd_distribuir(pg_temp.c('Padaria'),'00000000-0000-0000-0000-0000000000f1');
select pg_temp.como('f1');
insert into r(n,got,want) select 'consultora recebe', etapa||' '||(recebido_em is not null)||' '||(dist_para=auth.uid()), 'contato true true' from rd_cartoes;
select pg_temp.como('d1'); insert into r(n,got,want) select 'SDR deixa de ver', count(*)::text, '0' from rd_cartoes;
-- e-mail move o cartão
select pg_temp.como('f1');
select registrar_envio(jsonb_build_object('id',pg_temp.c('Padaria'),'nome','Padaria'),'primeiro','Olá');
insert into r(n,got,want) select 'Primeiro contato → Estudo', etapa, 'estudo' from rd_cartoes;
select registrar_envio(jsonb_build_object('id',pg_temp.c('Padaria')),'cotacao','Estudo');
insert into r(n,got,want) select 'Estudo → Negociação', etapa||' '||ordem_max, 'negociacao 5' from rd_cartoes;
select registrar_envio(jsonb_build_object('id',pg_temp.c('Padaria')),'primeiro','de novo');
insert into r(n,got,want) select 'e-mail antigo não volta etapa', etapa, 'negociacao' from rd_cartoes;
-- colega
select pg_temp.como('a1');
insert into r(n,got,want) select 'colega não manda e-mail para o cliente dela', pg_temp.tenta($$select registrar_envio('{"nome":"X","cnpj":"11111111000111"}','cotacao','a')$$), 'Este cliente já está com outra pessoa da equipe. Fale com o gestor.';
insert into r(n,got,want) select 'colega não mexe no cartão', pg_temp.tenta(format('select rd_mover(%L,%L)', '00000000-0000-0000-0000-000000000000','estudo')), 'Este cliente não está com você.';
insert into r(n,got,want) select 'não troca o dono direto', pg_temp.tenta($$update clientes set consultor_id=auth.uid()$$), 'permission denied for table clientes';
insert into r(n,got,want) select 'não escreve direto no cartão', pg_temp.tenta($$update rd_cartoes set etapa='ganho'$$), 'permission denied for table rd_cartoes';
-- primeiro e-mail de venda cria o cartão; dia a dia não
select registrar_envio('{"nome":"Nova Ltda","cnpj":"22222222000122"}','primeiro','Oi');
insert into r(n,got,want) select 'e-mail de venda entra no RD', etapa, 'estudo' from rd_cartoes where cliente_id=pg_temp.c('Nova Ltda');
select pg_temp.como('b1'); select registrar_envio('{"nome":"Antigo SA","cnpj":"33333333000133"}','boleto','Boleto');
insert into r(n,got,want) select 'dia a dia não entra', count(*)::text, '0' from rd_cartoes where cliente_id=pg_temp.c('Antigo SA');
insert into r(n,got,want) select 'dia a dia não entra pelo cadastro', pg_temp.tenta($$select rd_cadastrar('{"nome":"Antigo","cnpj":"33333333000133"}')$$), 'Já é cliente TP e está no dia a dia. Ele não entra no RD.';
-- gestor que atende fica com o cliente
select pg_temp.como('e1'); select registrar_envio('{"nome":"Do Eric","cnpj":"44444444000144"}','cotacao','Estudo');
insert into r(n,got,want) select 'gestor que manda o e-mail atende', (consultor_id=auth.uid())::text, 'true' from clientes where nome='Do Eric';
-- consultor cadastra, retorno, declina, reabre, ganha
select pg_temp.como('a1'); select rd_cadastrar('{"nome":"Oficina","cnpj":"55555555000155"}');
insert into r(n,got,want) select 'consultor fica com quem cadastra', etapa, 'contato' from rd_cartoes where cliente_id=pg_temp.c('Oficina');
insert into r(n,got,want) select 'retorno no passado', pg_temp.tenta($$select rd_mover(pg_temp.c('Oficina'),null,now()-interval '1 day')$$), 'Escolha uma data de retorno no futuro.';
insert into r(n,got,want) select 'CNPJ incompleto', pg_temp.tenta($$select rd_cadastrar('{"nome":"Z","cnpj":"123"}')$$), 'Confira o CNPJ ou CPF: faltam ou sobram números.';
insert into r(n,got,want) select 'sem nome', pg_temp.tenta($$select rd_cadastrar('{"nome":"  "}')$$), 'Preencha o nome da empresa ou da pessoa.';
insert into r(n,got,want) select 'editar p/ CNPJ de outro', pg_temp.tenta($$select rd_salvar(pg_temp.c('Oficina'),'{"cnpj":"11111111000111"}')$$), 'Este CNPJ já é de outro cliente. Fale com o gestor.';
select rd_salvar(pg_temp.c('Oficina'),'{"contato":"Zé","vidas":"12","malicioso":"x"}');
insert into r(n,got,want) select 'salva só o que é do cartão', dados::text, '{"vidas": "12"}' from rd_cartoes where cliente_id=pg_temp.c('Oficina');
select rd_declinar(pg_temp.c('Oficina'),'Preço');
insert into r(n,got,want) select 'declinado não anda', pg_temp.tenta($$select rd_mover(pg_temp.c('Oficina'),'estudo')$$), 'Este cliente já saiu do RD. Reabra para mexer.';
select rd_reabrir(pg_temp.c('Oficina')); select rd_mover(pg_temp.c('Oficina'),'fechamento'); select rd_ganhar(pg_temp.c('Oficina'));
insert into r(n,got,want) select 'assinado vira ganho', etapa||' '||ordem_max||' '||(fechado_em is not null), 'ganho 7 true' from rd_cartoes where cliente_id=pg_temp.c('Oficina');
select pg_temp.como('b1'); insert into r(n,got,want) select 'ADM recebe a demanda', string_agg(titulo,','), 'Contrato assinado: Oficina' from tarefas where tipo='demanda';
-- efetivação pela ADM fecha o cartão sem demanda repetida
select registrar_envio(jsonb_build_object('id',pg_temp.c('Padaria')),'efetivacao','Efetivado');
insert into r(n,got,want) select 'Contrato efetivado → ganho', etapa, 'ganho' from rd_cartoes where cliente_id=pg_temp.c('Padaria');
insert into r(n,got,want) select 'TP Select continua entrando na fila', count(*)::text, '1' from tarefas where tipo='tp_select';
-- troca de consultor
select pg_temp.como('e1'); select rd_distribuir(pg_temp.c('Nova Ltda'),'00000000-0000-0000-0000-0000000000f1');
insert into r(n,got,want) select 'trocar mantém a etapa', etapa, 'estudo' from rd_cartoes where cliente_id=pg_temp.c('Nova Ltda');
select pg_temp.como('a1'); insert into r(n,got,want) select 'anterior deixa de ver', count(*)::text, '0' from clientes where nome='Nova Ltda';
-- Master
select pg_temp.como('c1'); select rd_excluir(pg_temp.c('Nova Ltda'));
insert into r(n,got,want) select 'Master exclui', count(*)::text, '0' from clientes where nome='Nova Ltda';
insert into r(n,got,want) select 'Master não exclui cliente ativo', pg_temp.tenta($$select rd_excluir(pg_temp.c('Padaria'))$$), 'Este cliente já está no dia a dia e não pode ser excluído por aqui.';
insert into r(n,got,want) select 'Master não se tranca fora', pg_temp.tenta($$select rd_equipe_salvar('{"email":"ma@t.br","nome":"M","papel":"adm","ativo":true,"master":false}')$$), 'Você não pode tirar o seu próprio acesso Master.';
select rd_equipe_salvar('{"email":"ra@t.br","nome":"Rafael Paiva","papel":"consultor","ativo":false}');
select pg_temp.como('a1'); insert into r(n,got,want) select 'desativado não vê nada', (select count(*) from rd_cartoes)||' '||pg_temp.tenta($$select rd_cadastrar('{"nome":"x"}')$$), '0 Sem acesso.';
reset role; insert into r(n,got,want) select 'visitante não chama o RD', has_function_privilege('anon','rd_cadastrar(jsonb)','execute')::text,'false';
insert into r(n,got,want) select 'sexta 17h → segunda', to_char(rd_prazo('novo','2026-12-18 17:00-03') at time zone 'America/Sao_Paulo','DD HH24:MI'), '21 18:00';
insert into r(n,got,want) select 'negociação quinta → segunda', to_char(rd_prazo('negociacao','2026-12-17 10:00-03') at time zone 'America/Sao_Paulo','DD HH24:MI'), '21 18:00';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end, n, coalesce(got,'∅'), '(quer '||want||')' from r order by i;
