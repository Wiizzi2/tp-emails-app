-- =====================================================================
-- TP E-mails 1.5.0 · recados dos gestores, chat entre todos e seguimento
-- de demandas. Rode UMA VEZ no SQL Editor (pode rodar de novo sem estragar).
-- =====================================================================

-- ---------- 1) recado em pop-up: ADM, TP Select e gestores do Comercial ----------
create or replace function public.pode_recado() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('adm','select','gestor'), false)
$$;
drop policy if exists recados_escrever on public.recados;
create policy recados_escrever on public.recados for insert to authenticated
  with check (public.pode_recado() and de = auth.uid());

-- ---------- 2) chat entre todos (qualquer colega ativo) ----------
create or replace function public.abrir_conversa(p_com uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare eu uuid := auth.uid(); x uuid; y uuid; cid uuid;
begin
  if not public.ativo() then raise exception 'Sem acesso'; end if;
  if p_com is null or p_com = eu then raise exception 'Escolha um colega'; end if;
  if not exists (select 1 from perfis o where o.id = p_com and o.ativo) then raise exception 'Colega sem acesso ao programa'; end if;
  x := least(eu, p_com); y := greatest(eu, p_com);
  insert into conversas (a, b) values (x, y) on conflict (a, b) do nothing;
  select id into cid from conversas where a = x and b = y;
  return cid;
end $$;

-- ---------- 3) seguimento das demandas ----------
alter table public.tarefas add column if not exists atualizada_em  timestamptz;
alter table public.tarefas add column if not exists atualizada_por uuid references public.perfis(id);

-- toda mudança de status registra quem e quando (é o que dispara o aviso)
create or replace function public.antes_tarefa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.resposta is distinct from old.resposta then
    new.atualizada_em := now(); new.atualizada_por := coalesce(auth.uid(), new.atualizada_por);
  end if;
  return new;
end $$;
drop trigger if exists antes_mudar_tarefa on public.tarefas;
create trigger antes_mudar_tarefa before insert or update on public.tarefas for each row execute function public.antes_tarefa();

create table if not exists public.demanda_notas (
  id        bigint generated always as identity primary key,
  tarefa_id uuid not null references public.tarefas(id) on delete cascade,
  autor     uuid not null default auth.uid() references public.perfis(id),
  texto     text not null check (length(texto) between 1 and 4000),
  criada_em timestamptz not null default now()
);
create index if not exists demanda_notas_ix on public.demanda_notas (tarefa_id, id);

-- nota nova: a demanda sobe na fila; se foi a ADM, passa para "em andamento"
create or replace function public.apos_nota() returns trigger
language plpgsql security definer set search_path = public as $$
declare t public.tarefas;
begin
  select * into t from tarefas where id = new.tarefa_id;
  update tarefas set atualizada_em = now(), atualizada_por = new.autor,
         status = case when status = 'pendente' and new.autor <> t.criado_por then 'andamento' else status end,
         iniciada_em = case when status = 'pendente' and new.autor <> t.criado_por then now() else iniciada_em end,
         iniciada_por = case when status = 'pendente' and new.autor <> t.criado_por then new.autor else iniciada_por end
   where id = new.tarefa_id;
  if t.cliente_id is not null then
    insert into eventos (cliente_id, tipo, descricao, autor) values (t.cliente_id, 'tarefa', 'Seguimento da demanda "' || t.titulo || '": ' || left(new.texto, 140), new.autor);
  end if;
  return new;
end $$;
drop trigger if exists ao_criar_nota on public.demanda_notas;
create trigger ao_criar_nota after insert on public.demanda_notas for each row execute function public.apos_nota();

alter table public.demanda_notas enable row level security;
drop policy if exists notas_ler on public.demanda_notas;
create policy notas_ler on public.demanda_notas for select to authenticated
  using (exists (select 1 from tarefas t where t.id = tarefa_id and public.vejo_tarefa(t)));
drop policy if exists notas_escrever on public.demanda_notas;
create policy notas_escrever on public.demanda_notas for insert to authenticated
  with check (autor = auth.uid() and exists (select 1 from tarefas t where t.id = tarefa_id and t.tipo = 'demanda'
              and t.status in ('pendente','andamento') and (t.criado_por = auth.uid() or public.eh_area_adm())));
grant select on public.demanda_notas to authenticated;
grant insert (tarefa_id, texto) on public.demanda_notas to authenticated;
grant usage on all sequences in schema public to authenticated;
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.demanda_notas; exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------- 4) Laura: fica só posvendas@ (plural) ----------
do $$
declare velho uuid; novo uuid;
begin
  select id into velho from auth.users where lower(email) = 'posvenda@tpgestaodebeneficios.com.br';
  select id into novo  from auth.users where lower(email) = 'posvendas@tpgestaodebeneficios.com.br';
  if velho is not null and novo is not null then
    update public.recados set de = novo where de = velho;
    update public.recados set para = novo where para = velho;
    delete from public.recado_leituras l where l.perfil_id = velho and exists (select 1 from public.recado_leituras x where x.recado_id = l.recado_id and x.perfil_id = novo);
    update public.recado_leituras set perfil_id = novo where perfil_id = velho;
    update public.envios   set enviado_por = novo where enviado_por = velho;
    update public.eventos  set autor = novo where autor = velho;
    update public.clientes set consultor_id = novo where consultor_id = velho;
    update public.clientes set criado_por = novo where criado_por = velho;
    update public.tarefas  set concluida_por = novo where concluida_por = velho;
    update public.tarefas  set criado_por = novo where criado_por = velho;
    update public.tarefas  set iniciada_por = novo where iniciada_por = velho;
    update public.tarefas  set atualizada_por = novo where atualizada_por = velho;
    update public.mensagens set autor = novo where autor = velho;
    delete from public.conversas where a = velho or b = velho;
    delete from auth.users where id = velho;
  end if;
  delete from public.equipe where lower(email) = 'posvenda@tpgestaodebeneficios.com.br'
     and exists (select 1 from public.equipe where lower(email) = 'posvendas@tpgestaodebeneficios.com.br');
end $$;
