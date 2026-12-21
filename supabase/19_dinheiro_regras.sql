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

revoke all on function public.pag_conferir(uuid,jsonb) from public, anon, authenticated;
notify pgrst, 'reload schema';
