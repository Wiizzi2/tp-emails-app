-- =====================================================================
-- Ecossistema TP 2.0 · RD (do cadastro ao contrato), na mesma base do E-mails
-- Requer 01 a 04 (o 05 e o 06 são recomendados). Pode rodar mais de uma vez.
-- Todas as regras valem aqui, não só na tela.
-- =====================================================================

-- ---------- 1) pessoas: perfil SDR e marca de Master ----------
alter table public.equipe drop constraint if exists equipe_papel_check;
alter table public.equipe add constraint equipe_papel_check check (papel in ('consultor','adm','select','gestor','sdr'));
alter table public.equipe add column if not exists master boolean not null default false;
alter table public.perfis add column if not exists master boolean not null default false;

create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.equipe;
begin
  select * into e from public.equipe where email = lower(new.email);
  insert into public.perfis (id, email, nome, membro, area, papel, ativo, master)
  values (new.id, lower(new.email), coalesce(e.nome, new.email), e.membro,
          coalesce(e.area,'com'), coalesce(e.papel,'consultor'), coalesce(e.ativo,false), coalesce(e.master,false))
  on conflict (id) do nothing;
  return new;
end $$;
create or replace function public.sincronizar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.perfis set nome = new.nome, membro = new.membro, area = new.area,
         papel = new.papel, ativo = new.ativo, master = new.master
   where email = new.email;
  return new;
end $$;

create or replace function public.sou_master() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select master and ativo from public.perfis where id = auth.uid()), false)
$$;
-- vê todos os clientes: ADM, TP Select, gestor e Master
create or replace function public.eh_adm() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('adm','select','gestor'), false) or public.sou_master()
$$;
create or replace function public.pode_distribuir() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() = 'gestor', false) or public.sou_master()
$$;

-- ---------- 2) cartões ----------
create table if not exists public.rd_cartoes (
  cliente_id  uuid primary key references public.clientes(id) on delete cascade,
  etapa       text not null default 'novo'
              check (etapa in ('novo','distribuir','contato','estudo','negociacao','fechamento','ganho','declinado')),
  ordem_max   smallint not null default 1,         -- até onde já chegou (analítico)
  retorno_em  timestamptz,
  motivo      text,                                -- por que declinou
  dados       jsonb not null default '{}',         -- o que pesa na negociação + opcionais
  sdr_id      uuid references public.perfis(id) on delete set null,
  criado_por  uuid references public.perfis(id) on delete set null,
  entrou_em   timestamptz not null default now(),
  recebido_em timestamptz,                         -- quando chegou ao consultor atual
  fechado_em  timestamptz,
  mudou_em    timestamptz not null default now(),
  mudou_por   uuid references public.perfis(id) on delete set null,
  dist_para   uuid references public.perfis(id) on delete set null,
  dist_por    uuid references public.perfis(id) on delete set null,
  dist_em     timestamptz
);
create index if not exists rd_etapa_ix on public.rd_cartoes (etapa, retorno_em);
create index if not exists rd_fechado_ix on public.rd_cartoes (fechado_em);

create or replace function public.rd_ordem(e text) returns smallint language sql immutable as $$
  select array_position(array['novo','distribuir','contato','estudo','negociacao','fechamento','ganho'], e)::smallint
$$;
-- data de retorno sugerida: 18:00 de um dia útil (a pessoa pode trocar)
create or replace function public.rd_prazo(e text, t timestamptz default now()) returns timestamptz
language plpgsql stable as $$
declare l timestamp := t at time zone 'America/Sao_Paulo'; d date := l::date;
        dias int := case when e in ('novo','distribuir') then 0 when e = 'negociacao' then 2 else 1 end;
begin
  if dias = 0 and (extract(isodow from d) > 5 or l::time >= '16:00') then dias := 1; end if;
  while dias > 0 loop d := d + 1; if extract(isodow from d) < 6 then dias := dias - 1; end if; end loop;
  return (d + time '18:00') at time zone 'America/Sao_Paulo';
end $$;

