-- =====================================================================
-- Ecossistema TP 2.5 · funil novo: Novos (Leads ou SDR), Ligação, Retorno, Negociação,
-- Follow-up, Documentação, Emissão, Implantação, Carteira e Declinado.
-- Requer 01 a 09. Pode rodar mais de uma vez. Quem ainda estiver na 2.4 continua trabalhando:
-- a coluna antiga (etapa) segue preenchida e as duas andam juntas.
-- =====================================================================

create or replace function public.rd_fase_ordem(f text) returns smallint language sql immutable as $$
  select (case f when 'leads' then 1 when 'sdr' then 1 when 'ligacao' then 2 when 'retorno' then 2 when 'followup' then 3 when 'negociacao' then 3
                 when 'documentacao' then 4 when 'emissao' then 5 when 'implantacao' then 6 when 'ganho' then 7 end)::smallint $$;
create or replace function public.rd_fase_nome(f text) returns text language sql immutable as $$
  select case f when 'leads' then 'Novos, Leads' when 'sdr' then 'Novos, SDR' when 'ligacao' then 'Ligação' when 'retorno' then 'Retorno' when 'followup' then 'Follow-up'
    when 'negociacao' then 'Negociação' when 'documentacao' then 'Documentação' when 'emissao' then 'Emissão' when 'implantacao' then 'Implantação' when 'ganho' then 'Carteira' when 'declinado' then 'Declinado' end $$;
-- fase nova para etapa antiga e o contrário
create or replace function public.rd_fase_para_etapa(f text) returns text language sql immutable as $$
  select case f when 'leads' then 'novo' when 'sdr' then 'novo' when 'ligacao' then 'contato' when 'retorno' then 'contato' when 'followup' then 'negociacao' when 'negociacao' then 'negociacao'
    when 'documentacao' then 'fechamento' when 'emissao' then 'fechamento' when 'implantacao' then 'fechamento' else f end $$;
create or replace function public.rd_etapa_para_fase(e text, com_sdr boolean, com_dono boolean) returns text language sql immutable as $$
  select case when e in ('novo','distribuir') then case when com_sdr then 'sdr' else 'leads' end
    when e = 'contato' then case when com_dono then 'negociacao' else 'ligacao' end
    when e in ('estudo','negociacao') then 'negociacao' when e = 'fechamento' then 'documentacao' else e end $$;

-- ---------- 1) onde cada cartão está ----------
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='rd_cartoes' and column_name='fase') then
    alter table public.rd_cartoes add column fase text, add column fase_max smallint;
    alter table public.rd_cartoes disable trigger user;
    update public.rd_cartoes r set
      fase = case when r.etapa = 'novo' and c.consultor_id is not null and r.criado_por = c.consultor_id then 'negociacao'
                  else public.rd_etapa_para_fase(r.etapa, r.sdr_id is not null, c.consultor_id is not null) end,
      fase_max = case when r.etapa = 'ganho' then 7 when r.ordem_max >= 6 then 4 when r.ordem_max >= 3 then 3 else 1 end
      from public.clientes c where c.id = r.cliente_id;
    update public.rd_cartoes set etapa = 'negociacao', ordem_max = greatest(ordem_max, 5), fase_max = 3 where fase = 'negociacao' and etapa = 'novo';
    alter table public.rd_cartoes enable trigger user;
    alter table public.rd_cartoes alter column fase set not null, alter column fase_max set not null, alter column fase_max set default 1;
    alter table public.rd_cartoes add constraint rd_fase_check check (fase in ('leads','sdr','ligacao','retorno','followup','negociacao','documentacao','emissao','implantacao','ganho','declinado'));
    create index rd_fase_ix on public.rd_cartoes (fase, retorno_em);
  end if;
end $$;

