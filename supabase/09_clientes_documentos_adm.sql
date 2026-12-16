-- =====================================================================
-- Ecossistema TP 2.4 · o RD anda pela mão de quem atende; documentos no cliente; ajustes da ADM
-- Requer 01 a 08. Pode rodar mais de uma vez. Quem ainda estiver na 2.3 continua trabalhando.
-- =====================================================================

-- ---------- 1) retorno é opcional: nenhuma etapa marca data sozinha ----------
-- limpa só as datas automáticas (18:00 em ponto) e só na primeira vez
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='rd_cartoes' and column_name='etapa_em') then
    update public.rd_cartoes set retorno_em = null where retorno_em is not null and (retorno_em at time zone 'America/Sao_Paulo')::time = '18:00';
    alter table public.rd_cartoes add column etapa_em timestamptz;                -- desde quando está na etapa
    update public.rd_cartoes set etapa_em = coalesce(recebido_em, entrou_em);
    alter table public.rd_cartoes alter column etapa_em set default now();
    alter table public.rd_cartoes alter column etapa_em set not null;
  end if;
end $$;
create or replace function public.rd_prazo(e text, t timestamptz default now()) returns timestamptz language plpgsql stable as $$ begin return null; end $$;

create or replace function public.rd_acerta_pulos() returns trigger language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if new.etapa = old.etapa then return new; end if;
  new.etapa_em := now();
  if 'declinado' in (new.etapa, old.etapa) then return new; end if;
  if rd_ordem(new.etapa) < rd_ordem(old.etapa) then   -- voltou: o que foi pulado daqui para a frente deixa de valer
    for k in select jsonb_object_keys(new.pulos) loop
      if coalesce(rd_ordem(k), rd_ordem(public.rd_etapa_do_email(k))) >= rd_ordem(new.etapa) then new.pulos := new.pulos - k; end if;
    end loop;
  end if;
  return new;
end $$;

-- ---------- 2) e-mail não mexe na etapa: só registra e ensina os dados ao cartão ----------
create or replace function public.rd_apos_envio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update rd_cartoes set
    feitos = case when new.modelo = any(public.rd_passos()) then feitos || jsonb_build_object(new.modelo, now()) else feitos end,
    pulos  = pulos - new.modelo,
    dados  = public.rd_junta(dados, public.rd_do_email(new.modelo, new.dados)),
    mudou_em = now(), mudou_por = new.enviado_por
  where cliente_id = new.cliente_id and etapa not in ('ganho','declinado');
  return new;
end $$;

-- ---------- 3) mover, com um clique, para qualquer etapa ----------
create or replace function public.rd_ganhar(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); c public.clientes;
begin
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD.'; end if;
  select * into c from clientes where id = p_cliente;
  if c.consultor_id is null then raise exception 'Escolha o consultor antes de fechar.'; end if;
  update rd_cartoes set etapa = 'ganho', ordem_max = 7, retorno_em = null, fechado_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Contrato assinado');
  insert into tarefas (cliente_id, tipo, titulo, texto, area_resp, status, criado_por)
  values (p_cliente, 'demanda', left('Contrato assinado: ' || c.nome, 140),
          concat_ws(E'\n', 'Cliente ' || c.codigo || ' fechou pelo RD.', 'Vidas: ' || nullif(r.dados->>'vidas',''), 'Contato: ' || concat_ws(', ', c.contato, c.telefone, c.email)),
          'adm', 'pendente', auth.uid());
end $$;

create or replace function public.rd_etapa(p_cliente uuid, p_etapa text, p_motivo text default null, p_detalhe text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); dono uuid; m text := nullif(left(trim(coalesce(p_motivo,'')),80),''); d text := nullif(left(trim(coalesce(p_detalhe,'')),300),'');
        de smallint := public.rd_ordem(r.etapa); para smallint := public.rd_ordem(p_etapa); puladas text[]; k text;
