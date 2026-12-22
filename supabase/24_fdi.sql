-- =====================================================================
-- Ecossistema TP 2.14 · FDI: 10% do que o consultor recebe por venda fica na reserva e é pago no pagamento de dezembro
-- Requer 01 a 19 (não depende do discador, 20 a 23). Pode rodar mais de uma vez. Não mexe em pagamento já feito: só os pagamentos novos guardam o FDI.
-- Só vale para quem recebe pelas próprias vendas (alcance 'proprias' e variável 'percentual'). SDR e ADM não têm FDI.
-- A conta: (comissão da venda − parte das custas do advogado) × 10%, arredondado em centavos. Nunca negativo.
-- No pagamento, cada venda ganha um item {"t":"fdi","f":cliente,"a":ano,"v":-valor}. No último pagamento de dezembro
-- entra {"t":"fdiano","a":ano,"v":saldo}. O ano do FDI é o ano do fim do período em que a venda foi paga.
-- =====================================================================
alter table public.pag_regras add column if not exists fdi_pct numeric(5,2) not null default 10 check (fdi_pct between 0 and 50);

-- o que entrou e saiu da reserva. É preenchido sozinho a partir dos pagamentos feitos: ninguém escreve direto
create table if not exists public.fdi_mov (
  id bigserial primary key,
  pessoa uuid not null references public.pag_pessoas(id) on delete cascade,
  ini date not null,                                       -- o pagamento que guardou ou liberou
  ano smallint not null,
  tipo text not null check (tipo in ('retido','liberado')),
  cliente_id uuid references public.clientes(id) on delete set null,
  valor numeric(12,2) not null check (valor >= 0),
  em timestamptz not null
);
create index if not exists fdi_mov_pessoa on public.fdi_mov (pessoa, ano);
create index if not exists fdi_mov_pag on public.fdi_mov (pessoa, ini);

-- a pessoa do Pagar ligada a quem está usando, pelo e-mail de login
create or replace function public.fdi_eu() returns uuid language sql stable security definer set search_path = public as $$
  select x.id from pag_pessoas x join perfis f on lower(f.email) = lower(x.email) where f.id = auth.uid() limit 1 $$;
create or replace function public.fdi_tem(p public.pag_pessoas) returns boolean language sql immutable as $$
  select coalesce(p.alcance = 'proprias' and p.variavel = 'percentual', false) $$;

alter table public.fdi_mov enable row level security;
revoke all on public.fdi_mov from public, anon, authenticated;
grant select on public.fdi_mov to authenticated;
drop policy if exists fdi_ler on public.fdi_mov;
create policy fdi_ler on public.fdi_mov for select to authenticated using (public.ativo() and (public.sou_master() or pessoa = public.fdi_eu()));

create or replace function public.fdi_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then delete from fdi_mov where pessoa = old.pessoa and ini = old.ini; end if;
  if tg_op in ('INSERT','UPDATE') and new.pago_em is not null and jsonb_typeof(new.itens) = 'array' then
    insert into fdi_mov (pessoa, ini, ano, tipo, cliente_id, valor, em)
    select new.pessoa, new.ini, (i->>'a')::smallint, case when i->>'t' = 'fdi' then 'retido' else 'liberado' end,
      case when i->>'t' = 'fdi' then (select id from clientes where id = (i->>'f')::uuid) end, abs((i->>'v')::numeric), new.pago_em
    from jsonb_array_elements(new.itens) i where i->>'t' in ('fdi','fdiano');
  end if;
  return null;
end $$;
drop trigger if exists fdi_sync on public.pagamentos;
create trigger fdi_sync after insert or update or delete on public.pagamentos for each row execute function public.fdi_sync();
-- refaz a reserva com o que já está pago (antes da 2.14 não havia FDI: fica vazia)
delete from public.fdi_mov;
insert into public.fdi_mov (pessoa, ini, ano, tipo, cliente_id, valor, em)
select g.pessoa, g.ini, (i->>'a')::smallint, case when i->>'t' = 'fdi' then 'retido' else 'liberado' end,
  case when i->>'t' = 'fdi' then (select id from clientes where id = (i->>'f')::uuid) end, abs((i->>'v')::numeric), g.pago_em
