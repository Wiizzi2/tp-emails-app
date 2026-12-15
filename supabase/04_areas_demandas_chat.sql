-- =====================================================================
-- TP E-mails 1.4.0 · áreas, demandas e chat
-- Rode UMA VEZ no SQL Editor do Supabase (pode rodar de novo sem estragar).
-- 1) O acesso TP Select passa a nascer do "Contrato efetivado" (que já leva o
--    primeiro boleto). O "Envio de boleto" vira só o boleto do mês.
-- 2) Comercial passa demandas para a Administração, com status.
-- 3) Recado em pop-up: só a Administração envia.
-- 4) Chat privado entre colegas da mesma área: só as duas pessoas leem.
-- =====================================================================

-- quem é da Administração (ADM e TP Select). Gestor é do Comercial.
create or replace function public.eh_area_adm() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('adm','select'), false)
$$;
create or replace function public.minha_area() returns text
language sql stable security definer set search_path = public as $$
  select area from public.perfis where id = auth.uid() and ativo
$$;

-- ---------- 1) fluxo a cada envio ----------
create or replace function public.apos_envio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  nova text := case new.modelo
    when 'primeiro' then 'lead'       when 'cotacao'   then 'estudo'
    when 'planoacao' then 'plano_acao' when 'pedido'   then 'plano_acao'
    when 'efetivacao' then 'contrato' when 'repasse'   then 'implantacao'
    when 'posvenda' then 'ativo' else null end;
  atual text;
  nomes jsonb := '{"primeiro":"Primeiro contato","cotacao":"Estudo Personalizado","planoacao":"Plano de Ação","pedido":"Pedido para assinatura","efetivacao":"Contrato efetivado","posvenda":"Acesso TP Select","boleto":"Envio de boleto","movimentacao":"Inclusão e exclusão de vidas","reembolso":"Reembolso","reajuste":"Reajuste anual","resposta":"Resposta ao cliente","repasse":"Repasse de implantação"}';
begin
  insert into eventos (cliente_id, tipo, descricao, autor, dados)
  values (new.cliente_id, 'envio', coalesce(nomes->>new.modelo, new.modelo) || coalesce(' · ' || new.assunto, ''), new.enviado_por,
          jsonb_build_object('envio_id', new.id, 'modelo', new.modelo));

  select etapa into atual from clientes where id = new.cliente_id;
  if nova is not null and coalesce(etapa_ordem(nova),0) > coalesce(etapa_ordem(atual),0) then
    update clientes set etapa = nova, updated_at = now() where id = new.cliente_id;
    insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'etapa', 'Etapa: ' || nova, new.enviado_por);
  end if;

  -- contrato efetivado (com o 1º boleto) e cliente ainda sem TP Select: entra na fila da TP Select
  if new.modelo = 'efetivacao'
     and not exists (select 1 from envios where cliente_id = new.cliente_id and modelo = 'posvenda')
     and not exists (select 1 from tarefas where cliente_id = new.cliente_id and tipo = 'tp_select' and status in ('pendente','andamento')) then
    insert into tarefas (cliente_id, tipo, titulo, area_resp, origem_envio)
    values (new.cliente_id, 'tp_select', 'Enviar o acesso TP Select', 'select', new.id);
    update clientes set etapa = 'tp_select', updated_at = now()
     where id = new.cliente_id and coalesce(etapa_ordem(etapa),0) < etapa_ordem('tp_select');
    insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'tarefa', 'Na fila: enviar o acesso TP Select', new.enviado_por);
  end if;

  if new.modelo = 'posvenda' then
    update tarefas set status = 'feita', concluida_em = now(), concluida_por = new.enviado_por
     where cliente_id = new.cliente_id and tipo = 'tp_select' and status in ('pendente','andamento');
  end if;
  return new;
end $$;

-- ---------- 2) demandas do Comercial para a Administração ----------
alter table public.tarefas alter column cliente_id drop not null;
alter table public.tarefas add column if not exists criado_por  uuid references public.perfis(id) default auth.uid();
alter table public.tarefas add column if not exists texto       text check (texto is null or length(texto) <= 4000);
alter table public.tarefas add column if not exists resposta    text check (resposta is null or length(resposta) <= 4000);
alter table public.tarefas add column if not exists iniciada_em timestamptz;
alter table public.tarefas add column if not exists iniciada_por uuid references public.perfis(id);
alter table public.tarefas drop constraint if exists tarefas_status_check;
alter table public.tarefas add constraint tarefas_status_check check (status in ('pendente','andamento','feita','cancelada'));
create index if not exists tarefas_criador_ix on public.tarefas (criado_por, criada_em desc);

create or replace function public.vejo_tarefa(t public.tarefas) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ativo() and case
    when t.tipo = 'demanda' then t.criado_por = auth.uid() or public.eh_area_adm()
    else public.eh_area_adm() or (t.cliente_id is not null and public.vejo_cliente(t.cliente_id)) end
$$;

drop policy if exists tarefas_ler on public.tarefas;
create policy tarefas_ler on public.tarefas for select to authenticated using (public.vejo_tarefa(tarefas));
drop policy if exists tarefas_concluir on public.tarefas;
create policy tarefas_concluir on public.tarefas for update to authenticated using (public.eh_area_adm()) with check (public.eh_area_adm());
drop policy if exists demanda_abrir on public.tarefas;
create policy demanda_abrir on public.tarefas for insert to authenticated
  with check (public.ativo() and tipo = 'demanda' and criado_por = auth.uid() and area_resp = 'adm' and status = 'pendente'
              and (cliente_id is null or public.vejo_cliente(cliente_id)));
