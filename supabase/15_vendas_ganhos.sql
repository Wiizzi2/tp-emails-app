-- =====================================================================
-- Ecossistema TP 2.10 · A venda: conclusão, 1º boleto, custas do advogado, cancelamento e ganhos de cada consultor
-- Requer 01 a 14. Pode rodar mais de uma vez. Não mexe em nenhum cliente nem em pagamento já feito.
-- Depois dele, é preciso atualizar o programa para levar clientes à Carteira.
-- =====================================================================
create table if not exists public.vendas (
  cliente_id uuid primary key references public.clientes(id) on delete cascade,
  consultor uuid references public.perfis(id) on delete set null,
  pessoa uuid references public.pag_pessoas(id) on delete set null,
  valor numeric(12,2) not null check (valor > 0),          -- a mensalidade, congelada na conclusão
  custo_hoje numeric(12,2) not null default 0 check (custo_hoje >= 0),
  cancelamento text not null check (cancelamento in ('sem','aviso','advogado')),
  paga smallint not null default 0 check (paga in (0,50,100)),   -- quanto das custas o cliente paga, em %
  custas numeric(12,2) not null default 0 check (custas >= 0),
  vence date not null, concluida_em timestamptz not null default now(), concluida_por uuid references public.perfis(id) on delete set null,
  boleto_em timestamptz, boleto_por uuid references public.perfis(id) on delete set null, boleto_doc uuid references public.documentos(id),
  cancelou_em timestamptz, cancelou_por uuid references public.perfis(id) on delete set null, motivo text, desconta boolean, desconta_sdr boolean not null default false
);
alter table public.vendas enable row level security; revoke all on public.vendas from public, anon, authenticated;
alter table public.pag_regras add column if not exists custas_taxa numeric(6,3) not null default 0 check (custas_taxa between 0 and 100);   -- % da mensalidade do plano cancelado
alter table public.pag_pessoas add column if not exists saiu_em date;

