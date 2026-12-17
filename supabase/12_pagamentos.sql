-- =====================================================================
-- Ecossistema TP 2.7 · Pagamentos (só Master) e o SDR de origem de cada cliente
-- Requer 01 a 11. Pode rodar mais de uma vez. Não mexe em nenhum cliente; quem estiver na 2.6 continua trabalhando.
-- Este arquivo só tem a estrutura. Nomes e valores entram pelo programa ou por um arquivo à parte, que não vai para o GitHub.
-- =====================================================================
create table if not exists public.pag_regras (
  id boolean primary key default true check (id),
  dias smallint[] not null default '{15,30}' check (cardinality(dias) between 1 and 4),
  lembrar smallint not null default 2 check (lembrar between 0 and 10),
  faixas jsonb not null default '{"limites":[0,0],"junior":[0,0,0],"pleno":[0,0,0],"senior":[0,0,0]}',
  mudou_em timestamptz, mudou_por uuid references public.perfis(id) on delete set null
);
insert into public.pag_regras (id) values (true) on conflict do nothing;

create table if not exists public.pag_pessoas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 120),
  email text,                                   -- liga a pessoa ao login dela, quando houver
  nivel text not null default 'junior' check (nivel in ('junior','pleno','senior')),
  fixo numeric(12,2) not null default 0 check (fixo >= 0),
  vt numeric(12,2) not null default 0 check (vt >= 0),
  vr numeric(12,2) not null default 0 check (vr >= 0),
  variavel text not null default 'faixas' check (variavel in ('faixas','percentual','nenhum')),
  pct numeric(6,3) not null default 0 check (pct between 0 and 100),
  desconto numeric(6,3) not null default 0 check (desconto between 0 and 100),
  alcance text not null default 'sdr' check (alcance in ('sdr','todas')),
  traz boolean not null default true,           -- aparece na lista "SDR que trouxe"
  inicio date not null default (now() at time zone 'America/Sao_Paulo')::date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists pag_pessoas_email on public.pag_pessoas (lower(email)) where email is not null;

create table if not exists public.pagamentos (
  pessoa uuid not null references public.pag_pessoas(id) on delete restrict,
  ini date not null,
  dias smallint check (dias between 0 and 31),  -- dias úteis corrigidos à mão (falta, folga)
  extras jsonb not null default '[]',           -- [{"d":"Bônus","v":100}]; desconto é negativo
  fim date, vence date, itens jsonb, total numeric(12,2),
  pago_em timestamptz, pago_por uuid references public.perfis(id) on delete set null,
  primary key (pessoa, ini)
);
alter table public.rd_cartoes add column if not exists sdr_pessoa uuid references public.pag_pessoas(id) on delete set null;

-- ninguém lê nem escreve direto: só pelas funções
alter table public.pag_regras enable row level security; alter table public.pag_pessoas enable row level security; alter table public.pagamentos enable row level security;
revoke all on public.pag_regras, public.pag_pessoas, public.pagamentos from public, anon, authenticated;

create or replace function public.pag_master() returns void language plpgsql stable security definer set search_path = public as $$
begin if not public.sou_master() then raise exception 'Só o Master vê os pagamentos.'; end if; end $$;
-- quem confirma que pagou é só o Tom
create or replace function public.pag_tom() returns void language plpgsql stable security definer set search_path = public as $$
begin perform pag_master(); if not exists (select 1 from perfis where id = auth.uid() and membro = 'tom') then raise exception 'Só o Tom marca um pagamento como feito.'; end if; end $$;

create or replace function public.pag_quadro() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform pag_master();
  return jsonb_build_object(
    'regras', (select to_jsonb(g) - 'id' - 'mudou_por' from pag_regras g),
    'feriados', coalesce((select to_jsonb(feriados) from ajustes), '[]'),
    'pessoas', coalesce((select jsonb_agg(to_jsonb(p) order by p.ativo desc, p.criado_em, p.nome) from pag_pessoas p), '[]'),
    'pagamentos', coalesce((select jsonb_agg(to_jsonb(x) - 'pago_por' || jsonb_build_object('quem', (select nome from perfis where id = x.pago_por)) order by x.ini) from pagamentos x), '[]'),
    'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', r.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'em', r.fechado_em, 'sdr', r.sdr_pessoa,
        'consultor', (select nome from perfis where id = c.consultor_id),
        'dados', jsonb_build_object('valor', r.dados->'valor', 'proposta', jsonb_build_object('vl', r.dados->'proposta'->'vl'), 'opcoes', r.dados->'opcoes')) order by r.fechado_em)
      from rd_cartoes r join clientes c on c.id = r.cliente_id where r.fase = 'ganho' and r.fechado_em >= (select min(inicio) from pag_pessoas)), '[]'));