create or replace function public.rd_acerta_fase() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; dono uuid;
begin
  if tg_op = 'INSERT' then
    if new.fase is null then
      select consultor_id into dono from clientes where id = new.cliente_id;
      new.fase := rd_etapa_para_fase(new.etapa, new.sdr_id is not null, dono is not null);
    else new.etapa := rd_fase_para_etapa(new.fase); end if;
    new.fase_max := coalesce(rd_fase_ordem(new.fase), 1); new.ordem_max := greatest(new.ordem_max, coalesce(rd_ordem(new.etapa), 1::smallint));
    return new;
  end if;
  if new.fase is distinct from old.fase then new.etapa := rd_fase_para_etapa(new.fase);
  elsif new.etapa is distinct from old.etapa and new.etapa <> rd_fase_para_etapa(old.fase) then   -- veio de um programa antigo
    select consultor_id into dono from clientes where id = new.cliente_id;
    new.fase := rd_etapa_para_fase(new.etapa, new.sdr_id is not null, dono is not null);
  end if;
  if new.fase is distinct from old.fase then
    new.etapa_em := now(); new.fase_max := greatest(old.fase_max, coalesce(rd_fase_ordem(new.fase), 1::smallint)); new.ordem_max := greatest(new.ordem_max, coalesce(rd_ordem(new.etapa), 1::smallint));
    if 'declinado' not in (new.fase, old.fase) and rd_fase_ordem(new.fase) < rd_fase_ordem(old.fase) then   -- voltou: o que foi pulado dali em diante deixa de valer
      for k in select jsonb_object_keys(new.pulos) loop if rd_fase_ordem(k) >= rd_fase_ordem(new.fase) then new.pulos := new.pulos - k; end if; end loop;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rd_antes_mover on public.rd_cartoes;
drop trigger if exists rd_antes_fase on public.rd_cartoes;
create trigger rd_antes_fase before insert or update on public.rd_cartoes for each row execute function public.rd_acerta_fase();

-- SDR acompanha os que cadastrou até o gestor entregar para um consultor, em qualquer fase
create or replace function public.vejo_cliente(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_adm() or (public.ativo() and (
       exists (select 1 from clientes where id = cid and consultor_id = auth.uid())
    or exists (select 1 from rd_cartoes r join clientes c on c.id = r.cliente_id where r.cliente_id = cid and r.sdr_id = auth.uid() and c.consultor_id is null)))
$$;

-- ---------- 2) levar o cartão ----------
create or replace function public.rd_fase(p_cliente uuid, p_fase text, p_quando timestamptz default null, p_motivo text default null, p_detalhe text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); c public.clientes; m text := nullif(left(trim(coalesce(p_motivo,'')),80),''); d text := nullif(left(trim(coalesce(p_detalhe,'')),300),'');
        de smallint; para smallint := public.rd_fase_ordem(p_fase); puladas text[]; k text; adm boolean := public.eh_area_adm(); com boolean := public.rd_sou_comercial();
begin
  if r.fase = 'declinado' then raise exception 'Este cliente declinou. Reabra para mexer.'; end if;
  if para is null then raise exception 'Etapa inválida.'; end if;
  de := rd_fase_ordem(r.fase);
  if p_fase = r.fase and p_fase <> 'retorno' then return; end if;
  if 'ganho' in (p_fase, r.fase) and not adm then raise exception 'Só a Administração e o Master mexem na Carteira.'; end if;
  select * into c from clientes where id = p_cliente;
  if para >= 3 and c.consultor_id is null then raise exception 'Escolha o consultor antes de avançar.'; end if;
  if para >= 3 and not (com or (adm and de >= 4)) then raise exception 'Só o Comercial leva o cartão para esta etapa.'; end if;
  if p_fase = 'retorno' and (p_quando is null or p_quando < now() - interval '1 minute') then raise exception 'Escolha uma data de retorno no futuro.'; end if;
  puladas := array(select x from unnest(array['documentacao','emissao','implantacao']) x where rd_fase_ordem(x) > de and rd_fase_ordem(x) < para);
  if cardinality(puladas) > 0 then
    if m is null then raise exception 'Conte por que pulou a etapa.'; end if;
    if m = 'Outro' and d is null then raise exception 'Conte o motivo em poucas palavras.'; end if;
    foreach k in array puladas loop r.pulos := r.pulos || jsonb_build_object(k, jsonb_strip_nulls(jsonb_build_object('motivo', m, 'detalhe', d, 'em', now(), 'por', auth.uid()))); end loop;
    insert into eventos (cliente_id, tipo, descricao, autor, dados) values (p_cliente, 'pulo',
      'Pulou ' || (select string_agg(rd_fase_nome(x), ', ') from unnest(puladas) x) || '. Motivo: ' || m || coalesce(' (' || d || ')', ''), auth.uid(), jsonb_build_object('etapas', to_jsonb(puladas), 'motivo', m));
  end if;
  update rd_cartoes set fase = p_fase, pulos = r.pulos,
    retorno_em = case when p_fase = 'ganho' then null when p_quando is not null then p_quando when r.fase = 'retorno' or p_fase = 'ligacao' or retorno_em < now() then null else retorno_em end,
    fechado_em = case when p_fase = 'ganho' then now() end, mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  if p_fase <> r.fase then perform rd_evento(p_cliente, 'etapa', 'RD: ' || rd_fase_nome(p_fase)); end if;
  -- chegou na Implantação (ou passou por ela): a ADM recebe o pedido, uma vez só
  if p_fase in ('implantacao','ganho') and de < 6 and not exists (select 1 from tarefas where cliente_id = p_cliente and (titulo like 'Implantação: %' or titulo like 'Contrato assinado: %')) then
    insert into tarefas (cliente_id, tipo, titulo, texto, area_resp, status, criado_por)
    values (p_cliente, 'demanda', left('Implantação: ' || c.nome, 140),
            concat_ws(E'\n', 'Cliente ' || c.codigo || ' chegou na Implantação.', 'Vidas: ' || nullif(r.dados->>'vidas',''), 'Contato: ' || concat_ws(', ', c.contato, c.telefone, c.email)), 'adm', 'pendente', auth.uid());
  end if;