from public.pagamentos g, jsonb_array_elements(g.itens) i where g.pago_em is not null and jsonb_typeof(g.itens) = 'array' and i->>'t' in ('fdi','fdiano');

-- o FDI de uma venda, com a mesma conta do programa
create or replace function public.fdi_venda(p public.pag_pessoas, cid uuid) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select round(greatest(public.pag_bonus(p, v.valor) - round((v.custas - round(v.custas * v.paga / 100, 2)) * coalesce(g.custas_pct, 50) / 100, 2), 0) * g.fdi_pct / 100, 2)
    from vendas v, pag_regras g where v.cliente_id = cid and v.pessoa = p.id and public.fdi_tem(p)), 0) $$;
-- o ano já foi liberado?
create or replace function public.fdi_liberado(p_pessoa uuid, p_ano int) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p_pessoa and g.pago_em is not null and i->>'t' = 'fdiano' and (i->>'a')::int = p_ano) $$;
-- o saldo do ano: tudo o que foi guardado, mais o que este pagamento guarda, menos as vendas canceladas com a comissão devolvida
create or replace function public.fdi_saldo(p_pessoa uuid, p_ano int, p_itens jsonb) returns numeric language sql stable security definer set search_path = public as $$
  with todos as (select i from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p_pessoa and g.pago_em is not null
                 union all select i from jsonb_array_elements(coalesce(p_itens,'[]')) i),
       volta as (select i->>'e' e from todos where i->>'t' = 'estorno' and i->>'e' is not null)
  select coalesce(sum(-(i->>'v')::numeric), 0) from todos where i->>'t' = 'fdi' and (i->>'a')::int = p_ano and i->>'f' not in (select e from volta) $$;

-- a base confere cada item do pagamento com o que ela sabe. Extras, saldo e o que passa para o mês seguinte são do Tom
create or replace function public.pag_conferir(p_pessoa uuid, p_itens jsonb) returns void language plpgsql stable security definer set search_path = public as $$
declare p public.pag_pessoas; g public.pag_regras; i jsonb; v public.vendas; s uuid; c jsonb; ok boolean; t numeric;
begin
  select * into p from pag_pessoas where id = p_pessoa; select * into g from pag_regras limit 1;
  for i in select * from jsonb_array_elements(p_itens) loop
    t := (i->>'v')::numeric; ok := false;
    if i->>'t' in ('extra','saldo','leva') then ok := true;
    elsif i->>'t' = 'fixo' then ok := t >= 0 and t <= p.fixo + 0.01;
    elsif i->>'t' in ('vt','vr') then ok := (i->>'u')::numeric = case i->>'t' when 'vt' then p.vt else p.vr end and (i->>'n')::int between 0 and 31 and abs(t - round((i->>'n')::numeric * (i->>'u')::numeric, 2)) <= 0.01;
    elsif i->>'t' = 'bonus' then
      select * into v from vendas where cliente_id = (i->>'c')::uuid and boleto_em is not null; select sdr_pessoa into s from rd_cartoes where cliente_id = v.cliente_id;
      ok := v.cliente_id is not null and case when p.variavel = 'faixas' then s = p.id when p.alcance = 'proprias' then v.pessoa = p.id when p.alcance = 'todas' then true else s is not null end
        and abs(t - pag_bonus(p, v.valor)) <= 0.01;
    elsif i->>'t' = 'custas' then
      select * into v from vendas where cliente_id = (i->>'k')::uuid and pessoa = p.id; c := venda_custas(v);
      ok := v.cliente_id is not null and (c is null or abs(t + round((coalesce((c->>'total')::numeric,0) - coalesce((c->>'cliente')::numeric,0)) * coalesce(g.custas_pct,50) / 100, 2)) <= 0.01);
    elsif i->>'t' = 'estorno' then
      -- volta o que saiu pela venda. O FDI dela que ainda está na reserva não saiu: fica com a TP
      ok := t <= 0 and exists (select 1 from vendas where cliente_id = (i->>'e')::uuid and cancelou_em is not null)
        and abs(-t - coalesce((select sum((x->>'v')::numeric) from pagamentos g2, jsonb_array_elements(g2.itens) x where g2.pessoa = p.id and g2.pago_em is not null
              and (x->>'c' = i->>'e' or (x->>'t' = 'fdi' and x->>'f' = i->>'e' and not fdi_liberado(p.id, (x->>'a')::int)))),0)) <= 0.01;
    elsif i->>'t' = 'fdi' then
      ok := fdi_tem(p) and t < 0 and exists (select 1 from jsonb_array_elements(p_itens) b where b->>'t' = 'bonus' and b->>'c' = i->>'f')
        and (select count(*) from jsonb_array_elements(p_itens) b where b->>'t' = 'fdi' and b->>'f' = i->>'f') = 1
        and abs(-t - fdi_venda(p, (i->>'f')::uuid)) <= 0.01;
    elsif i->>'t' = 'fdiano' then
      ok := fdi_tem(p) and t > 0 and not fdi_liberado(p.id, (i->>'a')::int) and (select count(*) from jsonb_array_elements(p_itens) b where b->>'t' = 'fdiano') = 1
        and abs(t - fdi_saldo(p.id, (i->>'a')::int, p_itens)) <= 0.01;
    end if;
    if not coalesce(ok,false) then raise exception 'O valor não bate com a conta da base. Atualize o programa.'; end if;
  end loop;
  -- toda venda de consultor guarda o FDI: um programa antigo, que paga 100%, é recusado
  if fdi_tem(p) and exists (select 1 from jsonb_array_elements(p_itens) b where b->>'t' = 'bonus' and fdi_venda(p, (b->>'c')::uuid) > 0
      and not exists (select 1 from jsonb_array_elements(p_itens) f where f->>'t' = 'fdi' and f->>'f' = b->>'c')) then
    raise exception 'O valor não bate com a conta da base. Atualize o programa.'; end if;
