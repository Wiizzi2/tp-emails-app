-- =====================================================================
-- Ecossistema TP 2.16 · aba Clientes (Administração, TP Select, gestores e Master)
-- Requer 01 a 24. Pode rodar mais de uma vez. Não muda nenhum cliente, cartão, venda ou pagamento:
-- só cria uma tabela nova (vazia) para vidas, valor mensal e data de reajuste que a ADM corrigir à mão,
-- e as funções que leem a carteira. Consultor e SDR não veem nada daqui (a base recusa).
-- =====================================================================

-- ---------- 1) o que a ADM corrige à mão (vazio = vale o que já está na base) ----------
create table if not exists public.clientes_info (
  cliente_id     uuid primary key references public.clientes(id) on delete cascade,
  vidas          integer check (vidas is null or vidas between 0 and 100000),
  valor_mensal   numeric(12,2) check (valor_mensal is null or valor_mensal >= 0),
  reajuste_em    date,                          -- data do reajuste (o dia e o mês valem todo ano)
  mudou_em       timestamptz not null default now(),
  mudou_por      uuid references public.perfis(id) on delete set null
);
alter table public.clientes_info enable row level security;
revoke all on public.clientes_info from public, anon, authenticated;

-- ---------- 2) contas de apoio ----------
-- "R$ 1.234,56", "1234.56", "1.234" viram número; o que não for número vira nulo
create or replace function public.cli_reais(v text) returns numeric language plpgsql immutable set search_path = public as $$
declare x text := regexp_replace(coalesce(v,''), '[^0-9.,]', '', 'g');
begin
  if x = '' then return null; end if;
  if position(',' in x) > 0 then x := replace(replace(x, '.', ''), ',', '.');
  elsif x ~ '^\d{1,3}(\.\d{3})+$' then x := replace(x, '.', ''); end if;
  return round(x::numeric, 2);
exception when others then return null;
end $$;
-- "01/02/2027", "2027-02-01" viram data; o resto vira nulo
create or replace function public.cli_data(v text) returns date language plpgsql immutable set search_path = public as $$
declare t text := trim(coalesce(v,''));
begin
  if t ~ '^\d{1,2}/\d{1,2}/\d{4}$' then return to_date(t, 'DD/MM/YYYY');
  elsif t ~ '^\d{4}-\d{2}-\d{2}' then return left(t, 10)::date; end if;
  return null;
exception when others then return null;
end $$;
-- a próxima vez que o dia e o mês de "base" caem a partir de "hoje" (29/02 vira 28/02 nos outros anos)
create or replace function public.cli_aniv(base date, hoje date) returns date language plpgsql immutable set search_path = public as $$
declare y int := greatest(extract(year from hoje)::int, extract(year from base)::int); d date;
begin
  if base is null or hoje is null then return null; end if;
  loop
    d := make_date(y, extract(month from base)::int, 1);
    d := d + (least(extract(day from base)::int, extract(day from (d + interval '1 month - 1 day'))::int) - 1);
    exit when d >= hoje and d >= base;
    y := y + 1;
  end loop;
  return d;
end $$;
create or replace function public.cli_mes(m text) returns int language sql immutable as $$
  select array_position(array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'], lower(trim(coalesce(m,'')))) $$;

-- ---------- 3) uma linha por cliente, com tudo já decidido ----------
-- vidas: a ADM > as vidas cadastradas na implantação > o cartão do RD
-- valor mensal: a ADM > a venda concluída (não cancelada) > a soma das vidas > o cartão do RD
-- reajuste: a ADM > a vigência do contrato (cartão ganho) > o mês informado no RD
create or replace function public.cli_linhas() returns table (
  id uuid, codigo text, nome text, cnpj text, doc text, tipo text, operadora text, plano text,
  consultor_id uuid, consultor_nome text, consultor_membro text, fase text, retorno_em timestamptz, fechado_em timestamptz,
  situacao text, vidas int, vidas_fonte text, valor numeric, valor_fonte text, reajuste date, reajuste_fonte text, docs int)