-- consultor: os dele. SDR: os que cadastrou, até distribuir.
create or replace function public.vejo_cliente(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_adm() or (public.ativo() and (
       exists (select 1 from clientes where id = cid and consultor_id = auth.uid())
    or exists (select 1 from rd_cartoes r join clientes c on c.id = r.cliente_id
                where r.cliente_id = cid and r.sdr_id = auth.uid() and c.consultor_id is null
                  and r.etapa in ('novo','distribuir','declinado'))))
$$;

alter table public.rd_cartoes enable row level security;
drop policy if exists rd_ler on public.rd_cartoes;
create policy rd_ler on public.rd_cartoes for select to authenticated using (public.vejo_cliente(cliente_id));
revoke all on public.rd_cartoes from anon, authenticated;
grant select on public.rd_cartoes to authenticated;       -- escrever, só pelas funções abaixo

-- ninguém troca o dono do cliente direto na tabela
drop policy if exists clientes_editar on public.clientes;
revoke update on public.clientes from authenticated;

-- ---------- 3) proteções no que o E-mails já faz ----------
create or replace function public.antes_envio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.vejo_cliente(new.cliente_id) then
    raise exception 'Este cliente já está com outra pessoa da equipe. Fale com o gestor.';
  end if;
  return new;
end $$;
drop trigger if exists antes_registrar_envio on public.envios;
create trigger antes_registrar_envio before insert on public.envios for each row execute function public.antes_envio();

create or replace function public.antes_dono() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.consultor_id is distinct from old.consultor_id and not public.pode_distribuir()
     and exists (select 1 from rd_cartoes where cliente_id = old.id and etapa in ('novo','distribuir')) then
    raise exception 'Este cliente ainda vai ser distribuído pelo gestor.';
  end if;
  return new;
end $$;
drop trigger if exists antes_mudar_dono on public.clientes;
create trigger antes_mudar_dono before update on public.clientes for each row execute function public.antes_dono();

-- ---------- 4) e-mail copiado move o cartão ----------
create or replace function public.rd_etapa_do_email(m text) returns text language sql immutable as $$
  select case m when 'primeiro' then 'estudo' when 'cotacao' then 'negociacao' when 'planoacao' then 'negociacao'
                when 'pedido' then 'fechamento' when 'efetivacao' then 'ganho' when 'repasse' then 'ganho' end
$$;
create or replace function public.rd_dia_a_dia(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from clientes where id = cid and etapa in ('contrato','implantacao','boleto','tp_select','ativo'))
      or exists (select 1 from envios where cliente_id = cid and modelo in ('efetivacao','repasse','boleto','posvenda','movimentacao','reembolso','reajuste'))
$$;
create or replace function public.rd_apos_envio() returns trigger
language plpgsql security definer set search_path = public as $$
declare alvo text := public.rd_etapa_do_email(new.modelo); r public.rd_cartoes; vende boolean;
begin
  if alvo is null then return new; end if;
  select papel in ('consultor','gestor') into vende from perfis where id = new.enviado_por;
  select * into r from rd_cartoes where cliente_id = new.cliente_id for update;
  if r.cliente_id is null then
    if alvo = 'ganho' or public.rd_dia_a_dia(new.cliente_id) then return new; end if;   -- dia a dia não entra
    insert into rd_cartoes (cliente_id, etapa, criado_por) values (new.cliente_id, 'contato', new.enviado_por) returning * into r;
  end if;
  if r.etapa in ('ganho','declinado') then return new; end if;
  if vende then   -- gestor que atende fica com o cliente; consultor já fica pelo registrar_envio
    update clientes set consultor_id = new.enviado_por where id = new.cliente_id and consultor_id is null;
  end if;
  update rd_cartoes set
    etapa      = case when rd_ordem(alvo) > rd_ordem(etapa) then alvo else etapa end,
    ordem_max  = greatest(ordem_max, rd_ordem(alvo)),
    retorno_em = case when alvo = 'ganho' then null
                      when rd_ordem(alvo) > rd_ordem(etapa) then rd_prazo(alvo)
                      when retorno_em is null or retorno_em < now() then rd_prazo(etapa) else retorno_em end,
    fechado_em = case when alvo = 'ganho' then now() else fechado_em end,
    recebido_em = coalesce(recebido_em, now()),
    mudou_em = now(), mudou_por = new.enviado_por
  where cliente_id = new.cliente_id;
  return new;