end $$;

create or replace function public.pag_pagar(p_pessoa uuid, p_ini date, p_fim date, p_vence date, p_itens jsonb, p_total numeric, p_arq text, p_arq_nome text) returns void language plpgsql security definer set search_path = public as $$
declare p public.pag_pessoas; y int := extract(year from p_fim)::int;
begin
  perform pag_tom();
  if p_fim < p_ini or p_total < 0 or jsonb_typeof(p_itens) <> 'array' then raise exception 'Confira o pagamento.'; end if;
  if round(coalesce((select sum((e->>'v')::numeric) from jsonb_array_elements(p_itens) e),0),2) <> round(p_total,2) then raise exception 'A soma não bate. Abra a tela de novo.'; end if;
  perform pag_conferir(p_pessoa, p_itens);
  -- o FDI é do ano em que o período termina, e só é liberado no último pagamento de dezembro
  if exists (select 1 from jsonb_array_elements(p_itens) e where e->>'t' in ('fdi','fdiano') and (e->>'a')::int is distinct from y)
     or (p_fim <> make_date(y, 12, 31) and exists (select 1 from jsonb_array_elements(p_itens) e where e->>'t' = 'fdiano')) then
    raise exception 'O valor não bate com a conta da base. Atualize o programa.'; end if;
  select * into p from pag_pessoas where id = p_pessoa;
  if fdi_tem(p) and p_fim = make_date(y, 12, 31) and not fdi_liberado(p_pessoa, y) and fdi_saldo(p_pessoa, y, p_itens) > 0
     and not exists (select 1 from jsonb_array_elements(p_itens) e where e->>'t' = 'fdiano') then
    raise exception 'O FDI do ano precisa entrar no pagamento de dezembro. Atualize o programa.'; end if;
  if exists (select 1 from jsonb_array_elements(p_itens) e where e ? 'falta' or e ? 'sem') then raise exception 'Falta completar um contrato antes de pagar.'; end if;
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) a, jsonb_array_elements(p_itens) b where g.pessoa = p_pessoa and g.pago_em is not null and a->>'c' = b->>'c') then raise exception 'Um destes contratos já foi pago.'; end if;
  if p_total > 0 or p_arq is not null then
    if p_arq is null or p_arq not like p_pessoa::text || '/%' or not exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_arq) then raise exception 'Anexe o comprovante do pagamento.'; end if;
    if exists (select 1 from pagamentos where comprovante = p_arq) then raise exception 'Este comprovante já está em outro pagamento.'; end if;
  end if;
  insert into pagamentos (pessoa, ini, fim, vence, itens, total, pago_em, pago_por, comprovante, comprovante_nome) values (p_pessoa, p_ini, p_fim, p_vence, p_itens, round(p_total,2), now(), auth.uid(), p_arq, left(p_arq_nome,200))
  on conflict (pessoa, ini) do update set fim = excluded.fim, vence = excluded.vence, itens = excluded.itens, total = excluded.total, pago_em = now(), pago_por = auth.uid(), comprovante = excluded.comprovante, comprovante_nome = excluded.comprovante_nome where pagamentos.pago_em is null;
  if not found then raise exception 'Este pagamento já estava marcado.'; end if;
