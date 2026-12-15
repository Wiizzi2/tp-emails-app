-- TP E-mails 1.6.0 · prazos, urgência, tolerância e pausa das demandas
-- Requer o 05_seguimento_chat_geral.sql já aplicado. Pode rodar mais de uma vez.
-- Horário útil: seg–sex, 09:00–18:00, America/Sao_Paulo (sem feriados nesta versão).

-- ---------- 1) colunas ----------
alter table public.tarefas add column if not exists urgencia   text not null default 'normal';
alter table public.tarefas add column if not exists prazo      timestamptz;
alter table public.tarefas add column if not exists alerta_em  timestamptz;
alter table public.tarefas add column if not exists pausada_em timestamptz;
alter table public.tarefas add column if not exists pausa_seg  integer not null default 0;
do $$ begin
  alter table public.tarefas add constraint tarefas_urgencia_ck check (urgencia in ('normal','hoje','urgente'));
exception when duplicate_object then null; end $$;
create index if not exists tarefas_prazo_ix on public.tarefas (status, prazo);

-- ---------- 2) relógio de horário útil ----------
-- leva um instante para dentro do expediente (fora dele: próximo 09:00 útil)
create or replace function public.biz_norm(t timestamptz) returns timestamptz
language plpgsql immutable set search_path = public as $$
declare l timestamp := t at time zone 'America/Sao_Paulo';
begin
  loop
    if extract(isodow from l) between 1 and 5 and l::time >= '09:00' and l::time < '18:00' then
      return l at time zone 'America/Sao_Paulo';
    end if;
    if extract(isodow from l) between 1 and 5 and l::time < '09:00' then
      l := l::date + time '09:00';
    else
      l := (l::date + 1) + time '09:00';
    end if;
  end loop;
end $$;