language sql stable security definer set search_path = public as $$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date d),
  b as (select cliente_id, count(*)::int n, sum(valor) v from beneficiarios where ativo group by cliente_id),
  dc as (select cliente_id, count(*)::int n from documentos group by cliente_id),
  base as (
    select c.*, r.fase, r.retorno_em, r.fechado_em, coalesce(r.dados, '{}'::jsonb) dd, i.vidas i_vidas, i.valor_mensal i_valor, i.reajuste_em i_reaj,
           v.valor v_valor, v.cancelou_em v_cancel, (v.cliente_id is not null) tem_venda, b.n b_n, b.v b_v, dc.n d_n,
           regexp_replace(coalesce(c.cnpj,''), '\D', '', 'g') dig, p.nome p_nome, p.membro p_membro
      from clientes c left join rd_cartoes r on r.cliente_id = c.id left join clientes_info i on i.cliente_id = c.id
      left join vendas v on v.cliente_id = c.id left join b on b.cliente_id = c.id left join dc on dc.cliente_id = c.id
      left join perfis p on p.id = c.consultor_id),
  x as (
    select base.*, (select d from hoje) hj,
      case when dd->>'vidas' ~ '^\s*\d{1,6}\s*$' then trim(dd->>'vidas')::int end rd_vidas,
      public.cli_reais(coalesce(nullif(dd->>'valor',''), nullif(dd->'proposta'->>'vl',''),
        case when jsonb_typeof(dd->'opcoes') = 'array' and jsonb_array_length(dd->'opcoes') = 1 then dd->'opcoes'->0->>'vl' end)) rd_valor,
      case when fase = 'ganho' then public.cli_data(dd->>'vigencia') end rd_vig,
      public.cli_mes(dd->>'reajuste') rd_mes
    from base)
  select x.id, x.codigo, x.nome, x.cnpj, nullif(x.dig, ''),
    case when x.dd->>'tipo' = 'pf' or length(x.dig) = 11 then 'familia' else 'empresa' end,
    coalesce(nullif(trim(x.operadora), ''), nullif(trim(x.dd->'proposta'->>'op'), '')), coalesce(nullif(trim(x.plano), ''), nullif(trim(x.dd->'proposta'->>'pl'), '')),
    x.consultor_id, x.p_nome, x.p_membro, x.fase, x.retorno_em, x.fechado_em,
    case when x.tem_venda and x.v_cancel is not null then 'cancelado' when x.fase = 'declinado' then 'declinado'
         when x.fase is not null and x.fase <> 'ganho' then 'funil' else 'carteira' end,
    coalesce(x.i_vidas, nullif(x.b_n, 0), x.rd_vidas),
    case when x.i_vidas is not null then 'adm' when coalesce(x.b_n, 0) > 0 then 'vidas' when x.rd_vidas is not null then 'rd' end,
    coalesce(x.i_valor, case when x.v_cancel is null then x.v_valor end, nullif(x.b_v, 0), x.rd_valor),
    case when x.i_valor is not null then 'adm' when x.v_valor is not null and x.v_cancel is null then 'venda' when coalesce(x.b_v, 0) > 0 then 'vidas' when x.rd_valor is not null then 'rd' end,
    case when x.i_reaj is not null then public.cli_aniv(x.i_reaj, x.hj)
         when x.rd_vig is not null then public.cli_aniv((x.rd_vig + interval '1 year')::date, x.hj)
         when x.rd_mes is not null then public.cli_aniv(make_date(2000, x.rd_mes, 1), date_trunc('month', x.hj)::date) end,
    case when x.i_reaj is not null then 'adm' when x.rd_vig is not null then 'vigencia' when x.rd_mes is not null then 'mes' end,
    coalesce(x.d_n, 0)
  from x $$;
revoke all on function public.cli_linhas() from public, anon, authenticated;

-- ---------- 4) a lista da aba (só quem vê todos os clientes) ----------
create or replace function public.clientes_lista_painel() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_adm() then raise exception 'Só a Administração, o TP Select, os gestores e o Master veem esta aba.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'nome', l.nome, 'cnpj', l.cnpj, 'tipo', l.tipo, 'operadora', l.operadora, 'plano', l.plano,
      'consultor', case when l.consultor_id is not null then jsonb_build_object('id', l.consultor_id, 'nome', l.consultor_nome, 'membro', l.consultor_membro) end,
      'fase', l.fase, 'retorno_em', l.retorno_em, 'fechado_em', l.fechado_em, 'situacao', l.situacao, 'vidas', l.vidas, 'vidas_fonte', l.vidas_fonte,
      'valor', l.valor, 'valor_fonte', l.valor_fonte, 'reajuste', l.reajuste, 'reajuste_fonte', l.reajuste_fonte, 'docs', l.docs) order by l.nome)
    from public.cli_linhas() l), '[]'::jsonb);
end $$;

