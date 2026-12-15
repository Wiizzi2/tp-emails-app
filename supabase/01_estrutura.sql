-- =====================================================================
-- TP Consultoria · base central (Supabase / Postgres)
-- Fase 1: clientes com código único, envios, fluxo, fila, recados.
-- Pensado para crescer: pipeline (RD), discador e painel do corretor
-- usam as mesmas tabelas (clientes, eventos, tarefas).
-- Rode este arquivo inteiro no Supabase › SQL Editor › New query › Run.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- equipe: quem pode entrar (preenchido pelo administrador) ----------
create table if not exists public.equipe (
  email  text primary key,
  nome   text not null,
  membro text not null,                       -- id usado no programa: eric, laura, thaisa...
  area   text not null check (area in ('com','adm')),
  papel  text not null check (papel in ('consultor','adm','select','gestor')),
  ativo  boolean not null default true
);

create or replace function public.equipe_minusculo() returns trigger language plpgsql as $$
begin new.email := lower(trim(new.email)); return new; end $$;
drop trigger if exists equipe_email_min on public.equipe;
create trigger equipe_email_min before insert or update on public.equipe
  for each row execute function public.equipe_minusculo();

-- ---------- perfis: criado sozinho quando a pessoa ganha login ----------
create table if not exists public.perfis (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text unique not null,
  nome       text not null,
  membro     text,
  area       text not null default 'com',
  papel      text not null default 'consultor',
  ativo      boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.equipe;
begin
  select * into e from public.equipe where email = lower(new.email);
  insert into public.perfis (id, email, nome, membro, area, papel, ativo)
  values (new.id, lower(new.email), coalesce(e.nome, new.email), e.membro,
          coalesce(e.area,'com'), coalesce(e.papel,'consultor'), coalesce(e.ativo,false))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_perfil();

-- mudou a equipe? o perfil acompanha
create or replace function public.sincronizar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.perfis set nome = new.nome, membro = new.membro, area = new.area,
         papel = new.papel, ativo = new.ativo
   where email = new.email;
  return new;
end $$;
drop trigger if exists ao_mudar_equipe on public.equipe;
create trigger ao_mudar_equipe after insert or update on public.equipe
  for each row execute function public.sincronizar_perfil();

-- ---------- ajudantes de permissão ----------
create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = public as $$
  select case when ativo then papel end from public.perfis where id = auth.uid()
$$;
create or replace function public.eh_adm() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('adm','select','gestor'), false)
$$;
create or replace function public.ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() is not null, false)
$$;

-- ---------- clientes: código único TP-000123 ----------
create sequence if not exists public.cliente_seq start 1;