begin
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  if para is null then raise exception 'Etapa inválida.'; end if;
  if para = de then return; end if;
  select consultor_id into dono from clientes where id = p_cliente;
  if p_etapa = 'distribuir' and dono is not null then raise exception 'Este cliente já tem consultor. Use Trocar consultor.'; end if;
  if para >= 3 and dono is null then raise exception 'Escolha o consultor antes de avançar.'; end if;
  if para >= 3 and not public.rd_sou_comercial() then raise exception 'Só o Comercial move o cartão.'; end if;
  puladas := array(select x from unnest(array['contato','estudo','negociacao','fechamento']) x where rd_ordem(x) > de and rd_ordem(x) < para);
  if cardinality(puladas) > 0 then
    if m is null then raise exception 'Conte por que pulou a etapa.'; end if;
    if m = 'Outro' and d is null then raise exception 'Conte o motivo em poucas palavras.'; end if;
    foreach k in array puladas loop r.pulos := r.pulos || jsonb_build_object(k, jsonb_strip_nulls(jsonb_build_object('motivo', m, 'detalhe', d, 'em', now(), 'por', auth.uid()))); end loop;
    update rd_cartoes set pulos = r.pulos where cliente_id = p_cliente;
    insert into eventos (cliente_id, tipo, descricao, autor, dados) values (p_cliente, 'pulo',
      'Pulou ' || (select string_agg(rd_nome(x), ', ') from unnest(puladas) x) || '. Motivo: ' || m || coalesce(' (' || d || ')', ''), auth.uid(), jsonb_build_object('etapas', to_jsonb(puladas), 'motivo', m));
  end if;
  if p_etapa = 'ganho' then perform public.rd_ganhar(p_cliente); return; end if;
  update rd_cartoes set etapa = p_etapa, ordem_max = greatest(ordem_max, para), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'RD: ' || rd_nome(p_etapa));
end $$;

-- marcar (data), tirar ou dar como feito (sem data)
create or replace function public.rd_retorno(p_cliente uuid, p_quando timestamptz default null, p_texto text default null, p_tipo text default 'nota') returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente);
begin
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  if p_quando is not null and p_quando < now() - interval '1 minute' then raise exception 'Escolha uma data de retorno no futuro.'; end if;
  update rd_cartoes set retorno_em = p_quando, mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  if nullif(trim(p_texto),'') is not null then perform rd_evento(p_cliente, case when p_tipo = 'ligacao' then 'ligacao' else 'nota' end, p_texto); end if;
end $$;

-- usada pela 2.3: continua valendo, sem criar data nem cobrar e-mail
create or replace function public.rd_mover(p_cliente uuid, p_etapa text default null, p_retorno timestamptz default null, p_texto text default null, p_tipo text default 'nota')
returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); n text := coalesce(p_etapa, r.etapa); dono uuid;
begin
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  if n not in ('novo','distribuir','contato','estudo','negociacao','fechamento') then raise exception 'Etapa inválida.'; end if;
  if p_retorno is not null and p_retorno < now() - interval '1 minute' then raise exception 'Escolha uma data de retorno no futuro.'; end if;
  if n <> r.etapa then
    select consultor_id into dono from clientes where id = p_cliente;
    if rd_ordem(n) >= 3 and dono is null then raise exception 'Escolha o consultor antes de avançar.'; end if;
    if n = 'distribuir' and dono is not null then raise exception 'Para trocar o consultor, use Trocar consultor.'; end if;
  end if;
  update rd_cartoes set etapa = n, ordem_max = greatest(ordem_max, rd_ordem(n)), retorno_em = coalesce(p_retorno, retorno_em), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  if nullif(trim(p_texto),'') is not null then perform rd_evento(p_cliente, case when p_tipo = 'ligacao' then 'ligacao' else 'nota' end, p_texto); end if;
  if n <> r.etapa then perform rd_evento(p_cliente, 'etapa', 'RD: ' || rd_nome(n)); end if;
end $$;

