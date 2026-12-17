-- =====================================================================
-- Ecossistema TP 2.8 · Time de vendas, custas do advogado e comprovante de pagamento
-- Requer 01 a 12. Pode rodar mais de uma vez. Não mexe em nenhum cliente nem em pagamento já feito.
-- Este arquivo só tem a estrutura. Nomes e valores entram pelo programa ou por um arquivo à parte, que não vai para o GitHub.
-- Depois dele, a versão 2.7 não consegue mais marcar um pagamento (falta o comprovante): é preciso atualizar o programa.
-- =====================================================================
alter table public.pag_pessoas add column if not exists grupo text not null default 'sdr' check (grupo in ('sdr','vendas'));
-- proprias = só o que a própria pessoa vendeu (o consultor do cliente, achado pelo e-mail de login)
alter table public.pag_pessoas drop constraint if exists pag_pessoas_alcance_check;
alter table public.pag_pessoas add constraint pag_pessoas_alcance_check check (alcance in ('sdr','todas','proprias'));
alter table public.pag_regras add column if not exists custas numeric(12,2) not null default 0 check (custas >= 0);
alter table public.pag_regras add column if not exists custas_pct numeric(6,3) not null default 50 check (custas_pct between 0 and 100);
alter table public.pagamentos add column if not exists comprovante text;
alter table public.pagamentos add column if not exists comprovante_nome text;

-- custas do advogado de cada contrato: o total e quanto o cliente pagou. Sem linha = ainda não foi dito. Total 0 = não teve
create table if not exists public.pag_custas (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  total numeric(12,2) not null check (total >= 0),
  cliente numeric(12,2) not null default 0 check (cliente >= 0 and cliente <= total),
  mudou_em timestamptz not null default now(), mudou_por uuid references public.perfis(id) on delete set null
);
alter table public.pag_custas enable row level security;
revoke all on public.pag_custas from public, anon, authenticated;

create or replace function public.sou_tom() returns boolean language sql stable security definer set search_path = public as $$
  select public.sou_master() and exists (select 1 from perfis where id = auth.uid() and membro = 'tom') $$;

create or replace function public.pag_quadro() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform pag_master();
  return jsonb_build_object(
    'regras', (select to_jsonb(g) - 'id' - 'mudou_por' from pag_regras g),
    'feriados', coalesce((select to_jsonb(feriados) from ajustes), '[]'),
    'pessoas', coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object('membro', (select membro from perfis f where lower(f.email) = lower(p.email))) order by p.ativo desc, p.criado_em, p.nome) from pag_pessoas p), '[]'),
    'pagamentos', coalesce((select jsonb_agg(to_jsonb(x) - 'pago_por' || jsonb_build_object('quem', (select nome from perfis where id = x.pago_por)) order by x.ini) from pagamentos x), '[]'),
    'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', r.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'em', r.fechado_em, 'sdr', r.sdr_pessoa,
        'vend', (select p.id from pag_pessoas p join perfis f on lower(f.email) = lower(p.email) where f.id = c.consultor_id),
        'custas', (select jsonb_build_object('total', k.total, 'cliente', k.cliente) from pag_custas k where k.cliente_id = r.cliente_id),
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
  if coalesce((p->>'custas')::numeric,0) < 0 or coalesce((p->>'custas_pct')::numeric,0) not between 0 and 100 then raise exception 'Confira as custas do advogado.'; end if;
  update pag_regras set custas = coalesce((p->>'custas')::numeric, custas), custas_pct = coalesce((p->>'custas_pct')::numeric, custas_pct), dias = d, lembrar = (p->>'lembrar')::smallint, faixas = jsonb_build_object('limites', f->'limites', 'junior', f->'junior', 'pleno', f->'pleno', 'senior', f->'senior'), mudou_em = now(), mudou_por = auth.uid() where id;
end $$;

