-- =====================================================================
-- Ecossistema TP 2.12 · Lote A: permissões e dados. Requer 01 a 17. Pode rodar mais de uma vez.
-- =====================================================================

-- documentos: anexar e apagar com o mesmo acesso de abrir
drop policy if exists documentos_por on public.documentos;
create policy documentos_por on public.documentos for insert to authenticated with check (public.mexo_cliente(cliente_id) and enviado_por = auth.uid());
drop policy if exists documentos_tirar on public.documentos;
create policy documentos_tirar on public.documentos for delete to authenticated using (public.mexo_cliente(cliente_id) and public.apago_documento(enviado_por));

-- demandas: a ADM responde, mas não reescreve o pedido
CREATE OR REPLACE FUNCTION public.antes_tarefa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- quem não pediu a demanda muda só a situação, a resposta e o prazo
  if tg_op = 'UPDATE' and auth.uid() is not null and old.criado_por is distinct from auth.uid() and (to_jsonb(new) - array['status','resposta','urgencia','prazo','alerta_em','pausada_em','pausa_seg','iniciada_em','iniciada_por','concluida_em','concluida_por','atualizada_em','atualizada_por']) <> (to_jsonb(old) - array['status','resposta','urgencia','prazo','alerta_em','pausada_em','pausa_seg','iniciada_em','iniciada_por','concluida_em','concluida_por','atualizada_em','atualizada_por']) then raise exception 'A ADM muda só a situação e a resposta.'; end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status or new.resposta is distinct from old.resposta then
    new.atualizada_em := now(); new.atualizada_por := coalesce(auth.uid(), new.atualizada_por);
  end if;
  return new;
end $function$;

-- quantos clientes abertos estão no nome de alguém
create or replace function public.abertos_de(p_email text) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from clientes c join perfis f on f.id = c.consultor_id join rd_cartoes r on r.cliente_id = c.id
  where lower(f.email) = lower(trim(p_email)) and r.fase not in ('ganho','declinado') $$;
create or replace function public.rd_equipe_salvar(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p->>'email',''))); v_papel text := p->>'papel'; v_nome text := nullif(trim(coalesce(p->>'nome','')),'');
        v_ativo boolean := coalesce((p->>'ativo')::boolean, true); v_master boolean := coalesce((p->>'master')::boolean, false);
begin
  if not public.sou_master() then raise exception 'Só o Master muda os acessos.'; end if;
  -- quem sai só sai depois que os clientes abertos tiverem outro dono. A Carteira continua no nome dela
  if not v_ativo and public.abertos_de(v_email) > 0 then raise exception 'Redistribua os % % antes de desligar.', public.abertos_de(v_email), case when public.abertos_de(v_email) = 1 then 'cliente aberto' else 'clientes abertos' end; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o e-mail.'; end if;
  if v_nome is null then raise exception 'Preencha o nome.'; end if;
  if v_papel is null or v_papel not in ('consultor','gestor','sdr','adm','select') then raise exception 'Escolha o perfil.'; end if;
  if v_email = (select email from perfis where id = auth.uid()) and not (v_ativo and v_master) then raise exception 'Você não pode tirar o seu próprio acesso Master.'; end if;
  insert into equipe (email, nome, membro, area, papel, ativo, master, lider_sdr)
  values (v_email, v_nome, coalesce(nullif(p->>'membro',''), split_part(v_email,'@',1)), case when v_papel in ('adm','select') then 'adm' else 'com' end, v_papel, v_ativo, v_master, coalesce((p->>'lider_sdr')::boolean, false) and v_papel = 'consultor')
  on conflict (email) do update set nome = excluded.nome, area = excluded.area, papel = excluded.papel, ativo = excluded.ativo, master = excluded.master, lider_sdr = case when p ? 'lider_sdr' then excluded.lider_sdr else equipe.lider_sdr and v_papel = 'consultor' end;
end $$;

