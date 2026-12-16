-- =====================================================================
-- Ecossistema TP 2.1 · RD e E-mails com uma trilha só
-- Requer o 07_rd.sql. Pode rodar mais de uma vez.
-- Passos: Primeiro contato › Estudo › Plano de Ação › Pedido › Repasse.
-- Cada passo fica FEITO (o e-mail saiu) ou PULADO (com o motivo).
-- =====================================================================
alter table public.rd_cartoes add column if not exists feitos jsonb not null default '{}';
alter table public.rd_cartoes add column if not exists pulos  jsonb not null default '{}';

create or replace function public.rd_passos() returns text[] language sql immutable as $$
  select array['primeiro','cotacao','planoacao','pedido','repasse'] $$;
create or replace function public.rd_passo_nome(m text) returns text language sql immutable as $$
  select case m when 'primeiro' then 'Primeiro contato' when 'cotacao' then 'Estudo Personalizado' when 'planoacao' then 'Plano de Ação'
                when 'pedido' then 'Pedido para assinatura' when 'repasse' then 'Repasse de implantação' end $$;
create or replace function public.rd_sou_comercial() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('consultor','gestor'), false) or public.sou_master() $$;

-- ---------- o que o cartão guarda (uma informação, um lugar) ----------
create or replace function public.rd_opcao(o jsonb) returns jsonb language sql immutable as $$
  select jsonb_strip_nulls(jsonb_build_object('op', nullif(left(trim(coalesce(o->>'op','')),60),''), 'pl', nullif(left(trim(coalesce(o->>'pl','')),120),''),
    'ac', nullif(left(coalesce(o->>'ac',''),40),''), 'co', nullif(left(coalesce(o->>'co',''),60),''), 'vl', nullif(left(trim(coalesce(o->>'vl','')),30),''))) $$;
create or replace function public.rd_limpa(p jsonb) returns jsonb language plpgsql immutable as $$
declare o jsonb := '{}'; k text;
begin
  foreach k in array array['tipo','vidas','plano_hoje','custo_hoje','reajuste','decisor','incomodo','origem','indicador','validade','vigencia','reuniao','numero'] loop
    if p ? k then o := o || jsonb_build_object(k, left(trim(coalesce(p->>k,'')), 200)); end if;
  end loop;
  if jsonb_typeof(p->'opc') = 'object' then
    o := o || jsonb_build_object('opc', (select coalesce(jsonb_object_agg(left(e.key,40), left(coalesce(e.value,''),300)), '{}') from jsonb_each_text(p->'opc') e));
  end if;
  if jsonb_typeof(p->'proposta') = 'object' then o := o || jsonb_build_object('proposta', public.rd_opcao(p->'proposta')); end if;
  if jsonb_typeof(p->'opcoes') = 'array' then
    o := o || jsonb_build_object('opcoes', (select coalesce(jsonb_agg(public.rd_opcao(x.v) order by x.n), '[]') from jsonb_array_elements(p->'opcoes') with ordinality x(v,n) where x.n <= 8 and jsonb_typeof(x.v) = 'object'));
  end if;
  return o;
end $$;

-- o que cada e-mail ensina ao cartão (só o que veio preenchido)
create or replace function public.rd_do_email(m text, d jsonb) returns jsonb language plpgsql immutable as $$
declare o jsonb := '{}'; i int; x jsonb;
begin
  if nullif(d->>'vidas','') is not null then o := o || jsonb_build_object('vidas', d->>'vidas'); end if;
  if m in ('primeiro','cotacao','pedido') then
    if nullif(d->>'opAtual','') is not null then o := o || jsonb_build_object('plano_hoje', d->>'opAtual'); end if;
    if nullif(d->>'atual','') is not null then o := o || jsonb_build_object('custo_hoje', d->>'atual'); end if;
  end if;
  if m = 'primeiro' then
    o := o || jsonb_strip_nulls(jsonb_build_object('origem', nullif(d->>'origem',''), 'indicador', nullif(d->>'indicador','')));
  elsif m = 'cotacao' and jsonb_typeof(d->'opts') = 'array' then
    i := case when coalesce(d->>'dest','') ~ '^\d+$' then (d->>'dest')::int else 0 end;
    o := o || jsonb_build_object('opcoes', d->'opts');
    x := d->'opts'->i; if jsonb_typeof(x) = 'object' then o := o || jsonb_build_object('proposta', x); end if;
    if nullif(d->>'validade','') is not null then o := o || jsonb_build_object('validade', d->>'validade'); end if;
  elsif m in ('planoacao','pedido','repasse') then
    x := jsonb_strip_nulls(jsonb_build_object('op', nullif(d->>'op',''), 'pl', nullif(d->>'plano',''), 'ac', nullif(d->>'ac',''), 'co', nullif(d->>'co',''), 'vl', nullif(d->>'valor','')));
    if x <> '{}' then o := o || jsonb_build_object('proposta', x); end if;
    o := o || jsonb_strip_nulls(jsonb_build_object('vigencia', nullif(d->>'vig',''), 'reuniao', nullif(d->>'reuniao',''), 'numero', nullif(d->>'prop',''), 'validade', case when m = 'planoacao' then nullif(d->>'validade','') end));
  end if;
  return public.rd_limpa(o);