end $$;

-- desfazer: depois que dezembro liberou o FDI, os pagamentos de antes que mexem nele não voltam
create or replace function public.pag_desfazer(p_pessoa uuid, p_ini date) returns text language plpgsql security definer set search_path = public as $$
declare a text;
begin
  perform pag_tom();
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p_pessoa and g.ini > p_ini and g.pago_em is not null and i->>'t' = 'saldo') then raise exception 'O pagamento seguinte já descontou o que faltou neste. Desfaça primeiro o seguinte.'; end if;
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p_pessoa and g.ini = p_ini and i->>'t' in ('fdi','estorno'))
     and exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p_pessoa and g.ini > p_ini and g.pago_em is not null and i->>'t' = 'fdiano') then
    raise exception 'O FDI deste ano já foi liberado em dezembro. Desfaça primeiro o pagamento de dezembro.'; end if;
  select comprovante into a from pagamentos where pessoa = p_pessoa and ini = p_ini;
  update pagamentos set pago_em = null, pago_por = null, itens = null, total = null, fim = null, vence = null, comprovante = null, comprovante_nome = null where pessoa = p_pessoa and ini = p_ini;
  return a;
end $$;

-- a aba FDIs: o Tom e o Master veem todos os consultores; o consultor, só o dele
create or replace function public.fdi_quadro() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m boolean := public.sou_master(); eu uuid := public.fdi_eu();
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  if not m and (eu is null or not exists (select 1 from pag_pessoas x where x.id = eu and fdi_tem(x))) then return null; end if;
  return jsonb_build_object('pct', (select fdi_pct from pag_regras limit 1), 'master', m,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'ativo', p.ativo, 'membro', (select membro from perfis f where lower(f.email) = lower(p.email) limit 1),
        'mov', coalesce((select jsonb_agg(jsonb_build_object('tipo', o.tipo, 'ano', o.ano, 'cliente', o.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'v', o.valor, 'em', o.em,
            -- a venda foi cancelada e a comissão voltou antes de dezembro liberar: o FDI dela fica com a TP
            'perdido', o.tipo = 'retido' and exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p.id and g.pago_em is not null and i->>'t' = 'estorno' and i->>'e' = o.cliente_id::text
              and g.pago_em <= coalesce((select min(l.em) from fdi_mov l where l.pessoa = p.id and l.ano = o.ano and l.tipo = 'liberado'), 'infinity'))) order by o.em desc, o.id desc)
          from fdi_mov o left join clientes c on c.id = o.cliente_id where o.pessoa = p.id), '[]')) order by p.ativo desc, p.nome)
      from pag_pessoas p where (m and fdi_tem(p) and (p.ativo or exists (select 1 from fdi_mov o where o.pessoa = p.id))) or (not m and p.id = eu)), '[]'));
end $$;