create or replace function public.venda_paga(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pago_em is not null and cid::text in (i->>'c', i->>'k', i->>'e')) $$;
-- mexe na venda: o consultor dono do cliente, a Administração e o Master. O gestor, só nas dele
create or replace function public.venda_posso(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.eh_area_adm() or (public.rd_sou_comercial() and exists (select 1 from clientes where id = cid and consultor_id = auth.uid())) $$;
create or replace function public.venda_custas(v public.vendas) returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('total', v.custas, 'cliente', round(v.custas * v.paga / 100, 2), 'tipo', v.cancelamento) $$;
create or replace function public.venda_calcula(p_cancel text, p_custo numeric) returns numeric language sql stable security definer set search_path = public as $$
  select case when p_cancel = 'advogado' then round(custas + coalesce(p_custo,0) * custas_taxa / 100, 2) else 0 end from pag_regras $$;
create or replace function public.reais(n numeric) returns text language sql immutable as $$ select 'R$ ' || replace(replace(replace(to_char(n, 'FM999,999,990.00'), ',', 'x'), '.', ','), 'x', '.') $$;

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
  if new.fase = 'ganho' and old.fase <> 'ganho' and coalesce(current_setting('tp.venda', true), '') <> '1' then raise exception 'Para levar à Carteira, use Concluir venda. Se o botão não aparecer, atualize o programa.'; end if;
  if new.fase is distinct from old.fase then
    new.etapa_em := now(); new.fase_max := greatest(old.fase_max, coalesce(rd_fase_ordem(new.fase), 1::smallint)); new.ordem_max := greatest(new.ordem_max, coalesce(rd_ordem(new.etapa), 1::smallint));
    if 'declinado' not in (new.fase, old.fase) and rd_fase_ordem(new.fase) < rd_fase_ordem(old.fase) then   -- voltou: o que foi pulado dali em diante deixa de valer
      for k in select jsonb_object_keys(new.pulos) loop if rd_fase_ordem(k) >= rd_fase_ordem(new.fase) then new.pulos := new.pulos - k; end if; end loop;
    end if;
  end if;
  return new;
end $$;

create or replace function public.rd_fase(p_cliente uuid, p_fase text, p_quando timestamptz default null, p_motivo text default null, p_detalhe text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); c public.clientes; m text := nullif(left(trim(coalesce(p_motivo,'')),80),''); d text := nullif(left(trim(coalesce(p_detalhe,'')),300),'');
        de smallint; para smallint := public.rd_fase_ordem(p_fase); puladas text[]; k text; adm boolean := public.eh_area_adm(); com boolean := public.rd_sou_comercial();
begin
  if r.fase = 'declinado' then raise exception 'Este cliente declinou. Reabra para mexer.'; end if;
  if para is null then raise exception 'Etapa inválida.'; end if;
  de := rd_fase_ordem(r.fase);
  if p_fase = r.fase and p_fase <> 'retorno' then return; end if;
  if p_fase = 'ganho' then raise exception 'Para levar à Carteira, use Concluir venda. Se o botão não aparecer, atualize o programa.'; end if;
  if r.fase = 'ganho' then
    if p_fase <> 'implantacao' then raise exception 'Da Carteira, o cliente só volta para a Implantação.'; end if;
    if not public.venda_posso(p_cliente) then raise exception 'Só o consultor do cliente ou a Administração mexem na Carteira.'; end if;
    if public.venda_paga(p_cliente) then raise exception 'A comissão desta venda já foi paga. Ela não volta mais.'; end if;
    if not public.sou_master() and exists (select 1 from vendas where cliente_id = p_cliente and boleto_em is not null) then raise exception 'O boleto já foi comprovado. Só o Master desfaz esta venda.'; end if;
    delete from vendas where cliente_id = p_cliente;
  end if;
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
  if p_fase = 'implantacao' and de < 6 and not exists (select 1 from tarefas where cliente_id = p_cliente and (titulo like 'Implantação: %' or titulo like 'Contrato assinado: %')) then
    insert into tarefas (cliente_id, tipo, titulo, texto, area_resp, status, criado_por)
    values (p_cliente, 'demanda', left('Implantação: ' || c.nome, 140),
            concat_ws(E'\n', 'Cliente ' || c.codigo || ' chegou na Implantação.', 'Vidas: ' || nullif(r.dados->>'vidas',''), 'Contato: ' || concat_ws(', ', c.contato, c.telefone, c.email)), 'adm', 'pendente', auth.uid());
  end if;
end $$;

create or replace function public.rd_salvar(p_cliente uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; r public.rd_cartoes := public.rd_pegar(p_cliente); v_doc text := public.doc_limpo(p->>'cnpj');
begin
  if length(p::text) > 20000 then raise exception 'Texto grande demais.'; end if;
  if p ? 'nome' and trim(coalesce(p->>'nome','')) = '' then raise exception 'Preencha o nome da empresa ou da pessoa.'; end if;
  if v_doc <> '' and length(v_doc) not in (11,14) then raise exception 'Confira o CNPJ ou CPF: faltam ou sobram números.'; end if;
  -- a comissão sai da mensalidade, e as custas do advogado saem do custo de hoje: depois da Carteira, nenhum dos dois muda por aqui
  if r.fase = 'ganho' then p := p - 'valor' - 'custo_hoje' - 'proposta' - 'opcoes';
  else foreach k in array array['valor','custo_hoje'] loop
    if p ? k and coalesce(valor_br(p->>k),0) <> coalesce(valor_br(r.dados->>k),0) and coalesce(valor_br(r.dados->>k),0) > 0 then
      perform rd_evento(p_cliente, 'etapa', case k when 'valor' then 'Mensalidade' else 'Custo de hoje' end || ' mudou de R$ ' || (r.dados->>k) || ' para R$ ' || coalesce(nullif(p->>k,''),'0')); end if;
  end loop; end if;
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

create or replace function public.rd_declinar(p_cliente uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); m text := nullif(left(trim(coalesce(p_motivo,'')),80),'');
begin
  if m is null then raise exception 'Escolha o motivo.'; end if;
  if r.etapa in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD.'; end if;
  update rd_cartoes set etapa = 'declinado', motivo = m, retorno_em = null, fechado_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Declinou: ' || m);
  -- a ADM para de trabalhar neste cliente
  update tarefas set status = 'feita', concluida_em = now(), concluida_por = auth.uid(), resposta = 'O cliente declinou: ' || m where cliente_id = p_cliente and status in ('pendente','andamento') and (titulo like 'Implantação: %' or titulo like 'Contrato assinado: %');
end $$;

create or replace function public.rd_excluir(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_master() then raise exception 'Só o Master exclui clientes.'; end if;
  perform rd_pegar(p_cliente);
  if public.rd_dia_a_dia(p_cliente) then raise exception 'Este cliente já está no dia a dia e não pode ser excluído por aqui.'; end if;
  if exists (select 1 from vendas where cliente_id = p_cliente) then raise exception 'Este cliente tem uma venda registrada e não pode ser excluído.'; end if;
  delete from clientes where id = p_cliente;
end $$;

create or replace function public.rd_sdr(p_cliente uuid, p_pessoa uuid) returns void language plpgsql security definer set search_path = public as $$
declare a uuid; n text;
begin
  if not public.vejo_cliente(p_cliente) then raise exception 'Você não tem acesso a este cliente.'; end if;
  select sdr_pessoa into a from rd_cartoes where cliente_id = p_cliente for update; if not found then raise exception 'Este cliente não está no RD.'; end if;
  if a is not distinct from p_pessoa then return; end if;
  if not public.sou_master() and exists (select 1 from rd_cartoes where cliente_id = p_cliente and fase = 'ganho') then raise exception 'O cliente já está na Carteira. Só o Master troca o SDR.'; end if;
  if public.venda_paga(p_cliente) then raise exception 'A comissão desta venda já foi paga. O SDR não muda mais.'; end if;
  if a is not null and not public.pode_distribuir() then raise exception 'Só o gestor ou o Master troca o SDR do cliente.'; end if;
  if p_pessoa is not null then select nome into n from pag_pessoas where id = p_pessoa and traz and ativo; if n is null then raise exception 'Escolha um SDR ativo.'; end if; end if;
  update rd_cartoes set sdr_pessoa = p_pessoa where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', case when n is null then 'Tirou o SDR de origem' else 'Veio pelo SDR ' || n end);
end $$;

-- ---------- concluir: Implantação > Carteira. Consultor, ADM ou Master ----------
create or replace function public.venda_concluir(p_cliente uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); c public.clientes; com boolean := public.sou_master() or exists (select 1 from clientes where id = p_cliente and consultor_id = auth.uid()); v numeric; h numeric; k text := p->>'cancel'; d date := (p->>'vence')::date; antes numeric; pg smallint := coalesce((p->>'paga')::smallint, 0);
begin
  if not public.venda_posso(p_cliente) then raise exception 'Só o consultor do cliente ou a Administração concluem a venda.'; end if;
  if not (r.fase = 'implantacao' or (r.fase = 'ganho' and r.fechado_em >= timestamptz '2026-12-16 00:00-03' and not exists (select 1 from vendas where cliente_id = p_cliente))) then
    raise exception '%', case when r.fase = 'ganho' then 'Esta venda já foi concluída.' else 'Leve o cliente para a Implantação antes de concluir a venda.' end; end if;
  if public.venda_paga(p_cliente) then raise exception 'Este cliente já gerou comissão uma vez. Fale com o Master.'; end if;
  select * into c from clientes where id = p_cliente; if c.consultor_id is null then raise exception 'Escolha o consultor antes de concluir.'; end if;
  antes := valor_br(coalesce(nullif(r.dados->>'valor',''), r.dados->'proposta'->>'vl')); v := antes; h := valor_br(r.dados->>'custo_hoje');
  if com then v := coalesce((p->>'valor')::numeric, v); h := coalesce((p->>'custo')::numeric, h); end if;
  if coalesce(v,0) <= 0 then raise exception '%', case when com then 'Preencha a mensalidade.' else 'Falta a mensalidade. Peça para o consultor preencher no cartão.' end; end if;
  if k is null or k not in ('sem','aviso','advogado') then raise exception 'Diga como o plano antigo foi cancelado.'; end if;
  if k = 'advogado' and coalesce(h,0) <= 0 then raise exception '%', case when com then 'Preencha quanto o cliente paga no plano que será cancelado.' else 'Falta o custo de hoje do cliente. Peça para o consultor preencher no cartão.' end; end if;
  if pg not in (0,50,100) then raise exception 'Escolha quanto das custas o cliente paga.'; end if;
  if d is null then raise exception 'Preencha o vencimento do 1º boleto.'; end if;
  if d < current_date - 120 or d > current_date + 180 then raise exception 'Confira o vencimento do 1º boleto.'; end if;
  delete from vendas where cliente_id = p_cliente;
  insert into vendas (cliente_id, consultor, pessoa, valor, custo_hoje, cancelamento, paga, custas, vence, concluida_por)
  values (p_cliente, c.consultor_id, (select x.id from pag_pessoas x join perfis f on lower(f.email) = lower(x.email) where f.id = c.consultor_id), v, coalesce(h,0), k, case when k = 'advogado' then pg else 0 end, venda_calcula(k, h), d, auth.uid());
  if antes is distinct from v and coalesce(antes,0) > 0 then perform rd_evento(p_cliente, 'etapa', 'Mensalidade mudou de ' || reais(antes) || ' para ' || reais(v)); end if;
  perform set_config('tp.venda', '1', true);
  update rd_cartoes set fase = 'ganho', retorno_em = null, fechado_em = coalesce(case when r.fase = 'ganho' then fechado_em end, now()), dados = dados || jsonb_build_object('valor', replace(reais(v), 'R$ ', '')) || case when h > 0 then jsonb_build_object('custo_hoje', replace(reais(h), 'R$ ', '')) else '{}' end, mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform set_config('tp.venda', '', true);
  perform rd_evento(p_cliente, 'etapa', 'Venda concluída: ' || reais(v) || ' por mês. 1º boleto vence em ' || to_char(d, 'DD/MM/YYYY'));
  update tarefas set status = 'feita', concluida_em = now(), concluida_por = auth.uid() where cliente_id = p_cliente and status in ('pendente','andamento') and (titulo like 'Implantação: %' or titulo like 'Contrato assinado: %');
end $$;

-- ---------- o cliente pagou o 1º boleto ----------
create or replace function public.venda_boleto(p_cliente uuid, p_doc uuid) returns void language plpgsql security definer set search_path = public as $$
declare v public.vendas; n text;
begin
  perform rd_pegar(p_cliente); if not public.venda_posso(p_cliente) then raise exception 'Só o consultor ou a Administração comprovam o boleto.'; end if;
  select * into v from vendas where cliente_id = p_cliente for update; if not found then raise exception 'Conclua a venda antes.'; end if;
  if v.cancelou_em is not null then raise exception 'Esta venda foi cancelada.'; end if;
  if venda_paga(p_cliente) then raise exception 'A comissão desta venda já foi paga. O comprovante não muda mais.'; end if;
  if p_doc is null then
    if not public.sou_master() then raise exception 'Só o Master tira o comprovante.'; end if;
    update vendas set boleto_em = null, boleto_por = null, boleto_doc = null where cliente_id = p_cliente; perform rd_evento(p_cliente, 'etapa', 'Comprovante do boleto retirado'); return; end if;
  select nome into n from documentos where id = p_doc and cliente_id = p_cliente; if n is null then raise exception 'Anexe o comprovante do boleto.'; end if;
  update vendas set boleto_em = coalesce(boleto_em, now()), boleto_por = auth.uid(), boleto_doc = p_doc where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', case when v.boleto_em is null then 'Cliente pagou o 1º boleto. Comprovante: ' else 'Comprovante do boleto trocado: ' end || n);
end $$;
create or replace function public.venda_vence(p_cliente uuid, p_vence date) returns void language plpgsql security definer set search_path = public as $$
declare v public.vendas;
begin
  perform rd_pegar(p_cliente); if not public.venda_posso(p_cliente) then raise exception 'Só o consultor ou a Administração mudam o vencimento.'; end if;
  select * into v from vendas where cliente_id = p_cliente and boleto_em is null and cancelou_em is null; if not found then raise exception 'Esta venda não espera mais o boleto.'; end if;
  if p_vence is null or p_vence < current_date - 120 or p_vence > current_date + 180 then raise exception 'Confira o vencimento do 1º boleto.'; end if;
  update vendas set vence = p_vence where cliente_id = p_cliente; perform rd_evento(p_cliente, 'etapa', 'Vencimento do 1º boleto: de ' || to_char(v.vence,'DD/MM/YYYY') || ' para ' || to_char(p_vence,'DD/MM/YYYY'));
end $$;

-- ---------- corrigir: só o Master, com motivo ----------
create or replace function public.venda_corrigir(p_cliente uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare v public.vendas; n public.vendas; m text := nullif(left(trim(coalesce(p->>'motivo','')),200),''); t text := '';
begin
  if not public.sou_master() then raise exception 'Só o Master corrige uma venda concluída.'; end if;
  select * into v from vendas where cliente_id = p_cliente for update; if not found then raise exception 'Venda não encontrada.'; end if;
  if venda_paga(p_cliente) then raise exception 'A comissão desta venda já foi paga. Use Ajustar no próximo pagamento.'; end if;
  if m is null then raise exception 'Escreva o motivo da correção.'; end if;
  n := v; n.valor := (p->>'valor')::numeric; n.custo_hoje := coalesce((p->>'custo')::numeric, 0); n.cancelamento := p->>'cancel'; n.paga := case when n.cancelamento = 'advogado' then coalesce((p->>'paga')::smallint, 0) else 0 end; n.vence := (p->>'vence')::date;
  if coalesce(n.valor,0) <= 0 then raise exception 'Preencha a mensalidade.'; end if;
  if n.cancelamento = 'advogado' and n.custo_hoje <= 0 then raise exception 'Preencha quanto o cliente paga no plano que será cancelado.'; end if;
  if n.vence is null then raise exception 'Preencha o vencimento do 1º boleto.'; end if;
  if (n.cancelamento, n.custo_hoje) is distinct from (v.cancelamento, v.custo_hoje) then n.custas := venda_calcula(n.cancelamento, n.custo_hoje); end if;
  update vendas set valor = n.valor, custo_hoje = n.custo_hoje, cancelamento = n.cancelamento, paga = n.paga, custas = n.custas, vence = n.vence where cliente_id = p_cliente;
  update rd_cartoes set dados = dados || jsonb_build_object('valor', replace(reais(n.valor), 'R$ ', ''), 'custo_hoje', case when n.custo_hoje > 0 then replace(reais(n.custo_hoje), 'R$ ', '') else '' end) where cliente_id = p_cliente;
  if n.valor <> v.valor then t := t || ' Mensalidade de ' || reais(v.valor) || ' para ' || reais(n.valor) || '.'; end if;
  if (n.custas, n.paga) is distinct from (v.custas, v.paga) then t := t || ' Custas de ' || reais(v.custas) || ' (cliente ' || v.paga || '%) para ' || reais(n.custas) || ' (cliente ' || n.paga || '%).'; end if;
  perform rd_evento(p_cliente, 'etapa', 'Venda corrigida.' || t || ' Motivo: ' || m);
end $$;

-- ---------- o cliente cancelou depois da venda ----------
create or replace function public.venda_cancelar(p_cliente uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); m text := nullif(left(trim(coalesce(p_motivo,'')),80),'');
begin
  if not public.venda_posso(p_cliente) then raise exception 'Só o consultor ou a Administração registram o cancelamento.'; end if;
  if m is null then raise exception 'Escolha o motivo.'; end if;
  update vendas set cancelou_em = now(), cancelou_por = auth.uid(), motivo = m where cliente_id = p_cliente and cancelou_em is null; if not found or r.fase <> 'ganho' then raise exception 'Esta venda não pode ser cancelada.'; end if;
  update rd_cartoes set fase = 'declinado', motivo = m, fechado_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Cliente cancelou depois da venda: ' || m);
end $$;
-- o Tom decide se desconta. O SDR só é descontado se ele marcar
create or replace function public.venda_descontar(p_cliente uuid, p_consultor boolean, p_sdr boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_tom() then raise exception 'Só o Tom decide o desconto.'; end if;
  if exists (select 1 from pagamentos g, jsonb_array_elements(g.itens) i where g.pago_em is not null and i->>'e' = p_cliente::text) then raise exception 'O desconto já foi feito em um pagamento.'; end if;
  update vendas set desconta = p_consultor, desconta_sdr = coalesce(p_sdr, false) where cliente_id = p_cliente and cancelou_em is not null; if not found then raise exception 'Esta venda não foi cancelada.'; end if;
  perform rd_evento(p_cliente, 'etapa', 'Cancelamento: ' || case when p_consultor then 'desconta do consultor' else 'não desconta do consultor' end || case when p_sdr then ' e do SDR' else '' end);
end $$;

-- ---------- quem lê o quê ----------
-- a situação da venda, para quem já vê o cliente
create or replace function public.vendas_lista() returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.ativo() then jsonb_build_object('regras', (select jsonb_build_object('custas', custas, 'custas_taxa', custas_taxa, 'custas_pct', custas_pct) from pag_regras),
    'l', coalesce((select jsonb_agg(jsonb_build_object('id', v.cliente_id, 'nome', c.nome, 'consultor', v.consultor, 'valor', v.valor, 'custo', v.custo_hoje, 'cancel', v.cancelamento, 'paga', v.paga, 'custas', public.venda_custas(v), 'vence', v.vence,
      'boleto', v.boleto_em, 'doc', v.boleto_doc, 'concluida', v.concluida_em, 'quem', (select nome from perfis where id = v.concluida_por), 'cancelou', v.cancelou_em, 'fechada', public.venda_paga(v.cliente_id)))
      from vendas v join clientes c on c.id = v.cliente_id where public.vejo_cliente(v.cliente_id)), '[]')) end $$;
-- os ganhos de quem está usando: só as vendas da própria pessoa, sem o fixo
create or replace function public.meus_ganhos() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.pag_pessoas;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  select x.* into p from pag_pessoas x join perfis f on lower(f.email) = lower(x.email) where f.id = auth.uid() and x.ativo;
  if p.id is null or p.alcance <> 'proprias' or p.variavel <> 'percentual' then return null; end if;
  return jsonb_build_object('pessoa', jsonb_build_object('id', p.id, 'nome', p.nome, 'grupo', p.grupo, 'variavel', p.variavel, 'alcance', p.alcance, 'pct', p.pct, 'desconto', p.desconto),
    'regras', (select jsonb_build_object('custas_pct', custas_pct, 'dias', dias) from pag_regras),
    'vendas', coalesce((select jsonb_agg(jsonb_build_object('id', v.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'vend', v.pessoa, 'em', v.concluida_em, 'dados', jsonb_build_object('valor', v.valor::text), 'custas', public.venda_custas(v), 'vence', v.vence, 'boleto', v.boleto_em,
        'cancelou', v.cancelou_em, 'desconta', v.desconta, 'pago_em', g.pago_em, 'itens', g.itens, 'estorno', e.volta) order by coalesce(v.boleto_em, v.concluida_em) desc)
      from vendas v join clientes c on c.id = v.cliente_id
      left join lateral (select x.pago_em, (select jsonb_agg(i) from jsonb_array_elements(x.itens) i where v.cliente_id::text in (i->>'c', i->>'k')) as itens from pagamentos x where x.pessoa = p.id and x.pago_em is not null and x.itens @> jsonb_build_array(jsonb_build_object('c', v.cliente_id)) limit 1) g on true
      left join lateral (select i->'v' as volta from pagamentos x, jsonb_array_elements(x.itens) i where x.pessoa = p.id and x.pago_em is not null and i->>'e' = v.cliente_id::text limit 1) e on true
      where v.pessoa = p.id), '[]'));
end $$;

create or replace function public.pag_quadro() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform pag_master();
  return jsonb_build_object(
    'regras', (select to_jsonb(g) - 'id' - 'mudou_por' from pag_regras g),
    'feriados', coalesce((select to_jsonb(feriados) from ajustes), '[]'),
    'pessoas', coalesce((select jsonb_agg(to_jsonb(p) - 'foto' || jsonb_build_object('membro', (select membro from perfis f where lower(f.email) = lower(p.email))) order by p.ativo desc, p.criado_em, p.nome) from pag_pessoas p), '[]'),
    'pagamentos', coalesce((select jsonb_agg(to_jsonb(x) - 'pago_por' || jsonb_build_object('quem', (select nome from perfis where id = x.pago_por)) order by x.ini) from pagamentos x), '[]'),
    -- só entra no pagamento a venda com o 1º boleto comprovado. O dia que conta é o da comprovação
    'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', v.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'em', v.boleto_em, 'sdr', r.sdr_pessoa, 'vend', v.pessoa,
        'consultor', (select nome from perfis where id = v.consultor), 'dados', jsonb_build_object('valor', v.valor::text), 'custas', public.venda_custas(v), 'doc', v.boleto_doc,
        'concluida', v.concluida_em, 'vence', v.vence, 'custo', v.custo_hoje, 'cancel', v.cancelamento, 'paga', v.paga, 'cancelou', v.cancelou_em, 'motivo', v.motivo, 'desconta', v.desconta, 'desconta_sdr', v.desconta_sdr) order by v.boleto_em)
      from vendas v join clientes c on c.id = v.cliente_id left join rd_cartoes r on r.cliente_id = v.cliente_id where v.boleto_em is not null), '[]'),
    'aguardando', coalesce((select jsonb_agg(jsonb_build_object('id', r.cliente_id, 'nome', c.nome, 'consultor', (select nome from perfis where id = coalesce(v.consultor, c.consultor_id)), 'vence', v.vence, 'valor', v.valor) order by v.vence nulls first)
      from rd_cartoes r join clientes c on c.id = r.cliente_id left join vendas v on v.cliente_id = r.cliente_id where r.fase = 'ganho' and v.boleto_em is null and v.cancelou_em is null and (v.cliente_id is not null or r.fechado_em >= timestamptz '2026-12-16 00:00-03')), '[]'));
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
  if coalesce((p->>'custas')::numeric,0) < 0 or coalesce((p->>'custas_pct')::numeric,0) not between 0 and 100 or coalesce((p->>'custas_taxa')::numeric,0) not between 0 and 100 then raise exception 'Confira as custas do advogado.'; end if;
  update pag_regras set custas = coalesce((p->>'custas')::numeric, custas), custas_taxa = coalesce((p->>'custas_taxa')::numeric, custas_taxa), custas_pct = coalesce((p->>'custas_pct')::numeric, custas_pct), dias = d, lembrar = (p->>'lembrar')::smallint, faixas = jsonb_build_object('limites', f->'limites', 'junior', f->'junior', 'pleno', f->'pleno', 'senior', f->'senior'), mudou_em = now(), mudou_por = auth.uid() where id;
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
    traz = coalesce((p->>'traz')::boolean, traz), inicio = coalesce((p->>'inicio')::date, inicio), ativo = coalesce((p->>'ativo')::boolean, ativo),
    saiu_em = case when coalesce((p->>'ativo')::boolean, ativo) then null else coalesce(saiu_em, (now() at time zone 'America/Sao_Paulo')::date) end where id = v;
  if not found then raise exception 'Pessoa não encontrada.'; end if;
  return v;
end $$;

-- o comprovante do boleto não pode ser apagado enquanto vale para uma venda
create or replace function public.doc_de_venda() returns trigger language plpgsql security definer set search_path = public as $$
begin if exists (select 1 from vendas where boleto_doc = old.id) then raise exception 'Este arquivo é o comprovante do boleto da venda e não pode ser apagado.'; end if; return old; end $$;
drop trigger if exists doc_de_venda on public.documentos;
create trigger doc_de_venda before delete on public.documentos for each row execute function public.doc_de_venda();
-- as custas agora vêm da venda
drop function if exists public.pag_custas_salvar(uuid, numeric, numeric);

do $$ declare f text; begin
  foreach f in array array['doc_de_venda()','venda_paga(uuid)','venda_posso(uuid)','venda_custas(public.vendas)','venda_calcula(text,numeric)'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['venda_concluir(uuid,jsonb)','venda_boleto(uuid,uuid)','venda_vence(uuid,date)','venda_corrigir(uuid,jsonb)','venda_cancelar(uuid,text)','venda_descontar(uuid,boolean,boolean)','vendas_lista()','meus_ganhos()','pag_quadro()','pag_regras_salvar(jsonb)','pag_pessoa_salvar(jsonb)','rd_fase(uuid,text,timestamptz,text,text)','rd_salvar(uuid,jsonb)','rd_declinar(uuid,text)','rd_excluir(uuid)','rd_sdr(uuid,uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
