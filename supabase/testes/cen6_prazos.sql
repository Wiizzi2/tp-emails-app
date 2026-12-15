\set ON_ERROR_STOP 0
\pset footer off
\pset tuples_only on
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-00000000000f','fernanda@seu-dominio.com.br'),
 ('00000000-0000-0000-0000-00000000000a','rafael@seu-dominio.com.br'),
 ('00000000-0000-0000-0000-000000000009','gustavo@seu-dominio.com.br') on conflict do nothing;
create temp table c(n text, got text, want text);
-- datas: seg 14/12/2026 ... sex 18/12, sab 19/12
insert into c select 'Normal seg 10h', to_char(prazo_util('2026-12-14 10:00-03','normal') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Tue 15 18:00';
insert into c select 'Normal alerta', to_char(alerta_util(prazo_util('2026-12-14 10:00-03','normal'),'normal') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Tue 15 09:00';
insert into c select 'Normal sex 17:50', to_char(prazo_util('2026-12-18 17:50-03','normal') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Mon 21 18:00';
insert into c select 'Normal sab 11h', to_char(prazo_util('2026-12-19 11:00-03','normal') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Tue 22 18:00';
insert into c select 'Hoje seg 15h', to_char(prazo_util('2026-12-14 15:00-03','hoje') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Mon 14 17:00';
insert into c select 'Hoje alerta', to_char(alerta_util(prazo_util('2026-12-14 15:00-03','hoje'),'hoje') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Mon 14 16:00';
insert into c select 'Hoje seg 16:30', to_char(prazo_util('2026-12-14 16:30-03','hoje') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Tue 15 17:00';
insert into c select 'Urgente seg 17h', to_char(prazo_util('2026-12-14 17:00-03','urgente') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Tue 15 10:00';
insert into c select 'Urgente alerta', to_char(alerta_util(prazo_util('2026-12-14 17:00-03','urgente'),'urgente') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Tue 15 09:30';
insert into c select 'Urgente sex 17:30', to_char(prazo_util('2026-12-18 17:30-03','urgente') at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Mon 21 10:30';
insert into c select 'Normal + pausa 1h', to_char(prazo_util('2026-12-14 10:00-03','normal',3600) at time zone 'America/Sao_Paulo','Dy DD HH24:MI'), 'Wed 16 10:00';
insert into c select 'biz_secs seg17-ter10', biz_secs('2026-12-14 17:00-03','2026-12-15 10:00-03')::text, '7200';
insert into c select 'biz_secs fim de semana', biz_secs('2026-12-18 17:00-03','2026-12-21 10:00-03')::text, '7200';
grant all on c to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000f',false);
insert into tarefas (tipo,titulo,area_resp,criado_por) values ('demanda','D1 sem urgencia','adm',auth.uid());
insert into tarefas (tipo,titulo,area_resp,criado_por,urgencia,prazo) values ('demanda','D2 hoje forjada','adm',auth.uid(),'hoje','2000-01-01');
insert into c select 'consultor sem urgencia → normal', urgencia||' '||(prazo is not null), 'normal true' from tarefas where titulo='D1 sem urgencia';
insert into c select 'prazo forjado ignorado', (prazo > '2020-01-01')::text, 'true' from tarefas where titulo='D2 hoje forjada';
with u as (update tarefas set urgencia='urgente' where titulo='D1 sem urgencia' returning 1) insert into c select 'consultor muda urgencia', count(*)::text, '0' from u;
with u as (update tarefas set pausada_em=now() where titulo='D1 sem urgencia' returning 1) insert into c select 'consultor pausa', count(*)::text, '0' from u;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000009',false);
update tarefas set urgencia='urgente' where titulo='D1 sem urgencia';
insert into c select 'ADM muda urgencia', urgencia||' '||(prazo<now()+interval '4 days'), 'urgente true' from tarefas where titulo='D1 sem urgencia';
insert into c select 'nota automatica', texto, 'Mudou a urgência para Urgente.' from demanda_notas order by id desc limit 1;
update tarefas set pausada_em=now() where titulo='D1 sem urgencia';
insert into c select 'ADM pausa', (pausada_em is not null)::text, 'true' from tarefas where titulo='D1 sem urgencia';
insert into c select 'nota pausa', texto, 'Pausou o prazo: aguardando terceiros.' from demanda_notas order by id desc limit 1;
reset role;
alter table tarefas disable trigger antes_prazo_tarefa;
update tarefas set pausada_em=now()-interval '3 days' where titulo='D1 sem urgencia';
alter table tarefas enable trigger antes_prazo_tarefa;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000f',false);
insert into demanda_notas (tarefa_id,texto) select id,'Mandei a certidão.' from tarefas where titulo='D1 sem urgencia';
insert into c select 'resposta do consultor retoma', (pausada_em is null)::text||' '||(pausa_seg>0), 'true true' from tarefas where titulo='D1 sem urgencia';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000009',false);
update tarefas set pausada_em=now() where titulo='D2 hoje forjada';
update tarefas set status='feita', concluida_em=now(), concluida_por=auth.uid() where titulo='D2 hoje forjada';
insert into c select 'concluida pausada destrava', (pausada_em is null)::text, 'true' from tarefas where titulo='D2 hoje forjada';
reset role;
insert into tarefas (tipo,titulo,area_resp) values ('tp_select','TP sel','adm');
insert into c select 'TP Select tem prazo', urgencia||' '||(prazo is not null), 'normal true' from tarefas where titulo='TP sel';
select case when got is not distinct from want then 'ok   ' else 'FALHA' end, n, coalesce(got,'∅'), '(quer '||want||')' from c;