-- os ganhos de quem vende: agora com o FDI de cada venda
create or replace function public.meus_ganhos() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.pag_pessoas;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  select x.* into p from pag_pessoas x join perfis f on lower(f.email) = lower(x.email) where f.id = auth.uid() and x.ativo;
  if p.id is null or p.variavel = 'nenhum' then return null; end if;
  -- SDR: só o nome do cliente, a situação e o quanto ele ganha. A mensalidade não vai
  if p.alcance <> 'proprias' then
    return jsonb_build_object('pessoa', jsonb_build_object('id', p.id, 'nome', p.nome, 'grupo', p.grupo), 'sdr', true, 'vendas', coalesce((select jsonb_agg(jsonb_build_object('id', v.cliente_id, 'nome', c.nome, 'em', v.concluida_em, 'vence', v.vence, 'boleto', v.boleto_em,
        'cancelou', v.cancelou_em, 'desconta', v.desconta_sdr, 'pago_em', g.pago_em, 'v', coalesce(g.v, pag_bonus(p, v.valor)), 'estorno', e.volta) order by coalesce(v.boleto_em, v.concluida_em) desc)
      from vendas v join clientes c on c.id = v.cliente_id join rd_cartoes r on r.cliente_id = v.cliente_id
      left join lateral (select x.pago_em, (i->>'v')::numeric as v from pagamentos x, jsonb_array_elements(x.itens) i where x.pessoa = p.id and x.pago_em is not null and i->>'t' = 'bonus' and i->>'c' = v.cliente_id::text limit 1) g on true
      left join lateral (select i->'v' as volta from pagamentos x, jsonb_array_elements(x.itens) i where x.pessoa = p.id and x.pago_em is not null and i->>'e' = v.cliente_id::text limit 1) e on true
      where g.pago_em is not null or (case when p.variavel = 'faixas' then r.sdr_pessoa = p.id when p.alcance = 'todas' then true else r.sdr_pessoa is not null end and coalesce((v.boleto_em at time zone 'America/Sao_Paulo')::date, current_date) >= p.inicio)), '[]')); end if;
  return jsonb_build_object('pessoa', jsonb_build_object('id', p.id, 'nome', p.nome, 'grupo', p.grupo, 'variavel', p.variavel, 'alcance', p.alcance, 'pct', p.pct, 'desconto', p.desconto),
    'regras', (select jsonb_build_object('custas_pct', custas_pct, 'dias', dias, 'fdi_pct', fdi_pct) from pag_regras),
    'vendas', coalesce((select jsonb_agg(jsonb_build_object('id', v.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'vend', v.pessoa, 'em', v.concluida_em, 'dados', jsonb_build_object('valor', v.valor::text), 'custas', public.venda_custas(v), 'vence', v.vence, 'boleto', v.boleto_em,
        'cancelou', v.cancelou_em, 'desconta', v.desconta, 'pago_em', g.pago_em, 'itens', g.itens, 'estorno', e.volta) order by coalesce(v.boleto_em, v.concluida_em) desc)
      from vendas v join clientes c on c.id = v.cliente_id
      left join lateral (select x.pago_em, (select jsonb_agg(i) from jsonb_array_elements(x.itens) i where v.cliente_id::text in (i->>'c', i->>'k', i->>'f')) as itens from pagamentos x where x.pessoa = p.id and x.pago_em is not null and x.itens @> jsonb_build_array(jsonb_build_object('c', v.cliente_id)) limit 1) g on true
      left join lateral (select i->'v' as volta from pagamentos x, jsonb_array_elements(x.itens) i where x.pessoa = p.id and x.pago_em is not null and i->>'e' = v.cliente_id::text limit 1) e on true
      where v.pessoa = p.id), '[]'));
end $$;

do $$ declare f text; begin
  foreach f in array array['fdi_eu()','fdi_tem(public.pag_pessoas)','fdi_sync()','fdi_venda(public.pag_pessoas,uuid)','fdi_liberado(uuid,int)','fdi_saldo(uuid,int,jsonb)','pag_conferir(uuid,jsonb)'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['pag_pagar(uuid,date,date,date,jsonb,numeric,text,text)','pag_desfazer(uuid,date)','fdi_quadro()','meus_ganhos()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
-- a política da tabela usa fdi_eu() com a permissão de quem lê
grant execute on function public.fdi_eu() to authenticated;
notify pgrst, 'reload schema';