end $$;
drop trigger if exists rd_ao_registrar_envio on public.envios;
create trigger rd_ao_registrar_envio after insert on public.envios for each row execute function public.rd_apos_envio();

-- ---------- 5) o que a tela pode fazer ----------
create or replace function public.rd_pegar(cid uuid) returns public.rd_cartoes
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  if not public.vejo_cliente(cid) then raise exception 'Este cliente não está com você.'; end if;
  select * into r from rd_cartoes where cliente_id = cid for update;
  if r.cliente_id is null then raise exception 'Este cliente não está no RD.'; end if;
  return r;
end $$;
create or replace function public.rd_evento(cid uuid, t text, d text) returns void
language sql security definer set search_path = public as $$
  insert into eventos (cliente_id, tipo, descricao, autor) values (cid, t, left(d, 2000), auth.uid())
$$;
create or replace function public.rd_nome(e text) returns text language sql immutable as $$
  select case e when 'novo' then 'Novos' when 'distribuir' then 'Distribuir' when 'contato' then '1º contato' when 'estudo' then 'Estudo'
    when 'negociacao' then 'Negociação' when 'fechamento' then 'Fechamento' when 'ganho' then 'Ganho' when 'declinado' then 'Declinados' end
$$;
create or replace function public.rd_limpa(p jsonb) returns jsonb
language plpgsql immutable as $$
declare o jsonb := '{}'; k text; v text;
begin
  foreach k in array array['tipo','vidas','plano_hoje','custo_hoje','reajuste','decisor','incomodo'] loop
    if p ? k then o := o || jsonb_build_object(k, left(trim(coalesce(p->>k,'')), 200)); end if;
  end loop;
  if jsonb_typeof(p->'opc') = 'object' then
    o := o || jsonb_build_object('opc', (select coalesce(jsonb_object_agg(left(e.key,40), left(coalesce(e.value,''),300)), '{}') from jsonb_each_text(p->'opc') e));
  end if;
  return o;
end $$;

create or replace function public.rd_cadastrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eu public.perfis; c public.clientes; e text; dono uuid;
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
  e := case when dono is not null then 'contato' when eu.papel = 'sdr' then 'novo' else 'distribuir' end;
  if dono is distinct from c.consultor_id then update clientes set consultor_id = dono, updated_at = now() where id = c.id; end if;
  insert into rd_cartoes (cliente_id, etapa, ordem_max, retorno_em, dados, sdr_id, criado_por, recebido_em, mudou_por, dist_para, dist_por, dist_em)
  values (c.id, e, rd_ordem(e), rd_prazo(e), rd_limpa(p), case when eu.papel = 'sdr' then eu.id end, eu.id,
          case when dono is not null then now() end, eu.id,
          case when dono <> eu.id then dono end, case when dono <> eu.id then eu.id end, case when dono <> eu.id then now() end);
  return jsonb_build_object('cliente_id', c.id, 'codigo', c.codigo, 'existe', false);
end $$;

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
    if rd_ordem(n) < 3 and rd_ordem(r.etapa) >= 3 then raise exception 'Para trocar o consultor, use Trocar consultor.'; end if;
  end if;
  update rd_cartoes set etapa = n, ordem_max = greatest(ordem_max, rd_ordem(n)),
    retorno_em = coalesce(p_retorno, case when n <> r.etapa then rd_prazo(n) else retorno_em end),
    mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  if nullif(trim(p_texto),'') is not null then perform rd_evento(p_cliente, case when p_tipo = 'ligacao' then 'ligacao' else 'nota' end, p_texto); end if;
  if n <> r.etapa then perform rd_evento(p_cliente, 'etapa', 'RD: ' || rd_nome(n)); end if;
end $$;