grant insert on public.tarefas to authenticated;

-- história no cliente quando uma demanda é aberta ou concluída
create or replace function public.apos_demanda() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo <> 'demanda' or new.cliente_id is null then return new; end if;
  if tg_op = 'INSERT' then
    insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'tarefa', 'Demanda para a ADM: ' || new.titulo, new.criado_por);
  elsif new.status is distinct from old.status and new.status = 'feita' then
    insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'tarefa', 'Demanda concluída: ' || new.titulo, new.concluida_por);
  end if;
  return new;
end $$;
drop trigger if exists ao_mudar_demanda on public.tarefas;
create trigger ao_mudar_demanda after insert or update on public.tarefas for each row execute function public.apos_demanda();

-- ---------- 3) recados: só a Administração envia ----------
create or replace function public.recado_e_meu(r public.recados) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ativo() and (
       r.de = auth.uid() or r.para = auth.uid() or r.para_area = 'todos'
    or (r.para_area = 'adm' and public.eh_area_adm())
    or (r.para_area = 'select' and public.meu_papel() = 'select'))
$$;
drop policy if exists recados_escrever on public.recados;
create policy recados_escrever on public.recados for insert to authenticated
  with check (public.eh_area_adm() and de = auth.uid());

-- ---------- 4) chat privado ----------
create table if not exists public.conversas (
  id        uuid primary key default gen_random_uuid(),
  a         uuid not null references public.perfis(id) on delete cascade,
  b         uuid not null references public.perfis(id) on delete cascade,
  criada_em timestamptz not null default now(),
  ultima_em timestamptz not null default now(),
  check (a < b),
  unique (a, b)
);
create table if not exists public.mensagens (
  id          bigint generated always as identity primary key,
  conversa_id uuid not null references public.conversas(id) on delete cascade,
  autor       uuid not null default auth.uid() references public.perfis(id),
  texto       text not null check (length(texto) between 1 and 4000),
  criada_em   timestamptz not null default now(),
  lida_em     timestamptz
);
create index if not exists mensagens_conv_ix on public.mensagens (conversa_id, id desc);

create or replace function public.sou_da_conversa(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ativo() and exists (select 1 from conversas c where c.id = cid and auth.uid() in (c.a, c.b))
$$;

-- abre (ou acha) a conversa com um colega da mesma área
create or replace function public.abrir_conversa(p_com uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare eu uuid := auth.uid(); x uuid; y uuid; cid uuid;
begin
  if not public.ativo() then raise exception 'Sem acesso'; end if;
  if p_com is null or p_com = eu then raise exception 'Escolha um colega'; end if;
  if not exists (select 1 from perfis o, perfis m where o.id = p_com and m.id = eu and o.ativo and o.area = m.area) then
    raise exception 'O chat é só entre colegas da mesma área';
  end if;
  x := least(eu, p_com); y := greatest(eu, p_com);
  insert into conversas (a, b) values (x, y) on conflict (a, b) do nothing;
  select id into cid from conversas where a = x and b = y;
  return cid;
end $$;

create or replace function public.apos_mensagem() returns trigger
language plpgsql security definer set search_path = public as $$
begin update conversas set ultima_em = new.criada_em where id = new.conversa_id; return new; end $$;
drop trigger if exists ao_mandar_mensagem on public.mensagens;
create trigger ao_mandar_mensagem after insert on public.mensagens for each row execute function public.apos_mensagem();

-- lista das minhas conversas, com a última mensagem e as não lidas
create or replace function public.minhas_conversas()
returns table (id uuid, com uuid, nome text, membro text, ultima_em timestamptz, ultima text, ultima_minha boolean, nao_lidas int)
language sql stable security invoker set search_path = public as $$
  select c.id, o.id, o.nome, o.membro, c.ultima_em,
         (select m.texto from mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
         (select m.autor = auth.uid() from mensagens m where m.conversa_id = c.id order by m.id desc limit 1),
         (select count(*)::int from mensagens m where m.conversa_id = c.id and m.autor <> auth.uid() and m.lida_em is null)
    from conversas c join perfis o on o.id = case when c.a = auth.uid() then c.b else c.a end
   where auth.uid() in (c.a, c.b)
   order by c.ultima_em desc
$$;

alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;
drop policy if exists conversas_ler on public.conversas;
create policy conversas_ler on public.conversas for select to authenticated using (public.ativo() and auth.uid() in (a, b));
drop policy if exists mensagens_ler on public.mensagens;
create policy mensagens_ler on public.mensagens for select to authenticated using (public.sou_da_conversa(conversa_id));
drop policy if exists mensagens_escrever on public.mensagens;
create policy mensagens_escrever on public.mensagens for insert to authenticated
  with check (autor = auth.uid() and lida_em is null and public.sou_da_conversa(conversa_id));
drop policy if exists mensagens_ler_marcar on public.mensagens;
create policy mensagens_ler_marcar on public.mensagens for update to authenticated
  using (autor <> auth.uid() and public.sou_da_conversa(conversa_id))
  with check (autor <> auth.uid() and public.sou_da_conversa(conversa_id));

grant select on public.conversas, public.mensagens to authenticated;
grant insert (conversa_id, texto) on public.mensagens to authenticated;
grant update (lida_em) on public.mensagens to authenticated;
grant execute on function public.abrir_conversa(uuid) to authenticated;
grant execute on function public.minhas_conversas() to authenticated;
grant usage on all sequences in schema public to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.mensagens; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.conversas; exception when duplicate_object then null; end;
  end if;
end $$;