-- ---------- 4) quem é cadastrado começa em Novos ----------
create or replace function public.rd_cadastrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eu public.perfis; c public.clientes; dono uuid;
  v_nome text := nullif(left(trim(coalesce(p->>'nome','')),160),'');
  v_doc text := regexp_replace(coalesce(p->>'cnpj',''),'\D','','g');
  v_email text := nullif(lower(trim(coalesce(p->>'email',''))),'');
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Sem acesso.'; end if;
  if v_nome is null then raise exception 'Preencha o nome da empresa ou da pessoa.'; end if;
  if v_doc <> '' and length(v_doc) not in (11,14) then raise exception 'Confira o CNPJ ou CPF: faltam ou sobram números.'; end if;
  if v_doc <> '' then select * into c from clientes where regexp_replace(coalesce(cnpj,''),'\D','','g') = v_doc limit 1; end if;
  if c.id is null and v_email is not null then select * into c from clientes where lower(email) = v_email order by created_at limit 1; end if;
  if c.id is not null then
    if not public.vejo_cliente(c.id) then raise exception 'Este cliente já está na TP com outra pessoa. Fale com o gestor.'; end if;
    if exists (select 1 from rd_cartoes where cliente_id = c.id) then return jsonb_build_object('cliente_id', c.id, 'existe', true); end if;
    if public.rd_dia_a_dia(c.id) then raise exception 'Já é cliente TP e está no dia a dia. Ele não entra no RD.'; end if;
  else
    insert into clientes (nome, contato, cnpj, email, telefone, criado_por)
    values (v_nome, nullif(left(trim(coalesce(p->>'contato','')),120),''), nullif(left(trim(coalesce(p->>'cnpj','')),20),''), v_email,
            nullif(left(trim(coalesce(p->>'telefone','')),30),''), eu.id) returning * into c;
    perform rd_evento(c.id, 'cadastro', 'Cliente cadastrado · ' || c.codigo);
  end if;
  dono := c.consultor_id;
  if dono is null and eu.papel = 'consultor' then dono := eu.id;
  elsif dono is null and public.pode_distribuir() and nullif(p->>'consultor_id','') is not null then
    select id into dono from perfis where id = (p->>'consultor_id')::uuid and ativo and papel in ('consultor','gestor');
    if dono is null then raise exception 'Escolha um consultor ativo.'; end if;
  end if;
  if dono is distinct from c.consultor_id then update clientes set consultor_id = dono, updated_at = now() where id = c.id; end if;
  insert into rd_cartoes (cliente_id, etapa, ordem_max, dados, sdr_id, criado_por, recebido_em, mudou_por, dist_para, dist_por, dist_em)
  values (c.id, 'novo', 1, rd_limpa(p), case when eu.papel = 'sdr' then eu.id end, eu.id, case when dono is not null then now() end, eu.id,
          case when dono <> eu.id then dono end, case when dono <> eu.id then eu.id end, case when dono <> eu.id then now() end);
  return jsonb_build_object('cliente_id', c.id, 'codigo', c.codigo, 'existe', false);
end $$;

create or replace function public.rd_distribuir(p_cliente uuid, p_consultor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); q public.perfis; n text;
begin
  if not public.pode_distribuir() then raise exception 'Só o gestor distribui clientes.'; end if;
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  select * into q from perfis where id = p_consultor and ativo and papel in ('consultor','gestor');
  if q.id is null then raise exception 'Escolha um consultor ativo.'; end if;
  n := case when r.etapa = 'distribuir' then 'contato' else r.etapa end;   -- quem está em Novos continua novo para o consultor
  update clientes set consultor_id = q.id, updated_at = now() where id = p_cliente;
  update rd_cartoes set etapa = n, ordem_max = greatest(ordem_max, rd_ordem(n)), recebido_em = now(),
    dist_para = q.id, dist_por = auth.uid(), dist_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Entregue para ' || q.nome);
end $$;

-- reabrir volta para a etapa mais adiantada em que esteve
create or replace function public.rd_reabrir(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); n text;
begin
  if r.etapa <> 'declinado' then raise exception 'Só dá para reabrir quem declinou.'; end if;
  select case when consultor_id is null then 'novo' else replace((array['novo','distribuir','contato','estudo','negociacao','fechamento'])[least(r.ordem_max,6)], 'distribuir', 'contato') end
    into n from clientes where id = p_cliente;
  update rd_cartoes set etapa = n, motivo = null, fechado_em = null, retorno_em = null, mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Reaberto no RD');
end $$;