create or replace function public.rd_distribuir(p_cliente uuid, p_consultor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); q public.perfis; n text;
begin
  if not public.pode_distribuir() then raise exception 'Só o gestor distribui clientes.'; end if;
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  select * into q from perfis where id = p_consultor and ativo and papel in ('consultor','gestor');
  if q.id is null then raise exception 'Escolha um consultor ativo.'; end if;
  n := case when rd_ordem(r.etapa) < 3 then 'contato' else r.etapa end;
  update clientes set consultor_id = q.id, updated_at = now() where id = p_cliente;
  update rd_cartoes set etapa = n, ordem_max = greatest(ordem_max, rd_ordem(n)), recebido_em = now(),
    retorno_em = case when n <> r.etapa then rd_prazo(n) else retorno_em end,
    dist_para = q.id, dist_por = auth.uid(), dist_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Entregue para ' || q.nome);
end $$;

create or replace function public.rd_declinar(p_cliente uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); m text := nullif(left(trim(coalesce(p_motivo,'')),80),'');
begin
  if m is null then raise exception 'Escolha o motivo.'; end if;
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD.'; end if;
  update rd_cartoes set etapa = 'declinado', motivo = m, retorno_em = null, fechado_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Declinou: ' || m);
end $$;

create or replace function public.rd_reabrir(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); n text;
begin
  if r.etapa <> 'declinado' then raise exception 'Só dá para reabrir quem declinou.'; end if;
  select case when consultor_id is not null then 'contato' when r.sdr_id is not null then 'novo' else 'distribuir' end into n from clientes where id = p_cliente;
  update rd_cartoes set etapa = n, motivo = null, fechado_em = null, retorno_em = rd_prazo(n), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Reaberto no RD');
end $$;

-- contrato assinado: sai do RD e abre a demanda para a ADM
create or replace function public.rd_ganhar(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); c public.clientes;
begin
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD.'; end if;
  if rd_ordem(r.etapa) < 3 then raise exception 'Escolha o consultor antes de fechar.'; end if;
  select * into c from clientes where id = p_cliente;
  update rd_cartoes set etapa = 'ganho', ordem_max = 7, retorno_em = null, fechado_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Contrato assinado');
  insert into tarefas (cliente_id, tipo, titulo, texto, area_resp, status, criado_por)
  values (p_cliente, 'demanda', left('Contrato assinado: ' || c.nome, 140),
          concat_ws(E'\n', 'Cliente ' || c.codigo || ' fechou pelo RD.', 'Vidas: ' || nullif(r.dados->>'vidas',''), 'Contato: ' || concat_ws(', ', c.contato, c.telefone, c.email)),
          'adm', 'pendente', auth.uid());
end $$;

create or replace function public.rd_salvar(p_cliente uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); v_doc text := regexp_replace(coalesce(p->>'cnpj',''),'\D','','g');
begin
  if p ? 'nome' and trim(coalesce(p->>'nome','')) = '' then raise exception 'Preencha o nome da empresa ou da pessoa.'; end if;
  if v_doc <> '' and length(v_doc) not in (11,14) then raise exception 'Confira o CNPJ ou CPF: faltam ou sobram números.'; end if;
  begin
    update clientes set
      nome     = case when p ? 'nome' then left(trim(p->>'nome'),160) else nome end,
      contato  = case when p ? 'contato' then nullif(left(trim(p->>'contato'),120),'') else contato end,
      cnpj     = case when p ? 'cnpj' then nullif(left(trim(p->>'cnpj'),20),'') else cnpj end,
      email    = case when p ? 'email' then nullif(lower(trim(p->>'email')),'') else email end,
      telefone = case when p ? 'telefone' then nullif(left(trim(p->>'telefone'),30),'') else telefone end,
      updated_at = now() where id = p_cliente;
  exception when unique_violation then raise exception 'Este CNPJ já é de outro cliente. Fale com o gestor.'; end;
  update rd_cartoes set dados = dados || rd_limpa(p), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
end $$;