-- cliente criado por e-mail entra no RD, na fila do gestor quando não tem consultor
CREATE OR REPLACE FUNCTION public.registrar_envio(p_cliente jsonb, p_modelo text, p_assunto text, p_dados jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  eu public.perfis; c public.clientes; e public.envios;
  v_cnpj text := nullif(public.doc_limpo(p_cliente->>'cnpj'),'');
  v_email text := nullif(lower(trim(coalesce(p_cliente->>'email',''))),'');
  v_nome text := nullif(trim(coalesce(p_cliente->>'nome','')),'');
  novo boolean := false; t jsonb; d jsonb; tid uuid;
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Acesso não liberado para este usuário.'; end if;
  if p_modelo is null or p_modelo = '' then raise exception 'Modelo não informado.'; end if;

  if nullif(p_cliente->>'id','') is not null then
    select * into c from clientes where id = (p_cliente->>'id')::uuid;
  end if;
  if c.id is null and v_cnpj is not null then
    select * into c from clientes where public.doc_limpo(cnpj) = v_cnpj limit 1;
  end if;
  if c.id is null and v_email is not null then
    select * into c from clientes where lower(email) = v_email order by created_at limit 1;
  end if;
  if c.id is null and v_nome is not null then
    select * into c from clientes where lower(nome) = lower(v_nome) and (cnpj is null or cnpj = '') and (email is null or email = '') order by created_at limit 1;
  end if;

  if c.id is null then
    if v_nome is null then raise exception 'Informe o nome do cliente ou da empresa.'; end if;
    insert into clientes (nome, contato, cnpj, email, telefone, operadora, plano, consultor_id, criado_por)
    values (v_nome, nullif(p_cliente->>'contato',''), nullif(p_cliente->>'cnpj',''), v_email, nullif(p_cliente->>'telefone',''),
            nullif(p_cliente->>'operadora',''), nullif(p_cliente->>'plano',''),
            case when eu.papel = 'consultor' then eu.id end, eu.id)
    returning * into c;
    novo := true;
    insert into rd_cartoes (cliente_id, fase, criado_por) values (c.id, 'leads', eu.id);
    insert into eventos (cliente_id, tipo, descricao, autor) values (c.id, 'cadastro', 'Cliente cadastrado · ' || c.codigo, eu.id);
  else
    -- completa o que faltava, sem apagar o que já existe
    update clientes set
      contato   = coalesce(contato,   nullif(p_cliente->>'contato','')),
      cnpj      = coalesce(nullif(cnpj,''),  nullif(p_cliente->>'cnpj','')),
      email     = coalesce(nullif(email,''), v_email),
      telefone  = coalesce(telefone,  nullif(p_cliente->>'telefone','')),
      operadora = coalesce(nullif(p_cliente->>'operadora',''), operadora),
      plano     = coalesce(nullif(p_cliente->>'plano',''), plano),
      consultor_id = coalesce(consultor_id, case when eu.papel = 'consultor' then eu.id end),
      updated_at = now()
    where id = c.id returning * into c;
  end if;

  -- cliente antigo sem cartão também entra no RD
  if not exists (select 1 from rd_cartoes where cliente_id = c.id) and not public.rd_dia_a_dia(c.id) then insert into rd_cartoes (cliente_id, fase, criado_por) values (c.id, 'leads', eu.id); end if;

  insert into envios (cliente_id, modelo, assunto, enviado_por, dados)
  values (c.id, p_modelo, p_assunto, eu.id, coalesce(p_dados,'{}') - 'senha')   -- senha nunca fica gravada
  returning * into e;

  -- repasse de implantação: grava as vidas (substitui a lista anterior)
  if p_modelo = 'repasse' and jsonb_typeof(p_dados->'lista') = 'array' then
    delete from beneficiarios where cliente_id = c.id;
    for t in select * from jsonb_array_elements(p_dados->'lista') loop
      insert into beneficiarios (cliente_id, nome, nascimento, vinculo, email, telefone, valor)
      values (c.id, coalesce(nullif(t->>'nome',''),'(sem nome)'), nullif(t->>'nasc','')::date, t->>'t',
              nullif(t->>'email',''), nullif(t->>'tel',''), public.valor_br(t->>'vl'))
      returning id into tid;
      for d in select * from jsonb_array_elements(coalesce(t->'deps','[]')) loop
        insert into beneficiarios (cliente_id, titular_id, nome, nascimento, vinculo, parentesco, valor)
        values (c.id, tid, coalesce(nullif(d->>'nome',''),'(sem nome)'), nullif(d->>'nasc','')::date, 'Dependente', d->>'par', public.valor_br(d->>'vl'));
      end loop;
    end loop;
  end if;

  return jsonb_build_object('cliente', to_jsonb(c), 'envio_id', e.id, 'novo', novo);
end $function$;
insert into public.rd_cartoes (cliente_id, fase, criado_por) select c.id, 'leads', c.criado_por from public.clientes c where not exists (select 1 from public.rd_cartoes r where r.cliente_id = c.id) and not public.rd_dia_a_dia(c.id);   -- cliente do dia a dia continua fora

revoke all on function public.abertos_de(text) from public, anon; grant execute on function public.abertos_de(text) to authenticated;
revoke all on function public.registrar_envio(jsonb,text,text,jsonb) from public, anon; grant execute on function public.registrar_envio(jsonb,text,text,jsonb) to authenticated;
notify pgrst, 'reload schema';
