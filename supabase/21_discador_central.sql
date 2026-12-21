-- =====================================================================
-- Ecossistema TP 2.13 · Discador próprio, fase 1: central
-- Requer 20. Pode rodar mais de uma vez. Não muda nenhum dado.
-- A ponte da central ouve as mudanças em perfis: quem é desligado em Acessos (ou perde o ramal)
-- perde o telefone na hora, mesmo com o programa aberto. Quem já está ativo vê os perfis pela regra perfis_ler.
-- =====================================================================
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.perfis; exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------- só a ponte (service_role) ----------
-- saída: a central só completa a ligação se o X-Ligacao for uma ligação aberta, de até 2 minutos,
-- de quem é dono do ramal que está discando e para o número discado
create or replace function public.ligacao_autorizar(p_id uuid, p_ramal text, p_numero text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ligacoes l join perfis p on p.id = l.quem
    where l.id = p_id and l.canal = 'central' and l.direcao = 'saida' and l.fim is null
      and l.inicio > now() - interval '2 minutes' and l.numero = public.fone_normal(p_numero)
      and p.ativo and p.ramal = p_ramal) $$;

-- entrada: a ligação nasce quando chega, com protocolo, no dono do DID (sem dono: o ramal que toca primeiro).
-- Sem atendimento ela fica com esse dono (ligação perdida aparece); quem atender passa a ser o dono
create or replace function public.ligacao_entrada(p_numero text, p_did text, p_ramal text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q uuid; l public.ligacoes;
begin
  select id into q from perfis where ativo and did is not null and did = public.fone_normal(p_did) limit 1;
  if q is null then select id into q from perfis where ativo and ramal = p_ramal limit 1; end if;
  if q is null then return null; end if;
  insert into ligacoes (protocolo, quem, numero, direcao, canal)
  values (public.proximo_protocolo(), q, public.fone_normal(p_numero), 'entrada', 'central') returning * into l;
  return jsonb_build_object('id', l.id, 'protocolo', l.protocolo);
end $$;

create or replace function public.ligacao_entrada_atendeu(p_id uuid, p_ramal text, p_atendeu timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
declare q uuid;
begin
  select id into q from perfis where ativo and ramal = p_ramal limit 1;
  if q is null then return false; end if;
  update ligacoes set quem = q, atendeu_em = coalesce(atendeu_em, greatest(coalesce(p_atendeu, now()), inicio))
   where id = p_id and direcao = 'entrada' and canal = 'central' and fim is null;
  return found;
end $$;

do $$ declare f text; begin
  foreach f in array array['ligacao_autorizar(uuid,text,text)','ligacao_entrada(text,text,text)','ligacao_entrada_atendeu(uuid,text,timestamptz)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;
notify pgrst, 'reload schema';