create table if not exists public.clientes (
  id           uuid primary key default gen_random_uuid(),
  codigo       text unique not null default ('TP-' || lpad(nextval('public.cliente_seq')::text, 6, '0')),
  nome         text not null,                 -- empresa (PME) ou pessoa
  contato      text,                          -- quem fala com a TP
  cnpj         text,
  email        text,
  telefone     text,
  consultor_id uuid references public.perfis(id),
  etapa        text not null default 'lead',
  operadora    text,
  plano        text,
  dados        jsonb not null default '{}',   -- espaço livre para o futuro (pipeline, discador)
  criado_por   uuid references public.perfis(id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists clientes_cnpj_uk on public.clientes ((regexp_replace(cnpj,'\D','','g'))) where cnpj is not null and cnpj <> '';
create index if not exists clientes_email_ix on public.clientes (lower(email));
create index if not exists clientes_nome_ix on public.clientes (lower(nome));

-- ordem do fluxo (só avança, nunca volta sozinho)
create or replace function public.etapa_ordem(e text) returns int language sql immutable as $$
  select array_position(array['lead','estudo','plano_acao','contrato','implantacao','boleto','tp_select','ativo'], e)
$$;

-- ---------- vidas do contrato ----------
create table if not exists public.beneficiarios (
  id         uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  titular_id uuid references public.beneficiarios(id) on delete cascade,
  nome       text not null,
  nascimento date,
  vinculo    text,                            -- Sócio administrador, Sócio, Titular, Dependente
  parentesco text,
  email      text,
  telefone   text,
  valor      numeric(12,2),
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists benef_cliente_ix on public.beneficiarios (cliente_id);

-- ---------- registro de envios ----------
create table if not exists public.envios (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  uuid not null references public.clientes(id) on delete cascade,
  modelo      text not null,
  assunto     text,
  enviado_por uuid not null default auth.uid() references public.perfis(id),
  dados       jsonb not null default '{}',    -- campos do formulário (sem imagens)
  created_at  timestamptz not null default now()
);
create index if not exists envios_cliente_ix on public.envios (cliente_id, created_at desc);
create index if not exists envios_data_ix on public.envios (created_at desc);

-- ---------- linha do tempo de cada cliente ----------
create table if not exists public.eventos (
  id         bigint generated always as identity primary key,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  tipo       text not null,                   -- envio, etapa, tarefa, recado, nota
  descricao  text not null,
  autor      uuid references public.perfis(id),
  dados      jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists eventos_cliente_ix on public.eventos (cliente_id, created_at desc);

-- ---------- fila de tarefas (ex.: TP Select a enviar) ----------
create table if not exists public.tarefas (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references public.clientes(id) on delete cascade,
  tipo         text not null,                 -- tp_select, ...
  titulo       text not null,
  area_resp    text not null default 'adm',   -- adm, select, com
  status       text not null default 'pendente' check (status in ('pendente','feita','cancelada')),
  origem_envio uuid references public.envios(id) on delete set null,
  criada_em    timestamptz not null default now(),
  concluida_em timestamptz,
  concluida_por uuid references public.perfis(id)
);
create index if not exists tarefas_pend_ix on public.tarefas (status, criada_em);

-- ---------- recados internos com pop-up obrigatório ----------
create table if not exists public.recados (
  id          uuid primary key default gen_random_uuid(),
  de          uuid not null default auth.uid() references public.perfis(id),
  para        uuid references public.perfis(id),      -- pessoa
  para_area   text check (para_area in ('adm','select','todos')),  -- ou grupo
  cliente_id  uuid references public.clientes(id) on delete set null,
  texto       text not null check (length(texto) between 1 and 4000),
  obrigatorio boolean not null default true,
  created_at  timestamptz not null default now(),
  check (para is not null or para_area is not null)
);
create index if not exists recados_data_ix on public.recados (created_at desc);

create table if not exists public.recado_leituras (
  recado_id uuid not null references public.recados(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  lido_em   timestamptz not null default now(),
  primary key (recado_id, perfil_id)
);

create or replace function public.recado_e_meu(r public.recados) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ativo() and (
       r.de = auth.uid() or r.para = auth.uid() or r.para_area = 'todos'
    or (r.para_area = 'adm' and public.eh_adm())
    or (r.para_area = 'select' and public.meu_papel() = 'select'))
$$;

-- ---------- fluxo automático a cada envio ----------
create or replace function public.apos_envio() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  nova text := case new.modelo
    when 'primeiro' then 'lead'      when 'cotacao'  then 'estudo'
    when 'pedido'   then 'plano_acao' when 'efetivacao' then 'contrato'
    when 'repasse'  then 'implantacao' when 'boleto' then 'boleto'
    when 'posvenda' then 'ativo' else null end;
  atual text;
  nomes jsonb := '{"primeiro":"Primeiro contato","cotacao":"Estudo Personalizado","pedido":"Pedido para assinatura","efetivacao":"Contrato efetivado","posvenda":"Acesso TP Select","boleto":"Envio de boleto","movimentacao":"Inclusão e exclusão de vidas","reembolso":"Reembolso","reajuste":"Reajuste anual","resposta":"Resposta ao cliente","repasse":"Repasse de implantação"}';
begin
  insert into eventos (cliente_id, tipo, descricao, autor, dados)
  values (new.cliente_id, 'envio', coalesce(nomes->>new.modelo, new.modelo) || coalesce(' · ' || new.assunto, ''), new.enviado_por,
          jsonb_build_object('envio_id', new.id, 'modelo', new.modelo));

  select etapa into atual from clientes where id = new.cliente_id;
  if nova is not null and coalesce(etapa_ordem(nova),0) > coalesce(etapa_ordem(atual),0) then
    update clientes set etapa = nova, updated_at = now() where id = new.cliente_id;
    insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'etapa', 'Etapa: ' || nova, new.enviado_por);
  end if;

  -- boleto enviado e cliente ainda sem TP Select: entra na fila da TP Select
  if new.modelo = 'boleto'
     and not exists (select 1 from envios where cliente_id = new.cliente_id and modelo = 'posvenda')
     and not exists (select 1 from tarefas where cliente_id = new.cliente_id and tipo = 'tp_select' and status = 'pendente') then
    insert into tarefas (cliente_id, tipo, titulo, area_resp, origem_envio)
    values (new.cliente_id, 'tp_select', 'Enviar o acesso TP Select', 'select', new.id);
    update clientes set etapa = 'tp_select', updated_at = now()
     where id = new.cliente_id and coalesce(etapa_ordem(etapa),0) < etapa_ordem('tp_select');
    insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'tarefa', 'Na fila: enviar o acesso TP Select', new.enviado_por);
  end if;

  -- acesso TP Select enviado: fecha a tarefa
  if new.modelo = 'posvenda' then
    update tarefas set status = 'feita', concluida_em = now(), concluida_por = new.enviado_por
     where cliente_id = new.cliente_id and tipo = 'tp_select' and status = 'pendente';
  end if;
  return new;
end $$;
drop trigger if exists ao_registrar_envio on public.envios;
create trigger ao_registrar_envio after insert on public.envios
  for each row execute function public.apos_envio();

-- ---------- registrar_envio: acha ou cria o cliente e grava o envio ----------
-- p_cliente: {id?, nome, contato?, cnpj?, email?, telefone?, operadora?, plano?}
-- p_dados:   campos do formulário; no repasse, "lista" com titulares e dependentes
create or replace function public.registrar_envio(p_cliente jsonb, p_modelo text, p_assunto text, p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  eu public.perfis; c public.clientes; e public.envios;
  v_cnpj text := nullif(regexp_replace(coalesce(p_cliente->>'cnpj',''),'\D','','g'),'');
  v_email text := nullif(lower(trim(coalesce(p_cliente->>'email',''))),'');
  v_nome text := nullif(trim(coalesce(p_cliente->>'nome','')),'');
  novo boolean := false; t jsonb; d jsonb; tid uuid;
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Acesso não liberado para este usuário.'; end if;
  if p_modelo is null or p_modelo = '' then raise exception 'Modelo não informado.'; end if;

  if nullif(p_cliente->>'id','') is not null then
    select * into c from clientes where id = (p_cliente->>'id')::uuid;
  end if;
  if c.id is null and v_cnpj is not null then
    select * into c from clientes where regexp_replace(coalesce(cnpj,''),'\D','','g') = v_cnpj limit 1;
  end if;
  if c.id is null and v_email is not null then
    select * into c from clientes where lower(email) = v_email order by created_at limit 1;
  end if;
  if c.id is null and v_nome is not null then
    select * into c from clientes where lower(nome) = lower(v_nome) and (cnpj is null or cnpj = '') and (email is null or email = '') order by created_at limit 1;
  end if;

  if c.id is null then
    if v_nome is null then raise exception 'Informe o nome do cliente ou da empresa.'; end if;
    insert into clientes (nome, contato, cnpj, email, telefone, operadora, plano, consultor_id, criado_por)
    values (v_nome, nullif(p_cliente->>'contato',''), nullif(p_cliente->>'cnpj',''), v_email, nullif(p_cliente->>'telefone',''),
            nullif(p_cliente->>'operadora',''), nullif(p_cliente->>'plano',''),
            case when eu.papel = 'consultor' then eu.id end, eu.id)
    returning * into c;
    novo := true;
    insert into eventos (cliente_id, tipo, descricao, autor) values (c.id, 'cadastro', 'Cliente cadastrado · ' || c.codigo, eu.id);
  else
    -- completa o que faltava, sem apagar o que já existe
    update clientes set
      contato   = coalesce(contato,   nullif(p_cliente->>'contato','')),
      cnpj      = coalesce(nullif(cnpj,''),  nullif(p_cliente->>'cnpj','')),
      email     = coalesce(nullif(email,''), v_email),
      telefone  = coalesce(telefone,  nullif(p_cliente->>'telefone','')),
      operadora = coalesce(nullif(p_cliente->>'operadora',''), operadora),
      plano     = coalesce(nullif(p_cliente->>'plano',''), plano),
      consultor_id = coalesce(consultor_id, case when eu.papel = 'consultor' then eu.id end),
      updated_at = now()
    where id = c.id returning * into c;
  end if;

  insert into envios (cliente_id, modelo, assunto, enviado_por, dados)
  values (c.id, p_modelo, p_assunto, eu.id, coalesce(p_dados,'{}') - 'senha')   -- senha nunca fica gravada
  returning * into e;

  -- repasse de implantação: grava as vidas (substitui a lista anterior)
  if p_modelo = 'repasse' and jsonb_typeof(p_dados->'lista') = 'array' then
    delete from beneficiarios where cliente_id = c.id;
    for t in select * from jsonb_array_elements(p_dados->'lista') loop
      insert into beneficiarios (cliente_id, nome, nascimento, vinculo, email, telefone, valor)
      values (c.id, coalesce(nullif(t->>'nome',''),'(sem nome)'), nullif(t->>'nasc','')::date, t->>'t',
              nullif(t->>'email',''), nullif(t->>'tel',''), public.valor_br(t->>'vl'))
      returning id into tid;
      for d in select * from jsonb_array_elements(coalesce(t->'deps','[]')) loop
        insert into beneficiarios (cliente_id, titular_id, nome, nascimento, vinculo, parentesco, valor)
        values (c.id, tid, coalesce(nullif(d->>'nome',''),'(sem nome)'), nullif(d->>'nasc','')::date, 'Dependente', d->>'par', public.valor_br(d->>'vl'));
      end loop;
    end loop;
  end if;

  return jsonb_build_object('cliente', to_jsonb(c), 'envio_id', e.id, 'novo', novo);
end $$;

-- "1.120,40" → 1120.40
create or replace function public.valor_br(s text) returns numeric language sql immutable as $$
  select case when coalesce(s,'') ~ '\d' then
    (case when s like '%,%' then replace(replace(regexp_replace(s,'[^\d,.-]','','g'),'.',''),',','.')
          else regexp_replace(s,'[^\d.-]','','g') end)::numeric end
$$;

-- ---------- buscar clientes (respeita quem pode ver) ----------
create or replace function public.buscar_clientes(q text, lim int default 20)
returns setof public.clientes language sql stable security invoker set search_path = public as $$
  select * from clientes
   where coalesce(q,'') = ''
      or codigo ilike '%' || q || '%' or nome ilike '%' || q || '%' or contato ilike '%' || q || '%'
      or email ilike '%' || q || '%'
      or (regexp_replace(q,'\D','','g') <> '' and regexp_replace(coalesce(cnpj,''),'\D','','g') like '%' || regexp_replace(q,'\D','','g') || '%')
   order by updated_at desc limit least(lim, 100)
$$;

-- ---------- recados obrigatórios ainda não lidos por mim ----------
create or replace function public.recados_pendentes()
returns setof public.recados language sql stable security invoker set search_path = public as $$
  select r.* from recados r
   where r.obrigatorio and r.de <> auth.uid()
     and not exists (select 1 from recado_leituras l where l.recado_id = r.id and l.perfil_id = auth.uid())
   order by r.created_at
$$;

-- =====================================================================
-- Segurança (RLS): ADM / TP Select / gestor veem tudo; consultor vê a
-- própria carteira. A tabela equipe não é visível pelo programa.
-- =====================================================================
alter table public.equipe          enable row level security;
alter table public.perfis          enable row level security;
alter table public.clientes        enable row level security;
alter table public.beneficiarios   enable row level security;
alter table public.envios          enable row level security;
alter table public.eventos         enable row level security;
alter table public.tarefas         enable row level security;
alter table public.recados         enable row level security;
alter table public.recado_leituras enable row level security;

create or replace function public.vejo_cliente(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_adm() or exists (select 1 from clientes where id = cid and consultor_id = auth.uid() and public.ativo())
$$;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (public.ativo() or id = auth.uid());

drop policy if exists clientes_ler on public.clientes;
create policy clientes_ler on public.clientes for select to authenticated using (public.vejo_cliente(id));
drop policy if exists clientes_editar on public.clientes;
create policy clientes_editar on public.clientes for update to authenticated using (public.vejo_cliente(id)) with check (public.vejo_cliente(id));

drop policy if exists benef_ler on public.beneficiarios;
create policy benef_ler on public.beneficiarios for select to authenticated using (public.vejo_cliente(cliente_id));
drop policy if exists envios_ler on public.envios;
create policy envios_ler on public.envios for select to authenticated using (public.vejo_cliente(cliente_id));
drop policy if exists eventos_ler on public.eventos;
create policy eventos_ler on public.eventos for select to authenticated using (public.vejo_cliente(cliente_id));
drop policy if exists eventos_nota on public.eventos;
create policy eventos_nota on public.eventos for insert to authenticated with check (public.vejo_cliente(cliente_id) and autor = auth.uid() and tipo = 'nota');

drop policy if exists tarefas_ler on public.tarefas;
create policy tarefas_ler on public.tarefas for select to authenticated using (public.vejo_cliente(cliente_id));
drop policy if exists tarefas_concluir on public.tarefas;
create policy tarefas_concluir on public.tarefas for update to authenticated using (public.eh_adm()) with check (public.eh_adm());

drop policy if exists recados_ler on public.recados;
create policy recados_ler on public.recados for select to authenticated using (public.recado_e_meu(recados));
drop policy if exists recados_escrever on public.recados;
create policy recados_escrever on public.recados for insert to authenticated with check (public.ativo() and de = auth.uid());

drop policy if exists leituras_ler on public.recado_leituras;
create policy leituras_ler on public.recado_leituras for select to authenticated
  using (perfil_id = auth.uid() or exists (select 1 from recados r where r.id = recado_id and r.de = auth.uid()));
drop policy if exists leituras_marcar on public.recado_leituras;
create policy leituras_marcar on public.recado_leituras for insert to authenticated
  with check (perfil_id = auth.uid() and exists (select 1 from recados r where r.id = recado_id and public.recado_e_meu(r)));

grant execute on function public.registrar_envio(jsonb,text,text,jsonb) to authenticated;
grant execute on function public.buscar_clientes(text,int) to authenticated;
grant execute on function public.recados_pendentes() to authenticated;
-- acesso de quem está logado (projetos novos do Supabase não liberam sozinhos)
grant usage on schema public to authenticated;
grant select on public.perfis, public.clientes, public.beneficiarios, public.envios,
                public.eventos, public.tarefas, public.recados, public.recado_leituras to authenticated;
grant update on public.clientes, public.tarefas to authenticated;
grant insert on public.eventos, public.recados, public.recado_leituras to authenticated;
grant usage on all sequences in schema public to authenticated;
revoke all on public.equipe from anon, authenticated;

-- avisos em tempo real (pop-up de recado e fila)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.recados; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.tarefas; exception when duplicate_object then null; end;
  end if;
end $$;