end $$;
-- junta sem perder: a proposta é completada campo a campo
create or replace function public.rd_junta(a jsonb, b jsonb) returns jsonb language sql immutable as $$
  select a || b || case when b ? 'proposta' then jsonb_build_object('proposta', coalesce(a->'proposta','{}') || (b->'proposta')) else '{}' end $$;

-- passos anteriores que não têm e-mail nem motivo
create or replace function public.rd_faltam(r public.rd_cartoes, ate text) returns text[] language sql immutable as $$
  select coalesce(array_agg(p.m order by p.n), '{}') from unnest(public.rd_passos()) with ordinality p(m,n)
   where p.n <= array_position(public.rd_passos(), ate) and not r.feitos ? p.m
     and (not r.pulos ? p.m or r.pulos->p.m->>'motivo' = 'Não informado') $$;
create or replace function public.rd_marca_pulos(atual jsonb, passos text[], motivo text, detalhe text, quem uuid) returns jsonb language sql stable as $$
  select atual || coalesce((select jsonb_object_agg(x, jsonb_strip_nulls(jsonb_build_object('motivo', motivo, 'detalhe', detalhe, 'em', now(), 'por', quem))) from unnest(passos) x), '{}') $$;

-- ---------- e-mail copiado ----------
create or replace function public.rd_apos_envio() returns trigger
language plpgsql security definer set search_path = public as $$
declare alvo text := public.rd_etapa_do_email(new.modelo); r public.rd_cartoes; vende boolean; falta text[]; n smallint := array_position(public.rd_passos(), new.modelo);
begin
  if alvo is null then return new; end if;
  select papel in ('consultor','gestor') into vende from perfis where id = new.enviado_por;
  select * into r from rd_cartoes where cliente_id = new.cliente_id for update;
  if r.cliente_id is null then
    if alvo = 'ganho' or public.rd_dia_a_dia(new.cliente_id) then return new; end if;
    insert into rd_cartoes (cliente_id, etapa, criado_por) values (new.cliente_id, 'contato', new.enviado_por) returning * into r;
  end if;
  if r.etapa in ('ganho','declinado') then return new; end if;
  if vende then update clientes set consultor_id = new.enviado_por where id = new.cliente_id and consultor_id is null; end if;
  if n is not null then
    r.feitos := r.feitos || jsonb_build_object(new.modelo, now()); r.pulos := r.pulos - new.modelo;
    if vende and n > 1 then
      falta := public.rd_faltam(r, (public.rd_passos())[n - 1]);
      if cardinality(falta) > 0 then r.pulos := public.rd_marca_pulos(r.pulos, falta, 'Não informado', null, new.enviado_por); end if;
    end if;
  end if;
  update rd_cartoes set feitos = r.feitos, pulos = r.pulos, dados = public.rd_junta(dados, public.rd_do_email(new.modelo, new.dados)),
    etapa      = case when rd_ordem(alvo) > rd_ordem(etapa) then alvo else etapa end,
    ordem_max  = greatest(ordem_max, rd_ordem(alvo)),
    retorno_em = case when alvo = 'ganho' then null
                      when rd_ordem(alvo) > rd_ordem(etapa) then rd_prazo(alvo)
                      when retorno_em is null or retorno_em < now() then rd_prazo(etapa) else retorno_em end,
    fechado_em = case when alvo = 'ganho' then now() else fechado_em end,
    recebido_em = coalesce(recebido_em, now()), mudou_em = now(), mudou_por = new.enviado_por
  where cliente_id = new.cliente_id;
  return new;
