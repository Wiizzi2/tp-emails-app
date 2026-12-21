-- 2.13 Discador · próximo da lista (23): a regra "3 tentativas em 7 dias" fica num lugar só e a base escolhe o próximo contato.
-- Pode rodar mais de uma vez. Rode depois do 20, 21 e 22. (Se rodar o 20 de novo, rode este outra vez: ele reescreve ligacao_iniciar com a regra única.)

-- quantas ligações de lista este número recebeu nos últimos 7 dias, em todas as listas. Usada por ligacao_iniciar e lista_proximo
create or replace function public.tentativas_7d(p_numero text) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from ligacoes where numero = p_numero and contato_id is not null and inicio > now() - interval '7 days' $$;
revoke all on function public.tentativas_7d(text) from public, anon, authenticated;

create or replace function public.ligacao_iniciar(p_numero text, p_cliente uuid default null, p_contato uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n text := public.fone_normal(p_numero); k public.lista_contatos; l public.ligacoes;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  if n is null then raise exception 'Confira o número: falta o DDD ou sobram números.'; end if;
  if p_cliente is not null and not public.vejo_cliente(p_cliente) then raise exception 'Este cliente não está com você.'; end if;
  if p_contato is not null then
    if coalesce(public.meu_papel() in ('adm','select'), false) and not public.sou_master() then raise exception 'A Administração e o TP Select não ligam de listas.'; end if;
    select c.* into k from lista_contatos c join listas x on x.id = c.lista_id where c.id = p_contato and x.dono = auth.uid() for update of c;
    if k.id is null then raise exception 'Este contato não está nas suas listas.'; end if;
    n := k.numero;
    if exists (select 1 from nao_ligar where numero = n) then raise exception 'Este número pediu para não receber mais ligações.'; end if;
    if public.tentativas_7d(n) >= 3 then raise exception 'Este número já teve 3 tentativas nos últimos 7 dias.'; end if;
    if not public.hora_de_lista(now()) then raise exception 'Ligações de lista só em dias úteis, das 9h às 18h.'; end if;
    update lista_contatos set tentativas = tentativas + 1, ultima_em = now() where id = k.id;
    if p_cliente is null and k.cliente_id is not null and public.vejo_cliente(k.cliente_id) then p_cliente := k.cliente_id; end if;
  end if;
  insert into ligacoes (protocolo, quem, cliente_id, contato_id, numero, direcao, canal)
  values (public.proximo_protocolo(), auth.uid(), p_cliente, p_contato, n, 'saida', 'central') returning * into l;
  return jsonb_build_object('id', l.id, 'protocolo', l.protocolo);
end $$;


-- o próximo contato da lista: sem cliente, fora do "não ligar mais", com menos de 3 tentativas na semana (em qualquer lista);
-- menos tentativas primeiro, depois a última ligação mais antiga (quem nunca recebeu vem antes). Só o dono da lista
create or replace function public.lista_proximo(p_lista uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k public.lista_contatos;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  if coalesce(public.meu_papel() in ('adm','select'), false) and not public.sou_master() then raise exception 'A Administração e o TP Select não ligam de listas.'; end if;
  if not exists (select 1 from listas where id = p_lista and dono = auth.uid()) then raise exception 'Esta lista não está nas suas listas.'; end if;
  select c.* into k from lista_contatos c
   where c.lista_id = p_lista and c.cliente_id is null
     and not exists (select 1 from nao_ligar n where n.numero = c.numero)
     and public.tentativas_7d(c.numero) < 3
   order by c.tentativas asc, c.ultima_em asc nulls first, c.id limit 1;
  return jsonb_build_object('fora_horario', not public.hora_de_lista(now()),
    'contato', case when k.id is null then null else jsonb_build_object('id', k.id, 'numero', k.numero, 'dados', k.dados, 'tentativas', k.tentativas) end);
end $$;

revoke all on function public.lista_proximo(uuid) from public, anon;
grant execute on function public.lista_proximo(uuid) to authenticated;

-- uma consulta só para a tela de listas: total, já ligados e virados clientes de cada lista que a pessoa vê (a RLS de listas decide quais)
create or replace function public.listas_contagem() returns table (lista_id uuid, total int, ligados int, clientes int)
language sql stable security invoker set search_path = public as $$
  select c.lista_id, count(*)::int, (count(*) filter (where c.tentativas > 0))::int, (count(*) filter (where c.cliente_id is not null))::int
  from lista_contatos c where c.lista_id in (select id from listas) group by c.lista_id $$;
revoke all on function public.listas_contagem() from public, anon;
grant execute on function public.listas_contagem() to authenticated;
notify pgrst, 'reload schema';