end $$;

-- marcar, remarcar, tirar ou dar como feito. Antes da Negociação, marcar data leva para Retorno
create or replace function public.rd_retorno(p_cliente uuid, p_quando timestamptz default null, p_texto text default null, p_tipo text default 'nota') returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente);
begin
  if r.fase in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  if p_quando is not null and p_quando < now() - interval '1 minute' then raise exception 'Escolha uma data de retorno no futuro.'; end if;
  update rd_cartoes set retorno_em = p_quando, mudou_em = now(), mudou_por = auth.uid(),
    fase = case when p_quando is not null and fase in ('leads','sdr','ligacao') then 'retorno' when p_quando is null and fase = 'retorno' then 'ligacao' else fase end where cliente_id = p_cliente;
  if nullif(trim(p_texto),'') is not null then perform rd_evento(p_cliente, case when p_tipo = 'ligacao' then 'ligacao' else 'nota' end, p_texto); end if;
end $$;

-- ---------- 3) cadastro: quem cadastra escolhe onde entra; consultor cai em Negociação ----------
create or replace function public.rd_cadastrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eu public.perfis; c public.clientes; dono uuid; f text := nullif(p->>'fase','');
  v_nome text := nullif(left(trim(coalesce(p->>'nome','')),160),'');
  v_doc text := regexp_replace(coalesce(p->>'cnpj',''),'\D','','g');
  v_email text := nullif(lower(trim(coalesce(p->>'email',''))),'');
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Sem acesso.'; end if;
  if v_nome is null then raise exception 'Preencha o nome da empresa ou da pessoa.'; end if;
  if v_doc <> '' and length(v_doc) not in (11,14) then raise exception 'Confira o CNPJ ou CPF: faltam ou sobram números.'; end if;
  if f is not null and f not in ('leads','sdr','negociacao') then raise exception 'Escolha onde o cliente entra.'; end if;
  if v_doc <> '' then select * into c from clientes where regexp_replace(coalesce(cnpj,''),'\D','','g') = v_doc limit 1; end if;
  if c.id is null and v_email is not null then select * into c from clientes where lower(email) = v_email order by created_at limit 1; end if;
  if c.id is not null then
    if not public.vejo_cliente(c.id) then raise exception 'Este cliente já está na TP com outra pessoa. Fale com o gestor.'; end if;
    if exists (select 1 from rd_cartoes where cliente_id = c.id) then return jsonb_build_object('cliente_id', c.id, 'existe', true); end if;
    if public.rd_dia_a_dia(c.id) then raise exception 'Já é cliente TP e está no dia a dia. Ele não entra no RD.'; end if;
  end if;
  dono := c.consultor_id;
  if dono is null and eu.papel = 'consultor' then dono := eu.id;
  elsif dono is null and public.pode_distribuir() and nullif(p->>'consultor_id','') is not null then
    select id into dono from perfis where id = (p->>'consultor_id')::uuid and ativo and papel in ('consultor','gestor');
    if dono is null then raise exception 'Escolha um consultor ativo.'; end if;
  end if;
  f := coalesce(f, case when eu.papel = 'sdr' then 'sdr' when dono is not null then 'negociacao' else 'leads' end);
  if f = 'negociacao' and dono is null then raise exception 'Para entrar em Negociação, escolha quem vai atender.'; end if;
  if c.id is null then
    insert into clientes (nome, contato, cnpj, email, telefone, criado_por)
    values (v_nome, nullif(left(trim(coalesce(p->>'contato','')),120),''), nullif(left(trim(coalesce(p->>'cnpj','')),20),''), v_email,
            nullif(left(trim(coalesce(p->>'telefone','')),30),''), eu.id) returning * into c;
    perform rd_evento(c.id, 'cadastro', 'Cliente cadastrado · ' || c.codigo);
  end if;
  if dono is distinct from c.consultor_id then update clientes set consultor_id = dono, updated_at = now() where id = c.id; end if;
  insert into rd_cartoes (cliente_id, fase, dados, sdr_id, criado_por, recebido_em, mudou_por, dist_para, dist_por, dist_em)
  values (c.id, f, rd_limpa(p), case when eu.papel = 'sdr' then eu.id end, eu.id, case when dono is not null then now() end, eu.id,
          case when dono <> eu.id then dono end, case when dono <> eu.id then eu.id end, case when dono <> eu.id then now() end);
  return jsonb_build_object('cliente_id', c.id, 'codigo', c.codigo, 'existe', false);