create or replace function public.rd_excluir(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_master() then raise exception 'Só o Master exclui clientes.'; end if;
  perform rd_pegar(p_cliente);
  if public.rd_dia_a_dia(p_cliente) then raise exception 'Este cliente já está no dia a dia e não pode ser excluído por aqui.'; end if;
  delete from clientes where id = p_cliente;
end $$;

-- ---------- 6) pessoas e acessos (só Master) ----------
create or replace function public.rd_equipe() returns table (email text, nome text, membro text, area text, papel text, ativo boolean, master boolean, tem_login boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.sou_master() then raise exception 'Só o Master vê os acessos.'; end if;
  return query select e.email, e.nome, e.membro, e.area, e.papel, e.ativo, e.master, exists (select 1 from perfis p where p.email = e.email) from equipe e order by e.ativo desc, e.nome;
end $$;
create or replace function public.rd_equipe_salvar(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p->>'email',''))); v_papel text := p->>'papel'; v_nome text := nullif(trim(coalesce(p->>'nome','')),'');
        v_ativo boolean := coalesce((p->>'ativo')::boolean, true); v_master boolean := coalesce((p->>'master')::boolean, false);
begin
  if not public.sou_master() then raise exception 'Só o Master muda os acessos.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o e-mail.'; end if;
  if v_nome is null then raise exception 'Preencha o nome.'; end if;
  if v_papel is null or v_papel not in ('consultor','gestor','sdr','adm','select') then raise exception 'Escolha o perfil.'; end if;
  if v_email = (select email from perfis where id = auth.uid()) and not (v_ativo and v_master) then raise exception 'Você não pode tirar o seu próprio acesso Master.'; end if;
  insert into equipe (email, nome, membro, area, papel, ativo, master)
  values (v_email, v_nome, coalesce(nullif(p->>'membro',''), split_part(v_email,'@',1)), case when v_papel in ('adm','select') then 'adm' else 'com' end, v_papel, v_ativo, v_master)
  on conflict (email) do update set nome = excluded.nome, area = excluded.area, papel = excluded.papel, ativo = excluded.ativo, master = excluded.master;
end $$;

-- ---------- 7) permissões das funções ----------
do $$ declare f text; begin
  foreach f in array array['rd_pegar(uuid)','rd_evento(uuid,text,text)','rd_apos_envio()','antes_envio()','antes_dono()','rd_dia_a_dia(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['rd_cadastrar(jsonb)','rd_mover(uuid,text,timestamptz,text,text)','rd_distribuir(uuid,uuid)','rd_declinar(uuid,text)','rd_reabrir(uuid)','rd_ganhar(uuid)','rd_salvar(uuid,jsonb)','rd_excluir(uuid)','rd_equipe()','rd_equipe_salvar(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;

-- ---------- 8) quem já está em venda no E-mails entra no RD ----------
with v as (
  select e.cliente_id, max(public.rd_ordem(public.rd_etapa_do_email(e.modelo))) as o,
         (array_agg(e.enviado_por order by e.created_at desc) filter (where p.papel in ('consultor','gestor')))[1] as quem
    from public.envios e join public.perfis p on p.id = e.enviado_por
   where e.modelo in ('primeiro','cotacao','planoacao','pedido') and not public.rd_dia_a_dia(e.cliente_id)
     and not exists (select 1 from public.rd_cartoes r where r.cliente_id = e.cliente_id)
   group by 1),
d as (update public.clientes c set consultor_id = v.quem from v where c.id = v.cliente_id and c.consultor_id is null and v.quem is not null returning c.id)
insert into public.rd_cartoes (cliente_id, etapa, ordem_max, retorno_em, criado_por, entrou_em, recebido_em)
select c.id, (array['novo','distribuir','contato','estudo','negociacao','fechamento'])[v.o], v.o, public.rd_prazo((array['novo','distribuir','contato','estudo','negociacao','fechamento'])[v.o]), c.criado_por, c.created_at, c.created_at
  from v join public.clientes c on c.id = v.cliente_id
on conflict (cliente_id) do nothing;

-- ---------- 9) tempo real ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.rd_cartoes; exception when duplicate_object then null; end;
  end if;
end $$;
notify pgrst, 'reload schema';

-- ---------- 10) quem é Master ----------
-- Troque pelo e-mail de login de cada Master e rode (pode ser mais de um):
-- update public.equipe set master = true where email in ('seu-email@tpgestaodebeneficios.com.br');