create or replace function public.pag_pessoa_salvar(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid := nullif(p->>'id','')::uuid; e text := nullif(lower(trim(coalesce(p->>'email',''))),'');
begin
  perform pag_master();
  if length(trim(coalesce(p->>'nome',''))) < 2 then raise exception 'Preencha o nome.'; end if;
  if e is not null and exists (select 1 from pag_pessoas where lower(email) = e and id is distinct from v) then raise exception 'Este e-mail já é de outra pessoa.'; end if;
  if v is null then insert into pag_pessoas (nome) values (trim(p->>'nome')) returning id into v; end if;
  if p->>'alcance' = 'proprias' and p->>'variavel' = 'percentual' and e is null then raise exception 'Preencha o e-mail de login: é por ele que as vendas são encontradas.'; end if;
  update pag_pessoas set grupo = coalesce(p->>'grupo', grupo), nome = trim(p->>'nome'), email = e, nivel = coalesce(p->>'nivel', nivel), fixo = coalesce((p->>'fixo')::numeric, 0), vt = coalesce((p->>'vt')::numeric, 0), vr = coalesce((p->>'vr')::numeric, 0),
    variavel = coalesce(p->>'variavel', variavel), pct = coalesce((p->>'pct')::numeric, 0), desconto = coalesce((p->>'desconto')::numeric, 0), alcance = coalesce(p->>'alcance', alcance),
    traz = coalesce((p->>'traz')::boolean, traz), inicio = coalesce((p->>'inicio')::date, inicio), ativo = coalesce((p->>'ativo')::boolean, ativo) where id = v;
  if not found then raise exception 'Pessoa não encontrada.'; end if;
  return v;
end $$;

-- p_total nulo = volta para "a definir"
create or replace function public.pag_custas_salvar(p_cliente uuid, p_total numeric, p_paga numeric) returns void language plpgsql security definer set search_path = public as $$
begin
  perform pag_master();
  if not exists (select 1 from rd_cartoes where cliente_id = p_cliente) then raise exception 'Contrato não encontrado.'; end if;
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pago_em is not null and i->>'t' = 'custas' and i->>'k' = p_cliente::text) then raise exception 'Este contrato já foi pago. Desfaça o pagamento para mudar as custas.'; end if;
  if p_total is null then delete from pag_custas where cliente_id = p_cliente; return; end if;
  if p_total < 0 or coalesce(p_paga,0) < 0 then raise exception 'Confira os valores das custas.'; end if;
  if coalesce(p_paga,0) > p_total then raise exception 'O cliente não pode ter pago mais que o total das custas.'; end if;
  insert into pag_custas (cliente_id, total, cliente, mudou_por) values (p_cliente, p_total, coalesce(p_paga,0), auth.uid())
  on conflict (cliente_id) do update set total = excluded.total, cliente = excluded.cliente, mudou_em = now(), mudou_por = auth.uid();
end $$;

-- ---------- comprovantes: pasta fechada, só o Master abre e só o Tom envia ----------
insert into storage.buckets (id, name, public, file_size_limit) values ('comprovantes', 'comprovantes', false, 10485760)
  on conflict (id) do update set public = false, file_size_limit = 10485760;
-- comprovante de pagamento feito não se apaga: antes é preciso desfazer o pagamento
create or replace function public.comprovante_solto(n text) returns boolean language sql stable security definer set search_path = public as $$
  select public.sou_tom() and not exists (select 1 from pagamentos where comprovante = n) $$;
drop policy if exists tp_comp_ler on storage.objects;
create policy tp_comp_ler on storage.objects for select to authenticated using (bucket_id = 'comprovantes' and public.sou_master());
drop policy if exists tp_comp_por on storage.objects;
create policy tp_comp_por on storage.objects for insert to authenticated with check (bucket_id = 'comprovantes' and public.sou_tom());
drop policy if exists tp_comp_tirar on storage.objects;
create policy tp_comp_tirar on storage.objects for delete to authenticated using (bucket_id = 'comprovantes' and public.comprovante_solto(name));

-- sem comprovante não há pagamento. A forma antiga sai
drop function if exists public.pag_pagar(uuid, date, date, date, jsonb, numeric);
create or replace function public.pag_pagar(p_pessoa uuid, p_ini date, p_fim date, p_vence date, p_itens jsonb, p_total numeric, p_arq text, p_arq_nome text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform pag_tom();
  if p_fim < p_ini or p_total < 0 or jsonb_typeof(p_itens) <> 'array' then raise exception 'Confira o pagamento.'; end if;
  if round(coalesce((select sum((e->>'v')::numeric) from jsonb_array_elements(p_itens) e),0),2) <> round(p_total,2) then raise exception 'A soma não bate. Abra a tela de novo.'; end if;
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
-- devolve o caminho do comprovante, que o programa apaga em seguida
drop function if exists public.pag_desfazer(uuid, date);
create or replace function public.pag_desfazer(p_pessoa uuid, p_ini date) returns text language plpgsql security definer set search_path = public as $$
declare a text;
begin
  perform pag_tom();
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pessoa = p_pessoa and g.ini > p_ini and g.pago_em is not null and i->>'t' = 'saldo') then raise exception 'O pagamento seguinte já descontou o que faltou neste. Desfaça primeiro o seguinte.'; end if;
  select comprovante into a from pagamentos where pessoa = p_pessoa and ini = p_ini;
  update pagamentos set pago_em = null, pago_por = null, itens = null, total = null, fim = null, vence = null, comprovante = null, comprovante_nome = null where pessoa = p_pessoa and ini = p_ini;
  return a;
end $$;

do $$ declare f text; begin
  foreach f in array array['sou_tom()','comprovante_solto(text)','pag_quadro()','pag_regras_salvar(jsonb)','pag_pessoa_salvar(jsonb)','pag_custas_salvar(uuid,numeric,numeric)','pag_pagar(uuid,date,date,date,jsonb,numeric,text,text)','pag_desfazer(uuid,date)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