end $$;

create or replace function public.pag_regras_salvar(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare d smallint[]; f jsonb := p->'faixas'; k text; l numeric[];
begin
  perform pag_master();
  d := array(select distinct x::smallint from jsonb_array_elements_text(p->'dias') x order by 1);
  if cardinality(d) not between 1 and 4 or exists (select 1 from unnest(d) x where x not between 1 and 31) then raise exception 'Confira os dias de pagamento.'; end if;
  l := array(select x::numeric from jsonb_array_elements_text(f->'limites') x);
  if cardinality(l) <> 2 or l[1] <= 0 or l[2] <= l[1] then raise exception 'O segundo limite precisa ser maior que o primeiro.'; end if;
  foreach k in array array['junior','pleno','senior'] loop
    if jsonb_array_length(f->k) <> 3 or exists (select 1 from jsonb_array_elements_text(f->k) x where x::numeric < 0) then raise exception 'Confira os valores da bonificação.'; end if;
  end loop;
  update pag_regras set dias = d, lembrar = (p->>'lembrar')::smallint, faixas = jsonb_build_object('limites', f->'limites', 'junior', f->'junior', 'pleno', f->'pleno', 'senior', f->'senior'), mudou_em = now(), mudou_por = auth.uid() where id;
end $$;

create or replace function public.pag_pessoa_salvar(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := nullif(p->>'id','')::uuid; e text := nullif(lower(trim(coalesce(p->>'email',''))),'');
begin
  perform pag_master();
  if length(trim(coalesce(p->>'nome',''))) < 2 then raise exception 'Preencha o nome.'; end if;
  if e is not null and exists (select 1 from pag_pessoas where lower(email) = e and id is distinct from v) then raise exception 'Este e-mail já é de outra pessoa.'; end if;
  if v is null then insert into pag_pessoas (nome) values (trim(p->>'nome')) returning id into v; end if;
  update pag_pessoas set nome = trim(p->>'nome'), email = e, nivel = coalesce(p->>'nivel', nivel), fixo = coalesce((p->>'fixo')::numeric, 0), vt = coalesce((p->>'vt')::numeric, 0), vr = coalesce((p->>'vr')::numeric, 0),
    variavel = coalesce(p->>'variavel', variavel), pct = coalesce((p->>'pct')::numeric, 0), desconto = coalesce((p->>'desconto')::numeric, 0), alcance = coalesce(p->>'alcance', alcance),
    traz = coalesce((p->>'traz')::boolean, traz), inicio = coalesce((p->>'inicio')::date, inicio), ativo = coalesce((p->>'ativo')::boolean, ativo) where id = v;
  if not found then raise exception 'Pessoa não encontrada.'; end if;
  return v;
end $$;

create or replace function public.pag_ajustar(p_pessoa uuid, p_ini date, p_dias int, p_extras jsonb) returns void language plpgsql security definer set search_path = public as $$
declare x jsonb;
begin
  perform pag_master();
  if exists (select 1 from pagamentos where pessoa = p_pessoa and ini = p_ini and pago_em is not null) then raise exception 'Este pagamento já foi feito. Desfaça para ajustar.'; end if;
  x := coalesce((select jsonb_agg(jsonb_build_object('d', left(trim(coalesce(e->>'d','')),80), 'v', round((e->>'v')::numeric,2))) from jsonb_array_elements(coalesce(p_extras,'[]')) e where (e->>'v')::numeric <> 0), '[]');
  if jsonb_array_length(x) > 20 then raise exception 'Muitos itens.'; end if;
  insert into pagamentos (pessoa, ini, dias, extras) values (p_pessoa, p_ini, p_dias, x) on conflict (pessoa, ini) do update set dias = excluded.dias, extras = excluded.extras;
end $$;

-- guarda a conta como ela estava na hora: mudar uma regra depois não mexe no que já foi pago
create or replace function public.pag_pagar(p_pessoa uuid, p_ini date, p_fim date, p_vence date, p_itens jsonb, p_total numeric) returns void language plpgsql security definer set search_path = public as $$
begin
  perform pag_tom();
  if p_fim < p_ini or p_total < 0 or jsonb_typeof(p_itens) <> 'array' then raise exception 'Confira o pagamento.'; end if;
  if round(coalesce((select sum((e->>'v')::numeric) from jsonb_array_elements(p_itens) e),0),2) <> round(p_total,2) then raise exception 'A soma não bate. Abra a tela de novo.'; end if;
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) a, jsonb_array_elements(p_itens) b where g.pessoa = p_pessoa and g.pago_em is not null and a->>'c' = b->>'c') then raise exception 'Um destes contratos já foi pago.'; end if;
  insert into pagamentos (pessoa, ini, fim, vence, itens, total, pago_em, pago_por) values (p_pessoa, p_ini, p_fim, p_vence, p_itens, round(p_total,2), now(), auth.uid())
  on conflict (pessoa, ini) do update set fim = excluded.fim, vence = excluded.vence, itens = excluded.itens, total = excluded.total, pago_em = now(), pago_por = auth.uid() where pagamentos.pago_em is null;
  if not found then raise exception 'Este pagamento já estava marcado.'; end if;