-- ---------- 5) documentos do cliente ----------
create table if not exists public.documentos (
  id          uuid primary key default gen_random_uuid(),
  cliente_id  uuid not null references public.clientes(id) on delete cascade,
  nome        text not null check (length(nome) between 1 and 200),
  tipo        text,
  tamanho     bigint not null default 0,
  caminho     text not null unique,
  enviado_por uuid not null default auth.uid() references public.perfis(id),
  criado_em   timestamptz not null default now(),
  check (caminho like cliente_id::text || '/%')
);
create index if not exists documentos_cliente_ix on public.documentos (cliente_id, criado_em desc);
-- apaga quem enviou, a ADM, o gestor e o Master
create or replace function public.apago_documento(quem uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.ativo() and (quem = auth.uid() or public.eh_adm()) $$;
alter table public.documentos enable row level security;
drop policy if exists documentos_ler on public.documentos;
create policy documentos_ler on public.documentos for select to authenticated using (public.vejo_cliente(cliente_id));
drop policy if exists documentos_por on public.documentos;
create policy documentos_por on public.documentos for insert to authenticated with check (public.vejo_cliente(cliente_id) and enviado_por = auth.uid());
drop policy if exists documentos_tirar on public.documentos;
create policy documentos_tirar on public.documentos for delete to authenticated using (public.vejo_cliente(cliente_id) and public.apago_documento(enviado_por));
revoke all on public.documentos from anon, authenticated;
grant select, insert, delete on public.documentos to authenticated;

create or replace function public.apos_documento() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then insert into eventos (cliente_id, tipo, descricao, autor) values (new.cliente_id, 'documento', 'Documento: ' || new.nome, auth.uid()); return new; end if;
  if exists (select 1 from clientes where id = old.cliente_id) then insert into eventos (cliente_id, tipo, descricao, autor) values (old.cliente_id, 'documento', 'Documento apagado: ' || old.nome, auth.uid()); end if;
  return old;
end $$;
drop trigger if exists ao_mexer_documento on public.documentos;
create trigger ao_mexer_documento after insert or delete on public.documentos for each row execute function public.apos_documento();

-- os arquivos ficam numa pasta fechada (bucket privado), uma subpasta por cliente
create or replace function public.vejo_pasta(nome text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.vejo_cliente(split_part(nome, '/', 1)::uuid); exception when invalid_text_representation then return false; end $$;
insert into storage.buckets (id, name, public, file_size_limit) values ('documentos', 'documentos', false, 20971520)
  on conflict (id) do update set public = false, file_size_limit = 20971520;
drop policy if exists tp_doc_ler on storage.objects;
create policy tp_doc_ler on storage.objects for select to authenticated using (bucket_id = 'documentos' and public.vejo_pasta(name));
drop policy if exists tp_doc_por on storage.objects;
create policy tp_doc_por on storage.objects for insert to authenticated with check (bucket_id = 'documentos' and public.vejo_pasta(name));
drop policy if exists tp_doc_tirar on storage.objects;
create policy tp_doc_tirar on storage.objects for delete to authenticated using (bucket_id = 'documentos' and public.vejo_pasta(name) and public.apago_documento(owner));

-- ---------- 6) ajustes da Administração: prazos e feriados ----------
create table if not exists public.ajustes (
  id boolean primary key default true check (id),
  urgente_horas smallint not null default 2 check (urgente_horas between 1 and 9),
  hoje_ate time not null default '17:00' check (hoje_ate between '10:00' and '18:00'),
  normal_dias smallint not null default 1 check (normal_dias between 1 and 10),
  feriados date[] not null default '{}' check (cardinality(feriados) <= 200),
  mudou_em timestamptz, mudou_por uuid references public.perfis(id)
);
insert into public.ajustes (id) values (true) on conflict do nothing;
alter table public.ajustes enable row level security;
drop policy if exists ajustes_ler on public.ajustes;
create policy ajustes_ler on public.ajustes for select to authenticated using (public.ativo());
revoke all on public.ajustes from anon, authenticated;
grant select on public.ajustes to authenticated;
create or replace function public.ajustes_salvar(p_urgente int, p_hoje time, p_normal int, p_feriados date[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.eh_area_adm() or public.sou_master()) then raise exception 'Só a Administração muda os prazos.'; end if;
  if p_urgente not between 1 and 9 or p_normal not between 1 and 10 or p_hoje not between '10:00' and '18:00' then raise exception 'Confira os prazos.'; end if;
  update ajustes set urgente_horas = p_urgente, hoje_ate = p_hoje, normal_dias = p_normal,
    feriados = coalesce((select array_agg(distinct d order by d) from unnest(p_feriados) d where d is not null), '{}'), mudou_em = now(), mudou_por = auth.uid() where id;
end $$;

create or replace function public.dia_util(d date) returns boolean language sql stable security definer set search_path = public as $$
  select extract(isodow from d) < 6 and not exists (select 1 from ajustes where d = any(feriados)) $$;
create or replace function public.biz_norm(t timestamptz) returns timestamptz language plpgsql stable set search_path = public as $$
declare l timestamp := t at time zone 'America/Sao_Paulo';
begin
  loop
    if public.dia_util(l::date) and l::time >= '09:00' and l::time < '18:00' then return l at time zone 'America/Sao_Paulo'; end if;
    if public.dia_util(l::date) and l::time < '09:00' then l := l::date + time '09:00'; else l := (l::date + 1) + time '09:00'; end if;
  end loop;
end $$;
create or replace function public.biz_add(t timestamptz, secs integer) returns timestamptz language plpgsql stable set search_path = public as $$
declare l timestamp; resto integer := greatest(coalesce(secs,0),0); fim timestamp; cabe integer;
begin
  l := t at time zone 'America/Sao_Paulo';
  if resto = 0 and public.dia_util(l::date) and l::time >= '09:00' and l::time <= '18:00' then return t; end if;
  l := public.biz_norm(t) at time zone 'America/Sao_Paulo';
  loop
    fim := l::date + time '18:00'; cabe := extract(epoch from (fim - l))::integer;
    if resto <= cabe then return (l + make_interval(secs => resto)) at time zone 'America/Sao_Paulo'; end if;
    resto := resto - cabe; l := public.biz_norm(fim at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  end loop;
end $$;
alter function public.biz_secs(timestamptz, timestamptz) stable;
create or replace function public.prazo_util(inicio timestamptz, urg text, pausa integer default 0) returns timestamptz language plpgsql stable security definer set search_path = public as $$
declare s timestamp := public.biz_norm(inicio) at time zone 'America/Sao_Paulo'; d date; base timestamptz; a public.ajustes; i int;
begin
  select * into a from ajustes where id;
  if urg = 'urgente' then base := public.biz_add(s at time zone 'America/Sao_Paulo', coalesce(a.urgente_horas,2) * 3600);
  elsif urg = 'hoje' then
    d := s::date;
    if s::time > coalesce(a.hoje_ate,'17:00') - interval '1 hour' then d := (public.biz_norm((d + time '18:00') at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')::date; end if;
    base := (d + coalesce(a.hoje_ate,'17:00')) at time zone 'America/Sao_Paulo';
  else
    d := s::date;
    for i in 1..coalesce(a.normal_dias,1) loop d := (public.biz_norm((d + time '18:00') at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')::date; end loop;
    base := (d + time '18:00') at time zone 'America/Sao_Paulo';
  end if;
  return public.biz_add(base, coalesce(pausa,0));
end $$;

-- pedido aberto não muda de prazo quando a regra muda: só se a urgência ou a pausa mudarem
create or replace function public.antes_prazo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.urgencia := coalesce(new.urgencia, 'normal'); new.pausada_em := null; new.pausa_seg := 0;
  else
    if new.pausada_em is distinct from old.pausada_em then
      if old.pausada_em is not null and new.pausada_em is null then new.pausa_seg := old.pausa_seg + public.biz_secs(old.pausada_em, now());
      elsif old.pausada_em is null and new.pausada_em is not null then new.pausada_em := now(); new.pausa_seg := old.pausa_seg;
      else new.pausada_em := old.pausada_em; new.pausa_seg := old.pausa_seg; end if;
    else new.pausa_seg := old.pausa_seg; end if;
    if new.status in ('feita','cancelada') and new.pausada_em is not null then new.pausa_seg := new.pausa_seg + public.biz_secs(new.pausada_em, now()); new.pausada_em := null; end if;
    if old.prazo is not null and new.urgencia = old.urgencia and new.pausa_seg = old.pausa_seg then new.prazo := old.prazo; new.alerta_em := old.alerta_em; return new; end if;
  end if;
  new.prazo := public.prazo_util(coalesce(new.criada_em, now()), new.urgencia, new.pausa_seg);
  new.alerta_em := public.alerta_util(new.prazo, new.urgencia);
  return new;
end $$;

-- o Master enxerga e cuida dos pedidos da ADM, qualquer que seja o perfil dele
create or replace function public.eh_area_adm() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('adm','select'), false) or public.sou_master() $$;

-- ---------- 7) permissões ----------
do $$ declare f text; begin
  foreach f in array array['rd_apos_envio()','rd_acerta_pulos()','apos_documento()','antes_prazo()'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['rd_etapa(uuid,text,text,text)','rd_retorno(uuid,timestamptz,text,text)','ajustes_salvar(int,time,int,date[])','vejo_pasta(text)','apago_documento(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