end $$;

create or replace function public.rd_distribuir(p_cliente uuid, p_consultor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); q public.perfis;
begin
  if not public.pode_distribuir() then raise exception 'Só o gestor distribui clientes.'; end if;
  if r.fase in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  select * into q from perfis where id = p_consultor and ativo and papel in ('consultor','gestor');
  if q.id is null then raise exception 'Escolha um consultor ativo.'; end if;
  update clientes set consultor_id = q.id, updated_at = now() where id = p_cliente;
  update rd_cartoes set recebido_em = now(), dist_para = q.id, dist_por = auth.uid(), dist_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Entregue para ' || q.nome);
end $$;

create or replace function public.rd_reabrir(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); dono uuid;
begin
  if r.fase <> 'declinado' then raise exception 'Só dá para reabrir quem declinou.'; end if;
  select consultor_id into dono from clientes where id = p_cliente;
  update rd_cartoes set fase = case when dono is not null and fase_max >= 3 then 'negociacao' when fase_max = 2 then 'ligacao' when sdr_id is not null then 'sdr' else 'leads' end,
    motivo = null, fechado_em = null, retorno_em = null, mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Reaberto no RD');
end $$;

-- ---------- 4) valor mensal no cartão ----------
create or replace function public.rd_limpa(p jsonb) returns jsonb language plpgsql immutable as $$
declare o jsonb := '{}'; k text;
begin
  foreach k in array array['tipo','vidas','plano_hoje','custo_hoje','reajuste','decisor','incomodo','origem','indicador','validade','vigencia','reuniao','numero','valor'] loop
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
-- e-mail com proposta nova atualiza o valor; a etapa continua só na mão de quem atende
create or replace function public.rd_apos_envio() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb; n jsonb;
begin
  select dados into a from rd_cartoes where cliente_id = new.cliente_id and fase not in ('ganho','declinado') for update;
  if not found then return new; end if;
  n := public.rd_junta(a, public.rd_do_email(new.modelo, new.dados));
  if nullif(n->'proposta'->>'vl','') is not null and n->'proposta'->>'vl' is distinct from a->'proposta'->>'vl' then n := n - 'valor'; end if;
  update rd_cartoes set feitos = case when new.modelo = any(public.rd_passos()) then feitos || jsonb_build_object(new.modelo, now()) else feitos end,
    pulos = pulos - new.modelo, dados = n, mudou_em = now(), mudou_por = new.enviado_por where cliente_id = new.cliente_id;
  return new;
end $$;

-- ---------- 5) permissões ----------
do $$ begin
  revoke all on function public.rd_acerta_fase() from public, anon, authenticated;
  revoke all on function public.rd_fase(uuid,text,timestamptz,text,text) from public, anon;
  grant execute on function public.rd_fase(uuid,text,timestamptz,text,text) to authenticated;
end $$;
notify pgrst, 'reload schema';