end $$;
create or replace function public.pag_desfazer(p_pessoa uuid, p_ini date) returns void language plpgsql security definer set search_path = public as $$
begin perform pag_tom(); update pagamentos set pago_em = null, pago_por = null, itens = null, total = null, fim = null, vence = null where pessoa = p_pessoa and ini = p_ini; end $$;

-- ---------- de qual SDR veio o cliente ----------
-- a lista que todos veem tem só o nome
create or replace function public.sdr_lista() returns table (id uuid, nome text, ativo boolean) language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.ativo from pag_pessoas p where p.traz and public.ativo() order by p.nome $$;
create or replace function public.rd_sdr(p_cliente uuid, p_pessoa uuid) returns void language plpgsql security definer set search_path = public as $$
declare a uuid; n text;
begin
  if not public.vejo_cliente(p_cliente) then raise exception 'Você não tem acesso a este cliente.'; end if;
  select sdr_pessoa into a from rd_cartoes where cliente_id = p_cliente for update; if not found then raise exception 'Este cliente não está no RD.'; end if;
  if a is not distinct from p_pessoa then return; end if;
  if a is not null and not public.pode_distribuir() then raise exception 'Só o gestor ou o Master troca o SDR do cliente.'; end if;
  if p_pessoa is not null then select nome into n from pag_pessoas where id = p_pessoa and traz and ativo; if n is null then raise exception 'Escolha um SDR ativo.'; end if; end if;
  update rd_cartoes set sdr_pessoa = p_pessoa where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', case when n is null then 'Tirou o SDR de origem' else 'Veio pelo SDR ' || n end);
end $$;
-- SDR com login próprio: o cadastro dele já sai com o nome dele
create or replace function public.rd_sdr_auto() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.sdr_pessoa is null and new.sdr_id is not null then select p.id into new.sdr_pessoa from pag_pessoas p join perfis f on lower(f.email) = lower(p.email) where f.id = new.sdr_id and p.traz and p.ativo; end if;
  return new;
end $$;
drop trigger if exists rd_sdr_origem on public.rd_cartoes;
create trigger rd_sdr_origem before insert on public.rd_cartoes for each row execute function public.rd_sdr_auto();

do $$ declare f text; begin
  foreach f in array array['pag_master()','pag_tom()','rd_sdr_auto()'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['pag_quadro()','pag_regras_salvar(jsonb)','pag_pessoa_salvar(jsonb)','pag_ajustar(uuid,date,int,jsonb)','pag_pagar(uuid,date,date,date,jsonb,numeric)','pag_desfazer(uuid,date)','sdr_lista()','rd_sdr(uuid,uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