-- ---------- 5) o painel: a conta é feita aqui, só sobre a carteira (quem é cliente da TP hoje) ----------
create or replace function public.clientes_painel() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare hj date := (now() at time zone 'America/Sao_Paulo')::date; ini timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'; o jsonb;
begin
  if not public.eh_adm() then raise exception 'Só a Administração, o TP Select, os gestores e o Master veem esta aba.'; end if;
  with t as materialized (select * from public.cli_linhas()), k as (select * from t where situacao = 'carteira')
  select jsonb_build_object(
    'hoje', hj,
    'total', (select jsonb_build_object('clientes', count(*), 'cnpjs', count(distinct doc) filter (where length(doc) = 14), 'sem_doc', count(*) filter (where doc is null),
        'vidas', coalesce(sum(vidas), 0), 'com_vidas', count(vidas), 'valor', coalesce(sum(valor), 0), 'com_valor', count(valor),
        'familias', count(*) filter (where tipo = 'familia'), 'empresas', count(*) filter (where tipo = 'empresa')) from k),
    -- uma linha por operadora (o nome é juntado sem acento, maiúscula ou espaço); cnpjs = CNPJs diferentes
    'operadoras', coalesce((select jsonb_agg(jsonb_build_object('operadora', nm, 'cnpjs', cnpjs, 'clientes', n, 'vidas', vd, 'valor', vl) order by cnpjs desc, n desc, nm)
      from (select coalesce(min(operadora), '') nm, count(distinct doc) filter (where length(doc) = 14) cnpjs, count(*) n, coalesce(sum(vidas), 0) vd, coalesce(sum(valor), 0) vl
              from k group by lower(translate(regexp_replace(coalesce(operadora, ''), '\s', '', 'g'), 'ÁÀÂÃÉÊÍÓÔÕÚÜÇáàâãéêíóôõúüç', 'AAAAEEIOOOUUCaaaaeeiooouuc'))) g), '[]'::jsonb),
    'proximo', (select jsonb_build_object('id', id, 'nome', nome, 'codigo', codigo, 'tipo', tipo, 'data', reajuste, 'dias', greatest(reajuste - hj, 0), 'fonte', reajuste_fonte)
      from k where reajuste is not null order by reajuste, nome limit 1),
    'reajustes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'codigo', codigo, 'tipo', tipo, 'data', reajuste, 'dias', greatest(reajuste - hj, 0), 'fonte', reajuste_fonte) order by reajuste, nome)
      from (select * from k where reajuste is not null and reajuste <= hj + 90 order by reajuste, nome limit 8) r), '[]'::jsonb),
    'faixas', (select jsonb_build_object('d30', count(*) filter (where reajuste <= hj + 30), 'd60', count(*) filter (where reajuste > hj + 30 and reajuste <= hj + 60),
        'd90', count(*) filter (where reajuste > hj + 60 and reajuste <= hj + 90), 'sem', count(*) filter (where reajuste is null)) from k),
    'etapas', coalesce((select jsonb_object_agg(fase, n) from (select fase, count(*) n from t where situacao = 'funil' group by fase) e), '{}'::jsonb),
    'ganhos_mes', (select jsonb_build_object('clientes', count(*), 'valor', coalesce(sum(valor), 0)) from k where fase = 'ganho' and fechado_em >= ini),
    'sem_consultor', (select jsonb_build_object('carteira', count(*) filter (where situacao = 'carteira'), 'funil', count(*) filter (where situacao = 'funil')) from t where consultor_id is null)
  ) into o;
  return o;
end $$;

-- ---------- 6) a ADM corrige vidas, valor mensal, reajuste e operadora ----------
-- p: {vidas?, valor_mensal?, reajuste_em?, operadora?}. Chave presente e vazia apaga a correção.
create or replace function public.clientes_info_salvar(p_cliente uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare v int; vl numeric; d date; op text;
begin
  if not public.eh_adm() then raise exception 'Só a Administração, o TP Select, os gestores e o Master corrigem estes dados.'; end if;
  if not exists (select 1 from clientes where id = p_cliente) then raise exception 'Cliente não encontrado.'; end if;
  if p ? 'vidas' and nullif(trim(p->>'vidas'), '') is not null then
    if trim(p->>'vidas') !~ '^\d{1,6}$' then raise exception 'Vidas: só números.'; end if; v := trim(p->>'vidas')::int;
    if v > 100000 then raise exception 'Vidas: confira o número.'; end if;
  end if;
  if p ? 'valor_mensal' and nullif(trim(p->>'valor_mensal'), '') is not null then
    vl := public.cli_reais(p->>'valor_mensal'); if vl is null or vl < 0 or vl > 9999999999 then raise exception 'Valor mensal: confira o número.'; end if;
  end if;
  if p ? 'reajuste_em' and nullif(trim(p->>'reajuste_em'), '') is not null then
    d := public.cli_data(p->>'reajuste_em'); if d is null then raise exception 'Data do reajuste: use dia, mês e ano.'; end if;
  end if;
  insert into clientes_info as i (cliente_id, vidas, valor_mensal, reajuste_em, mudou_por) values (p_cliente, v, vl, d, auth.uid())
  on conflict (cliente_id) do update set
    vidas = case when p ? 'vidas' then excluded.vidas else i.vidas end,
    valor_mensal = case when p ? 'valor_mensal' then excluded.valor_mensal else i.valor_mensal end,
    reajuste_em = case when p ? 'reajuste_em' then excluded.reajuste_em else i.reajuste_em end,
    mudou_em = now(), mudou_por = auth.uid();
  if p ? 'operadora' then
    op := nullif(left(trim(coalesce(p->>'operadora', '')), 60), '');
    update clientes set operadora = op, updated_at = now() where id = p_cliente and operadora is distinct from op;
  end if;
  insert into eventos (cliente_id, tipo, descricao, autor) values (p_cliente, 'nota', 'Dados da carteira corrigidos na aba Clientes.', auth.uid());
  return (select to_jsonb(l) from public.cli_linhas() l where l.id = p_cliente);
end $$;

revoke all on function public.cli_reais(text), public.cli_data(text), public.cli_aniv(date, date), public.cli_mes(text) from public, anon;
revoke all on function public.clientes_lista_painel(), public.clientes_painel(), public.clientes_info_salvar(uuid, jsonb) from public, anon;
grant execute on function public.clientes_lista_painel(), public.clientes_painel(), public.clientes_info_salvar(uuid, jsonb) to authenticated;