-- soma segundos úteis a partir de um instante
create or replace function public.biz_add(t timestamptz, secs integer) returns timestamptz
language plpgsql immutable set search_path = public as $$
declare l timestamp; resto integer := greatest(coalesce(secs,0),0); fim timestamp; cabe integer;
begin
  -- 18:00 em ponto conta como fim do dia: só anda se ainda houver segundos
  l := t at time zone 'America/Sao_Paulo';
  if resto = 0 and extract(isodow from l) between 1 and 5 and l::time >= '09:00' and l::time <= '18:00' then
    return t;
  end if;
  l := public.biz_norm(t) at time zone 'America/Sao_Paulo';
  loop
    fim := l::date + time '18:00';
    cabe := extract(epoch from (fim - l))::integer;
    if resto <= cabe then return (l + make_interval(secs => resto)) at time zone 'America/Sao_Paulo'; end if;
    resto := resto - cabe;
    l := public.biz_norm(fim at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  end loop;
end $$;

-- segundos úteis entre dois instantes
create or replace function public.biz_secs(a timestamptz, b timestamptz) returns integer
language plpgsql immutable set search_path = public as $$
declare l timestamp; fim timestamp; ate timestamp; total integer := 0;
begin
  if b <= a then return 0; end if;
  ate := b at time zone 'America/Sao_Paulo';
  l := public.biz_norm(a) at time zone 'America/Sao_Paulo';
  while l < ate loop
    fim := least(l::date + time '18:00', ate);
    if fim > l then total := total + extract(epoch from (fim - l))::integer; end if;
    exit when ate <= l::date + time '18:00';
    l := public.biz_norm((l::date + time '18:00') at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  end loop;
  return total;
end $$;

-- prazo pela urgência (+ tempo pausado)
create or replace function public.prazo_util(inicio timestamptz, urg text, pausa integer default 0) returns timestamptz
language plpgsql immutable set search_path = public as $$
declare s timestamp := public.biz_norm(inicio) at time zone 'America/Sao_Paulo'; d date; base timestamptz;
begin
  if urg = 'urgente' then
    base := public.biz_add(s at time zone 'America/Sao_Paulo', 7200);
  elsif urg = 'hoje' then
    if s::time > '16:00' then
      d := (public.biz_norm((s::date + time '18:00') at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')::date;
    else d := s::date; end if;
    base := (d + time '17:00') at time zone 'America/Sao_Paulo';
  else
    d := (public.biz_norm((s::date + time '18:00') at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')::date;
    base := (d + time '18:00') at time zone 'America/Sao_Paulo';
  end if;
  return public.biz_add(base, coalesce(pausa,0));
end $$;

-- quando entra em tolerância (âmbar)
create or replace function public.alerta_util(p timestamptz, urg text) returns timestamptz
language sql immutable set search_path = public as $$
  select case urg
    when 'urgente' then p - interval '30 minutes'
    when 'hoje'    then p - interval '1 hour'
    else ((p at time zone 'America/Sao_Paulo')::date + time '09:00') at time zone 'America/Sao_Paulo' end
$$;

-- ---------- 3) o prazo é sempre calculado aqui (o app não escolhe a data) ----------
create or replace function public.antes_prazo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.urgencia := coalesce(new.urgencia, 'normal');
    new.pausada_em := null; new.pausa_seg := 0;
  else
    if new.pausada_em is distinct from old.pausada_em then
      if old.pausada_em is not null and new.pausada_em is null then
        new.pausa_seg := old.pausa_seg + public.biz_secs(old.pausada_em, now());
      elsif old.pausada_em is null and new.pausada_em is not null then
        new.pausada_em := now(); new.pausa_seg := old.pausa_seg;
      else
        new.pausada_em := old.pausada_em; new.pausa_seg := old.pausa_seg;
      end if;
    else
      new.pausa_seg := old.pausa_seg;
    end if;
    -- concluída ou cancelada: o relógio para
    if new.status in ('feita','cancelada') and new.pausada_em is not null then
      new.pausa_seg := new.pausa_seg + public.biz_secs(new.pausada_em, now()); new.pausada_em := null;
    end if;
  end if;
  new.prazo := public.prazo_util(coalesce(new.criada_em, now()), new.urgencia, new.pausa_seg);
  new.alerta_em := public.alerta_util(new.prazo, new.urgencia);
  return new;
end $$;
drop trigger if exists antes_prazo_tarefa on public.tarefas;
create trigger antes_prazo_tarefa before insert or update on public.tarefas for each row execute function public.antes_prazo();

-- nota automática no seguimento quando a ADM muda a urgência ou pausa
create or replace function public.apos_prazo() returns trigger
language plpgsql security definer set search_path = public as $$
declare txt text; nomes jsonb := '{"normal":"Normal","hoje":"Hoje","urgente":"Urgente"}';
begin
  if new.tipo <> 'demanda' or auth.uid() is null then return new; end if;
  if new.urgencia is distinct from old.urgencia then
    txt := 'Mudou a urgência para ' || (nomes->>new.urgencia) || '.';
  elsif old.pausada_em is null and new.pausada_em is not null then
    txt := 'Pausou o prazo: aguardando terceiros.';
  elsif old.pausada_em is not null and new.pausada_em is null and new.status in ('pendente','andamento') and auth.uid() <> new.criado_por then
    txt := 'Retomou o prazo.';
  end if;
  if txt is not null then
    insert into demanda_notas (tarefa_id, autor, texto) values (new.id, auth.uid(), txt);
  end if;
  return new;
end $$;
drop trigger if exists apos_prazo_tarefa on public.tarefas;
create trigger apos_prazo_tarefa after update on public.tarefas for each row execute function public.apos_prazo();

-- resposta do consultor numa demanda pausada retoma o prazo
create or replace function public.nota_retoma() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update tarefas set pausada_em = null
   where id = new.tarefa_id and pausada_em is not null and criado_por = new.autor;
  return new;
end $$;
drop trigger if exists ao_criar_nota_retoma on public.demanda_notas;
create trigger ao_criar_nota_retoma after insert on public.demanda_notas for each row execute function public.nota_retoma();

-- ---------- 4) quem muda o quê ----------
-- o consultor só escolhe a urgência ao abrir (insert); depois, só a ADM (policy tarefas_concluir, do 04)
grant update (urgencia, pausada_em) on public.tarefas to authenticated;

-- ---------- 5) demandas e TP Select em aberto ganham prazo ----------
update public.tarefas
   set prazo = public.prazo_util(criada_em, urgencia, pausa_seg),
       alerta_em = public.alerta_util(public.prazo_util(criada_em, urgencia, pausa_seg), urgencia)
 where prazo is null;
