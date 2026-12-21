-- =====================================================================
-- Ecossistema TP 2.12 · Lote B: dinheiro e regras. Requer 01 a 18. Pode rodar mais de uma vez.
-- =====================================================================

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
      ok := t <= 0 and exists (select 1 from vendas where cliente_id = (i->>'e')::uuid and cancelou_em is not null)
        and abs(-t - coalesce((select sum((x->>'v')::numeric) from pagamentos g2, jsonb_array_elements(g2.itens) x where g2.pessoa = p.id and g2.pago_em is not null and x->>'c' = i->>'e'),0)) <= 0.01;
    end if;
    if not coalesce(ok,false) then raise exception 'O valor não bate com a conta da base. Atualize o programa.'; end if;
  end loop;
end $$;
create or replace function public.pag_pagar(p_pessoa uuid, p_ini date, p_fim date, p_vence date, p_itens jsonb, p_total numeric, p_arq text, p_arq_nome text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform pag_tom();
  if p_fim < p_ini or p_total < 0 or jsonb_typeof(p_itens) <> 'array' then raise exception 'Confira o pagamento.'; end if;
  if round(coalesce((select sum((e->>'v')::numeric) from jsonb_array_elements(p_itens) e),0),2) <> round(p_total,2) then raise exception 'A soma não bate. Abra a tela de novo.'; end if;
  perform pag_conferir(p_pessoa, p_itens);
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

-- feriados: o Tom e o Master decidem
create or replace function public.feriado_salvar(p_dia date, p_nome text, p_trabalha boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.sou_tom() or public.sou_master()) then raise exception 'Só o Tom e o Master decidem os feriados.'; end if;
  if p_dia is null or p_dia < current_date - 60 or p_dia > current_date + 2000 then raise exception 'Confira a data.'; end if;
  if not exists (select 1 from feriados where dia = p_dia) and length(trim(coalesce(p_nome,''))) < 2 then raise exception 'Escreva o nome do feriado.'; end if;
  insert into feriados (dia, nome, trabalha, mudou_em, mudou_por) values (p_dia, coalesce(nullif(left(trim(p_nome),80),''), 'Feriado'), coalesce(p_trabalha,false), now(), auth.uid())
  on conflict (dia) do update set trabalha = coalesce(p_trabalha, feriados.trabalha), nome = coalesce(nullif(left(trim(p_nome),80),''), feriados.nome), mudou_em = now(), mudou_por = auth.uid();
  perform feriados_valem();
end $$;
create or replace function public.feriado_apagar(p_dia date) returns void language plpgsql security definer set search_path = public as $$
begin if not (public.sou_tom() or public.sou_master()) then raise exception 'Só o Tom e o Master decidem os feriados.'; end if; delete from feriados where dia = p_dia; perform feriados_valem(); end $$;

-- 1º boleto não pago: o Tom decide no 30º dia (cancelar ou dar novo vencimento)
create or replace function public.venda_vence(p_cliente uuid, p_vence date) returns void language plpgsql security definer set search_path = public as $$
declare v public.vendas;
begin
  if not public.sou_tom() then perform rd_pegar(p_cliente); end if; if not (public.venda_posso(p_cliente) or public.sou_tom()) then raise exception 'Só o consultor ou a Administração mudam o vencimento.'; end if;
  select * into v from vendas where cliente_id = p_cliente and boleto_em is null and cancelou_em is null; if not found then raise exception 'Esta venda não espera mais o boleto.'; end if;
  if p_vence is null or p_vence < current_date - 120 or p_vence > current_date + 180 then raise exception 'Confira o vencimento do 1º boleto.'; end if;
  update vendas set vence = p_vence where cliente_id = p_cliente; perform rd_evento(p_cliente, 'etapa', 'Vencimento do 1º boleto: de ' || to_char(v.vence,'DD/MM/YYYY') || ' para ' || to_char(p_vence,'DD/MM/YYYY'));
end $$;
create or replace function public.venda_cancelar(p_cliente uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := case when public.sou_tom() then (select x from rd_cartoes x where cliente_id = p_cliente) else public.rd_pegar(p_cliente) end; m text := nullif(left(trim(coalesce(p_motivo,'')),80),'');
begin
  if not (public.venda_posso(p_cliente) or public.sou_tom()) then raise exception 'Só o consultor ou a Administração registram o cancelamento.'; end if;
  if m is null then raise exception 'Escolha o motivo.'; end if;
  update vendas set cancelou_em = now(), cancelou_por = auth.uid(), motivo = m where cliente_id = p_cliente and cancelou_em is null; if not found or r.fase <> 'ganho' then raise exception 'Esta venda não pode ser cancelada.'; end if;
  update rd_cartoes set fase = 'declinado', motivo = m, fechado_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Cliente cancelou depois da venda: ' || m);
end $$;

-- cadastro duplicado: recusa, registra e avisa
create table if not exists public.tentativas_dup (cliente_id uuid not null references public.clientes(id) on delete cascade, quem uuid not null references public.perfis(id) on delete cascade,
  dia date not null default (now() at time zone 'America/Sao_Paulo')::date, em timestamptz not null default now(), primary key (cliente_id, quem, dia));
alter table public.tentativas_dup enable row level security; revoke all on public.tentativas_dup from public, anon, authenticated; grant select on public.tentativas_dup to authenticated;
drop policy if exists dup_ler on public.tentativas_dup;
create policy dup_ler on public.tentativas_dup for select to authenticated using (public.ativo() and (public.pode_distribuir() or public.sou_lider_sdr()));
do $$ begin if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then begin alter publication supabase_realtime add table public.tentativas_dup; exception when duplicate_object then null; end; end if; end $$;
create or replace function public.rd_cadastrar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eu public.perfis; c public.clientes; dono uuid; f text := nullif(p->>'fase','');
  v_nome text := nullif(left(trim(coalesce(p->>'nome','')),160),'');
  v_doc text := public.doc_limpo(p->>'cnpj');
  v_email text := nullif(lower(trim(coalesce(p->>'email',''))),'');
begin
  perform set_config('tp.dist','1',true);
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Sem acesso.'; end if;
  if v_nome is null then raise exception 'Preencha o nome da empresa ou da pessoa.'; end if;
  if v_doc <> '' and length(v_doc) not in (11,14) then raise exception 'Confira o CNPJ ou CPF: faltam ou sobram números.'; end if;
  if f is not null and f not in ('leads','sdr','negociacao') then raise exception 'Escolha onde o cliente entra.'; end if;
  if v_doc <> '' then select * into c from clientes where public.doc_limpo(cnpj) = v_doc limit 1; end if;
  if c.id is null and v_email is not null then select * into c from clientes where lower(email) = v_email order by created_at limit 1; end if;
  if c.id is not null then
    if not public.vejo_cliente(c.id) then
      -- fica registrado e avisa quem distribui; uma vez por pessoa, cliente e dia
      insert into tentativas_dup (cliente_id, quem) values (c.id, eu.id) on conflict do nothing;
      return jsonb_build_object('erro', 'Este cliente já está na TP com outra pessoa. A gestora dos SDRs e o gestor foram avisados.'); end if;
    if exists (select 1 from rd_cartoes where cliente_id = c.id) then return jsonb_build_object('cliente_id', c.id, 'existe', true); end if;
    if public.rd_dia_a_dia(c.id) then raise exception 'Já é cliente TP e está no dia a dia. Ele não entra no RD.'; end if;
  end if;
  dono := c.consultor_id;
  if dono is null and eu.papel = 'consultor' and not (eu.lider_sdr and nullif(p->>'consultor_id','') is not null) then dono := eu.id;
  elsif dono is null and (public.pode_distribuir() or eu.papel = 'sdr' or eu.lider_sdr) and nullif(p->>'consultor_id','') is not null then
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

revoke all on function public.pag_conferir(uuid,jsonb) from public, anon, authenticated;
notify pgrst, 'reload schema';