end $$;

-- ---------- pular, com motivo (só Comercial) ----------
create or replace function public.rd_pular(p_cliente uuid, p_ate text, p_motivo text, p_detalhe text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); m text := nullif(left(trim(coalesce(p_motivo,'')),80),''); d text := nullif(left(trim(coalesce(p_detalhe,'')),300),'');
        alvo text := public.rd_etapa_do_email(p_ate); falta text[]; nomes text;
begin
  if not public.rd_sou_comercial() then raise exception 'Só o Comercial pula etapas.'; end if;
  if array_position(public.rd_passos(), p_ate) is null then raise exception 'Passo inválido.'; end if;
  if m is null or m = 'Não informado' then raise exception 'Escolha o motivo.'; end if;
  if m = 'Outro' and d is null then raise exception 'Conte o motivo em poucas palavras.'; end if;
  if r.etapa = 'declinado' then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  if rd_ordem(r.etapa) < 3 then raise exception 'Escolha o consultor antes de avançar.'; end if;
  falta := public.rd_faltam(r, p_ate);
  if cardinality(falta) = 0 then return; end if;
  select string_agg(public.rd_passo_nome(x), ', ') into nomes from unnest(falta) x;
  update rd_cartoes set pulos = public.rd_marca_pulos(pulos, falta, m, d, auth.uid()), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  insert into eventos (cliente_id, tipo, descricao, autor, dados)
  values (p_cliente, 'pulo', 'Sem e-mail: ' || nomes || '. Motivo: ' || m || coalesce(' (' || d || ')', ''), auth.uid(), jsonb_build_object('passos', to_jsonb(falta), 'motivo', m));
  if r.etapa <> 'ganho' and p_ate = 'repasse' then perform public.rd_ganhar(p_cliente);
  elsif r.etapa <> 'ganho' and rd_ordem(alvo) > rd_ordem(r.etapa) then
    update rd_cartoes set etapa = alvo, ordem_max = greatest(ordem_max, rd_ordem(alvo)), retorno_em = rd_prazo(alvo) where cliente_id = p_cliente;
    perform rd_evento(p_cliente, 'etapa', 'RD: ' || rd_nome(alvo));
  end if;
end $$;

-- mover: voltar desfaz os pulos; avançar sem e-mail deixa o motivo registrado
create or replace function public.rd_acerta_pulos() returns trigger language plpgsql security definer set search_path = public as $$
declare m text;
begin
  if new.etapa = old.etapa or new.etapa in ('declinado') or old.etapa in ('declinado') then return new; end if;
  if rd_ordem(new.etapa) < rd_ordem(old.etapa) then
    foreach m in array public.rd_passos() loop if rd_ordem(public.rd_etapa_do_email(m)) > rd_ordem(new.etapa) then new.pulos := new.pulos - m; end if; end loop;
  end if;
  return new;
end $$;
drop trigger if exists rd_antes_mover on public.rd_cartoes;
create trigger rd_antes_mover before update of etapa on public.rd_cartoes for each row execute function public.rd_acerta_pulos();

create or replace function public.rd_mover(p_cliente uuid, p_etapa text default null, p_retorno timestamptz default null, p_texto text default null, p_tipo text default 'nota')
returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); n text := coalesce(p_etapa, r.etapa); dono uuid; falta text[]; ult text;
begin
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  if n not in ('novo','distribuir','contato','estudo','negociacao','fechamento') then raise exception 'Etapa inválida.'; end if;
  if p_retorno is not null and p_retorno < now() - interval '1 minute' then raise exception 'Escolha uma data de retorno no futuro.'; end if;
  if n <> r.etapa then
    select consultor_id into dono from clientes where id = p_cliente;
    if rd_ordem(n) >= 3 and dono is null then raise exception 'Escolha o consultor antes de avançar.'; end if;
    if rd_ordem(n) < 3 and rd_ordem(r.etapa) >= 3 then raise exception 'Para trocar o consultor, use Trocar consultor.'; end if;
    if rd_ordem(n) > rd_ordem(r.etapa) and rd_ordem(n) > 3 then
      ult := case n when 'estudo' then 'primeiro' when 'negociacao' then 'cotacao' else 'pedido' end;
      falta := public.rd_faltam(r, ult);
      if cardinality(falta) > 0 then update rd_cartoes set pulos = public.rd_marca_pulos(pulos, falta, coalesce(nullif(left(trim(p_texto),80),''),'Não informado'), null, auth.uid()) where cliente_id = p_cliente; end if;
    end if;
  end if;
  update rd_cartoes set etapa = n, ordem_max = greatest(ordem_max, rd_ordem(n)),
    retorno_em = coalesce(p_retorno, case when n <> r.etapa then rd_prazo(n) else retorno_em end),
    mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  if nullif(trim(p_texto),'') is not null then perform rd_evento(p_cliente, case when p_tipo = 'ligacao' then 'ligacao' else 'nota' end, p_texto); end if;
  if n <> r.etapa then perform rd_evento(p_cliente, 'etapa', 'RD: ' || rd_nome(n)); end if;
end $$;

-- reabrir volta para onde a trilha parou, não para o começo
create or replace function public.rd_reabrir(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); n text; o smallint;
begin
  if r.etapa <> 'declinado' then raise exception 'Só dá para reabrir quem declinou.'; end if;
  select least(max(rd_ordem(public.rd_etapa_do_email(m))), 6::smallint) into o from unnest(public.rd_passos()) m where r.feitos ? m or r.pulos ? m;
  select case when consultor_id is not null then coalesce((array['novo','distribuir','contato','estudo','negociacao','fechamento'])[o], 'contato')
              when r.sdr_id is not null then 'novo' else 'distribuir' end into n from clientes where id = p_cliente;
  update rd_cartoes set etapa = n, motivo = null, fechado_em = null, retorno_em = rd_prazo(n), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Reaberto no RD');
end $$;

create or replace function public.rd_salvar(p_cliente uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); v_doc text := regexp_replace(coalesce(p->>'cnpj',''),'\D','','g');
begin
  if length(p::text) > 20000 then raise exception 'Texto grande demais.'; end if;
  if p ? 'nome' and trim(coalesce(p->>'nome','')) = '' then raise exception 'Preencha o nome da empresa ou da pessoa.'; end if;
  if v_doc <> '' and length(v_doc) not in (11,14) then raise exception 'Confira o CNPJ ou CPF: faltam ou sobram números.'; end if;
  begin
    if p ?| array['nome','contato','cnpj','email','telefone'] then
    update clientes set
      nome     = case when p ? 'nome' then left(trim(p->>'nome'),160) else nome end,
      contato  = case when p ? 'contato' then nullif(left(trim(p->>'contato'),120),'') else contato end,
      cnpj     = case when p ? 'cnpj' then nullif(left(trim(p->>'cnpj'),20),'') else cnpj end,
      email    = case when p ? 'email' then nullif(lower(trim(p->>'email')),'') else email end,
      telefone = case when p ? 'telefone' then nullif(left(trim(p->>'telefone'),30),'') else telefone end,
      updated_at = now() where id = p_cliente; end if;
  exception when unique_violation then raise exception 'Este CNPJ já é de outro cliente. Fale com o gestor.'; end;
  update rd_cartoes set dados = dados || rd_limpa(p), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
end $$;

-- ---------- cartões que já existem ----------
update public.rd_cartoes r set feitos = x.f from (
  select cliente_id, jsonb_object_agg(modelo, q) f from (select cliente_id, modelo, max(created_at) q from public.envios where modelo = any(public.rd_passos()) group by 1,2) y group by 1) x
 where x.cliente_id = r.cliente_id and r.feitos = '{}';
-- os dados dos e-mails antigos não entram no cartão: até a 2.0 os modelos vinham com valores de exemplo
update public.rd_cartoes r set pulos = public.rd_marca_pulos(r.pulos, f.l, 'Antes do RD', null, null)
  from (select cliente_id, array(select m from unnest(public.rd_passos()) m where rd_ordem(public.rd_etapa_do_email(m)) <= rd_ordem(c.etapa) and not (m = 'planoacao' and c.etapa = 'negociacao') and not c.feitos ? m and not c.pulos ? m) l
          from public.rd_cartoes c where c.etapa not in ('declinado','novo','distribuir')) f
 where f.cliente_id = r.cliente_id and cardinality(f.l) > 0;

do $$ declare f text; begin
  foreach f in array array['rd_apos_envio()','rd_acerta_pulos()'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['rd_pular(uuid,text,text,text)'] loop execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
