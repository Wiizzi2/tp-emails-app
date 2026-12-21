-- =====================================================================
-- Ecossistema TP 2.13 · Discador próprio, fase 1: base das ligações
-- Requer 01 a 19. Pode rodar mais de uma vez. Não mexe em nenhum cliente, cartão ou pagamento que já existe.
-- Ligações, protocolos, "não ligar mais", listas e o painel. O áudio fica no servidor da central; aqui só o caminho.
-- Ramal, número e WhatsApp de cada pessoa entram pelo programa (Acessos), nunca por arquivo no GitHub.
-- =====================================================================

-- ---------- 1) ramal, número (DID) e WhatsApp de cada pessoa ----------
alter table public.equipe add column if not exists ramal text unique;
alter table public.equipe add column if not exists did text unique;
alter table public.equipe add column if not exists whatsapp text;
alter table public.perfis add column if not exists ramal text unique;
alter table public.perfis add column if not exists did text unique;
alter table public.perfis add column if not exists whatsapp text;

-- telefone no formato +55DDDNÚMERO; sem DDD, curto, longo ou de fora do Brasil volta vazio
create or replace function public.fone_normal(t text) returns text language plpgsql immutable set search_path = public as $$
declare d text := regexp_replace(coalesce(t,''), '\D', '', 'g');
begin
  if ltrim(coalesce(t,'')) like '+%' then
    if d !~ '^55' then return null; end if;
    d := substr(d, 3);
  else
    d := ltrim(d, '0');                                    -- 011 9…
    if length(d) in (12, 13) and d ~ '^55' then d := substr(d, 3); end if;
  end if;
  if d ~ '^[1-9][1-9]9[0-9]{8}$' or d ~ '^[1-9][1-9][2-5][0-9]{7}$' then return '+55' || d; end if;   -- celular com 9, ou fixo
  return null;
end $$;

create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.equipe;
begin
  select * into e from public.equipe where email = lower(new.email);
  insert into public.perfis (id, email, nome, membro, area, papel, ativo, master, lider_sdr, ramal, did, whatsapp)
  values (new.id, lower(new.email), coalesce(e.nome, new.email), e.membro,
          coalesce(e.area,'com'), coalesce(e.papel,'consultor'), coalesce(e.ativo,false), coalesce(e.master,false), coalesce(e.lider_sdr,false), e.ramal, e.did, e.whatsapp)
  on conflict (id) do nothing;
  return new;
end $$;
create or replace function public.sincronizar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.perfis set nome = new.nome, membro = new.membro, area = new.area,
         papel = new.papel, ativo = new.ativo, master = new.master, lider_sdr = new.lider_sdr, ramal = new.ramal, did = new.did, whatsapp = new.whatsapp
   where email = new.email;
  return new;
end $$;
drop function if exists public.rd_equipe();
create function public.rd_equipe() returns table (email text, nome text, membro text, area text, papel text, ativo boolean, master boolean, tem_login boolean, lider_sdr boolean, ramal text, did text, whatsapp text) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.sou_master() then raise exception 'Só o Master vê os acessos.'; end if;
  return query select e.email, e.nome, e.membro, e.area, e.papel, e.ativo, e.master, exists (select 1 from perfis p where p.email = e.email), e.lider_sdr, e.ramal, e.did, e.whatsapp from equipe e order by e.ativo desc, e.nome;
end $$;
create or replace function public.rd_equipe_salvar(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p->>'email',''))); v_papel text := p->>'papel'; v_nome text := nullif(trim(coalesce(p->>'nome','')),'');
        v_ativo boolean := coalesce((p->>'ativo')::boolean, true); v_master boolean := coalesce((p->>'master')::boolean, false);
        v_ramal text := nullif(trim(coalesce(p->>'ramal','')),''); v_did text := public.fone_normal(p->>'did'); v_wpp text := public.fone_normal(p->>'whatsapp');
begin
  if not public.sou_master() then raise exception 'Só o Master muda os acessos.'; end if;
  -- quem sai só sai depois que os clientes abertos tiverem outro dono. A Carteira continua no nome dela
  if not v_ativo and public.abertos_de(v_email) > 0 then raise exception 'Redistribua os % % antes de desligar.', public.abertos_de(v_email), case when public.abertos_de(v_email) = 1 then 'cliente aberto' else 'clientes abertos' end; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o e-mail.'; end if;
  if v_nome is null then raise exception 'Preencha o nome.'; end if;
  if v_papel is null or v_papel not in ('consultor','gestor','sdr','adm','select') then raise exception 'Escolha o perfil.'; end if;
  if v_email = (select email from perfis where id = auth.uid()) and not (v_ativo and v_master) then raise exception 'Você não pode tirar o seu próprio acesso Master.'; end if;
  -- telefone: ramal, número próprio e WhatsApp (o SMS usa o geral da TP quando falta)
  if v_ramal is not null and v_ramal !~ '^[0-9]{3,6}$' then raise exception 'O ramal tem de 3 a 6 números.'; end if;
  if v_did is null and nullif(trim(coalesce(p->>'did','')),'') is not null then raise exception 'Confira o número da pessoa: falta o DDD ou sobram números.'; end if;
  if v_wpp is null and nullif(trim(coalesce(p->>'whatsapp','')),'') is not null then raise exception 'Confira o WhatsApp: falta o DDD ou sobram números.'; end if;
  if v_ramal is not null and exists (select 1 from equipe where ramal = v_ramal and email <> v_email) then raise exception 'Este ramal já é de outra pessoa.'; end if;
  if v_did is not null and exists (select 1 from equipe where did = v_did and email <> v_email) then raise exception 'Este número já é de outra pessoa.'; end if;
  insert into equipe (email, nome, membro, area, papel, ativo, master, lider_sdr, ramal, did, whatsapp)
  values (v_email, v_nome, coalesce(nullif(p->>'membro',''), split_part(v_email,'@',1)), case when v_papel in ('adm','select') then 'adm' else 'com' end, v_papel, v_ativo, v_master, coalesce((p->>'lider_sdr')::boolean, false) and v_papel = 'consultor', v_ramal, v_did, v_wpp)
  on conflict (email) do update set nome = excluded.nome, area = excluded.area, papel = excluded.papel, ativo = excluded.ativo, master = excluded.master, lider_sdr = case when p ? 'lider_sdr' then excluded.lider_sdr else equipe.lider_sdr and v_papel = 'consultor' end,
    -- programa antigo, sem os campos: fica como estava
    ramal = case when p ? 'ramal' then excluded.ramal else equipe.ramal end, did = case when p ? 'did' then excluded.did else equipe.did end, whatsapp = case when p ? 'whatsapp' then excluded.whatsapp else equipe.whatsapp end;
end $$;

-- ---------- 2) tabelas ----------
-- um protocolo por ligação: TP + AAMMDD + - + 4 dígitos, contando por dia de São Paulo
create table if not exists public.protocolos_dia (dia date primary key, n int not null);
create table if not exists public.nao_ligar (numero text primary key, por uuid references public.perfis(id) on delete set null, em timestamptz not null default now());
create table if not exists public.listas (
  id uuid primary key default gen_random_uuid(), nome text not null check (length(trim(nome)) between 1 and 120),
  dono uuid not null references public.perfis(id), criada_em timestamptz not null default now()
);
create table if not exists public.lista_contatos (
  id uuid primary key default gen_random_uuid(), lista_id uuid not null references public.listas(id) on delete cascade,
  numero text not null, dados jsonb not null default '{}', tentativas int not null default 0, ultima_em timestamptz,
  cliente_id uuid references public.clientes(id) on delete set null, unique (lista_id, numero)
);
create index if not exists lista_contatos_numero_ix on public.lista_contatos (numero);
-- o registro da ligação fica mesmo se a pessoa sair da TP
create table if not exists public.ligacoes (
  id uuid primary key default gen_random_uuid(), protocolo text unique not null,
  quem uuid not null references public.perfis(id),
  cliente_id uuid references public.clientes(id) on delete set null, contato_id uuid references public.lista_contatos(id) on delete set null,
  numero text, direcao text not null check (direcao in ('saida','entrada','registro')), canal text not null default 'central' check (canal in ('central','whatsapp','celular')),
  operadora text, protocolo_operadora text, assunto text,
  inicio timestamptz not null default now(), atendeu_em timestamptz, fim timestamptz, duracao_s int check (duracao_s >= 0),
  resultado text check (resultado in ('conversou','nao_atendeu','caixa','errado','retornar','nao_ligar')), retorno_em timestamptz, nota text,
  gravacao text, apagar_em date
);
-- a conversa que criou o cliente no RD (o painel conta só estas)
alter table public.ligacoes add column if not exists criou_cliente boolean not null default false;
create index if not exists ligacoes_quem_ix on public.ligacoes (quem, inicio);
create index if not exists ligacoes_cliente_ix on public.ligacoes (cliente_id);
create index if not exists ligacoes_numero_ix on public.ligacoes (numero, inicio);
create index if not exists ligacoes_apagar_ix on public.ligacoes (apagar_em) where gravacao is not null;

-- ---------- 3) quem lê e quem ouve ----------
-- a própria pessoa; o Master todas; gestor, gestora dos SDRs, ADM e TP Select as dos clientes que já veem
create or replace function public.vejo_ligacao(p_quem uuid, p_cliente uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.ativo() and (p_quem = auth.uid() or public.sou_master()
    or (p_cliente is not null and (coalesce(public.meu_papel() in ('gestor','adm','select'), false) or public.sou_lider_sdr()) and public.vejo_cliente(p_cliente))) $$;
create or replace function public.posso_ouvir(p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select public.vejo_ligacao(quem, cliente_id) and gravacao is not null and (apagar_em is null or apagar_em > (now() at time zone 'America/Sao_Paulo')::date)
    from ligacoes where id = p_id), false) $$;

alter table public.ligacoes enable row level security; alter table public.protocolos_dia enable row level security; alter table public.nao_ligar enable row level security;
alter table public.listas enable row level security; alter table public.lista_contatos enable row level security;
revoke all on public.ligacoes, public.protocolos_dia, public.nao_ligar, public.listas, public.lista_contatos from public, anon, authenticated;
grant select on public.ligacoes, public.nao_ligar, public.listas, public.lista_contatos to authenticated;
drop policy if exists ligacoes_ler on public.ligacoes;
create policy ligacoes_ler on public.ligacoes for select to authenticated using (public.vejo_ligacao(quem, cliente_id));
drop policy if exists nao_ligar_ler on public.nao_ligar;
create policy nao_ligar_ler on public.nao_ligar for select to authenticated using (public.ativo());
-- cada lista tem um dono; o gestor e o Master distribuem
drop policy if exists listas_ler on public.listas;
create policy listas_ler on public.listas for select to authenticated using (public.ativo() and (dono = auth.uid() or public.pode_distribuir()));
drop policy if exists lista_contatos_ler on public.lista_contatos;
create policy lista_contatos_ler on public.lista_contatos for select to authenticated using (exists (select 1 from listas x where x.id = lista_id and public.ativo() and (x.dono = auth.uid() or public.pode_distribuir())));

-- ---------- 4) protocolo e horário das listas ----------
-- o insert … on conflict trava a linha do dia: duas ligações ao mesmo tempo saem com números seguidos, sem repetir
create or replace function public.proximo_protocolo() returns text language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'America/Sao_Paulo')::date; v int;
begin
  insert into protocolos_dia as p (dia, n) values (d, 1) on conflict (dia) do update set n = p.n + 1 returning p.n into v;
  return 'TP' || to_char(d, 'YYMMDD') || '-' || case when v > 9999 then v::text else lpad(v::text, 4, '0') end;
end $$;
-- listas (e o automático da fase 2): dias úteis das 9h às 18h, sem feriados. Ligação manual e retorno ficam livres
create or replace function public.hora_de_lista(t timestamptz) returns boolean language sql stable set search_path = public as $$
  select public.dia_util((t at time zone 'America/Sao_Paulo')::date) and (t at time zone 'America/Sao_Paulo')::time >= '09:00' and (t at time zone 'America/Sao_Paulo')::time < '18:00' $$;

-- ---------- 5) ligar, fechar, marcar o resultado, registrar ----------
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
    if (select count(*) from ligacoes where numero = n and contato_id is not null and inicio > now() - interval '7 days') >= 3 then raise exception 'Este número já teve 3 tentativas nos últimos 7 dias.'; end if;
    if not public.hora_de_lista(now()) then raise exception 'Ligações de lista só em dias úteis, das 9h às 18h.'; end if;
    update lista_contatos set tentativas = tentativas + 1, ultima_em = now() where id = k.id;
    if p_cliente is null and k.cliente_id is not null and public.vejo_cliente(k.cliente_id) then p_cliente := k.cliente_id; end if;
  end if;
  insert into ligacoes (protocolo, quem, cliente_id, contato_id, numero, direcao, canal)
  values (public.proximo_protocolo(), auth.uid(), p_cliente, p_contato, n, 'saida', 'central') returning * into l;
  return jsonb_build_object('id', l.id, 'protocolo', l.protocolo);
end $$;

-- só a ponte (service_role): fecha com a duração real, também quando a internet cai. O resultado fica para a pessoa marcar
create or replace function public.ligacao_central(p_id uuid, p_atendeu timestamptz, p_fim timestamptz, p_gravacao text) returns void
language plpgsql security definer set search_path = public as $$
declare l public.ligacoes; f timestamptz; a timestamptz; g text := nullif(left(trim(coalesce(p_gravacao,'')),300),'');
begin
  select * into l from ligacoes where id = p_id for update;
  if l.id is null then raise exception 'Ligação não encontrada.'; end if;
  if l.canal <> 'central' then raise exception 'Só ligações da central têm atendimento e gravação.'; end if;
  -- evento repetido ou atrasado não apaga o que já veio; relógio adiantado não deixa horário antes do início
  a := coalesce(p_atendeu, l.atendeu_em); if a is not null then a := greatest(a, l.inicio); end if;
  f := greatest(coalesce(p_fim, l.fim, now()), l.inicio, coalesce(a, l.inicio));
  g := coalesce(g, l.gravacao);
  update ligacoes set atendeu_em = a, fim = f,
    duracao_s = case when a is null then 0 else greatest(0, round(extract(epoch from (f - a))))::int end,
    gravacao = g, apagar_em = case when g is not null then ((l.inicio at time zone 'America/Sao_Paulo')::date + interval '1 year')::date end
  where id = p_id;
end $$;

-- o que cada resultado faz no RD, nas listas e no "não ligar mais". Roda como o dono da ligação
create or replace function public.ligacao_efeitos(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare l public.ligacoes; eu public.perfis; k public.lista_contatos; cid uuid; v_doc text; v_email text; res jsonb; f text; dono uuid;
begin
  select * into l from ligacoes where id = p_id;
  select * into eu from perfis where id = l.quem;
  if l.resultado = 'nao_ligar' and l.numero ~ '^\+55' then insert into nao_ligar (numero, por) values (l.numero, l.quem) on conflict (numero) do nothing; end if;
  -- conversou com contato de lista: vira cliente no RD. ADM e TP Select não criam
  if l.resultado = 'conversou' and l.contato_id is not null and eu.papel in ('sdr','consultor','gestor') then
    select * into k from lista_contatos where id = l.contato_id for update;
    cid := k.cliente_id;
    if cid is null then
      v_doc := public.doc_limpo(k.dados->>'cnpj'); if length(v_doc) not in (11,14) then v_doc := ''; end if;
      v_email := nullif(lower(trim(coalesce(k.dados->>'email',''))),'');
      -- já existe com o mesmo telefone, CNPJ ou e-mail: liga a ele, sem duplicar
      select id into cid from clientes where public.fone_normal(telefone) = k.numero order by created_at limit 1;
      if cid is null and v_doc <> '' then select id into cid from clientes where public.doc_limpo(cnpj) = v_doc limit 1; end if;
      if cid is null and v_email is not null then select id into cid from clientes where lower(email) = v_email order by created_at limit 1; end if;
      if cid is not null then
        -- de outra pessoa: avisa quem distribui e não liga ao contato nem à ligação
        if not public.vejo_cliente(cid) then insert into tentativas_dup (cliente_id, quem) values (cid, l.quem) on conflict do nothing; cid := null; end if;
      else
        res := public.rd_cadastrar(jsonb_strip_nulls(jsonb_build_object(
          'nome', coalesce(nullif(trim(k.dados->>'nome'),''), nullif(trim(k.dados->>'empresa'),''), 'Contato ' || k.numero),
          'cnpj', nullif(k.dados->>'cnpj','')::text, 'email', v_email, 'telefone', k.numero, 'contato', nullif(trim(k.dados->>'socio'),''),
          'fase', case when eu.papel = 'sdr' then 'sdr' else 'negociacao' end,
          'consultor_id', case when eu.papel <> 'sdr' then eu.id end)) - case when v_doc = '' then 'cnpj' else '' end);
        cid := (res->>'cliente_id')::uuid;
        if cid is not null then update ligacoes set criou_cliente = true where id = l.id; end if;
      end if;
      if cid is not null then update lista_contatos set cliente_id = cid where id = k.id; end if;
    end if;
    if l.cliente_id is null and cid is not null then update ligacoes set cliente_id = cid where id = l.id; l.cliente_id := cid; end if;
  end if;
  if l.cliente_id is not null and public.vejo_cliente(l.cliente_id) then
    -- retornar: a data vai para o cartão de quem mexe nele
    if l.resultado = 'retornar' and l.retorno_em is not null then
      select r.fase, c.consultor_id into f, dono from rd_cartoes r join clientes c on c.id = r.cliente_id where r.cliente_id = l.cliente_id;
      if f is not null and f not in ('ganho','declinado') and (dono is null or dono = l.quem or public.eh_adm()) then perform public.rd_retorno(l.cliente_id, l.retorno_em, null); end if;
    end if;
    perform public.rd_evento(l.cliente_id, 'ligacao', 'Ligação ' || l.protocolo || ' · ' || case l.resultado when 'conversou' then 'Conversou' when 'nao_atendeu' then 'Não atendeu' when 'caixa' then 'Caixa postal'
      when 'errado' then 'Número errado' when 'retornar' then 'Retornar' when 'nao_ligar' then 'Não ligar mais' end || coalesce(' · ' || l.nota, ''));
  end if;
end $$;

create or replace function public.ligacao_resultado(p_id uuid, p_resultado text, p_retorno timestamptz default null, p_nota text default null, p_protocolo_op text default null) returns void
language plpgsql security definer set search_path = public as $$
declare l public.ligacoes; v text := nullif(trim(coalesce(p_resultado,'')),'');
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  select * into l from ligacoes where id = p_id for update;
  if l.id is null or l.quem <> auth.uid() then raise exception 'Esta ligação não é sua.'; end if;
  if v is null or v not in ('conversou','nao_atendeu','caixa','errado','retornar','nao_ligar') then raise exception 'Escolha o resultado da ligação.'; end if;
  if v = 'retornar' and (p_retorno is null or p_retorno < now() - interval '1 minute') then raise exception 'Escolha uma data de retorno no futuro.'; end if;
  update ligacoes set resultado = v, retorno_em = case when v = 'retornar' then p_retorno end,
    nota = coalesce(nullif(left(trim(coalesce(p_nota,'')),2000),''), nota), protocolo_operadora = coalesce(nullif(left(trim(coalesce(p_protocolo_op,'')),60),''), protocolo_operadora)
  where id = p_id;
  perform public.ligacao_efeitos(p_id);
end $$;

-- ligação feita fora da central (WhatsApp ou celular): anota o resultado e gera o protocolo
create or replace function public.ligacao_registrar(p_canal text, p_numero text, p_cliente uuid, p_operadora text, p_assunto text, p_resultado text, p_nota text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n text := public.fone_normal(p_numero); d text := left(regexp_replace(coalesce(p_numero,''), '\D', '', 'g'), 20);
        op text := nullif(left(trim(coalesce(p_operadora,'')),60),''); v text := nullif(trim(coalesce(p_resultado,'')),''); l public.ligacoes;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  if p_canal is null or p_canal not in ('whatsapp','celular') then raise exception 'Escolha WhatsApp ou celular.'; end if;
  if v is null or v not in ('conversou','nao_atendeu','caixa','errado','retornar','nao_ligar') then raise exception 'Escolha o resultado da ligação.'; end if;
  -- operadora pode ter 0800; cliente, só número com DDD
  if n is null and d <> '' then
    if op is null then raise exception 'Confira o número: falta o DDD ou sobram números.'; end if;
    n := d;
  end if;
  if n is null and p_cliente is null and op is null then raise exception 'Informe o número, o cliente ou a operadora.'; end if;
  if p_cliente is not null and not public.vejo_cliente(p_cliente) then raise exception 'Este cliente não está com você.'; end if;
  insert into ligacoes (protocolo, quem, cliente_id, numero, direcao, canal, operadora, assunto, resultado, nota, fim)
  values (public.proximo_protocolo(), auth.uid(), p_cliente, n, 'registro', p_canal, op, nullif(left(trim(coalesce(p_assunto,'')),200),''), v, nullif(left(trim(coalesce(p_nota,'')),2000),''), now())
  returning * into l;
  perform public.ligacao_efeitos(l.id);
  return jsonb_build_object('id', l.id, 'protocolo', l.protocolo);
end $$;

-- ---------- 6) listas ----------
-- telefones em +55, repetidos unidos, "não ligar mais" de fora, inválidos com o motivo por linha
create or replace function public.lista_importar(p_nome text, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare eu public.perfis; v_nome text := nullif(left(trim(coalesce(p_nome,'')),120),''); lid uuid; x jsonb; i int := 0; n text; d text; novo boolean;
        ent int := 0; rep int := 0; blo int := 0; inv jsonb := '[]';
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Sem acesso.'; end if;
  if eu.papel in ('adm','select') and not eu.master then raise exception 'A Administração e o TP Select não ligam de listas.'; end if;
  if v_nome is null then raise exception 'Dê um nome à lista.'; end if;
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'A planilha está vazia.'; end if;
  if jsonb_array_length(p_linhas) > 20000 then raise exception 'A planilha passa de 20.000 linhas. Divida em partes.'; end if;
  insert into listas (nome, dono) values (v_nome, eu.id) returning id into lid;
  for x in select value from jsonb_array_elements(p_linhas) loop
    i := i + 1;
    n := public.fone_normal(x->>'numero');
    if n is null then
      d := ltrim(regexp_replace(coalesce(x->>'numero',''), '\D', '', 'g'), '0');
      inv := inv || jsonb_build_array(jsonb_build_object('linha', i, 'motivo', case when d = '' then 'Sem telefone.' when length(d) in (8,9) then 'Telefone sem DDD.' else 'Telefone fora do padrão.' end));
      continue;
    end if;
    if exists (select 1 from nao_ligar where numero = n) then blo := blo + 1; continue; end if;
    insert into lista_contatos (lista_id, numero, dados) values (lid, n, case when jsonb_typeof(x->'dados') = 'object' then x->'dados' else '{}' end)
    on conflict (lista_id, numero) do update set dados = excluded.dados || lista_contatos.dados   -- o que veio primeiro vale; o que faltava entra
    returning (xmax = 0) into novo;
    if novo then ent := ent + 1; else rep := rep + 1; end if;
  end loop;
  return jsonb_build_object('id', lid, 'entraram', ent, 'repetidos', rep, 'bloqueados', blo, 'invalidos', inv);
end $$;

-- ---------- 7) painel: por pessoa e por dia, com o alcance do RD ----------
create or replace function public.painel_ligacoes(p_de date, p_ate date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare eu public.perfis; todos boolean;
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Sem acesso.'; end if;
  if p_de is null or p_ate is null or p_ate < p_de then raise exception 'Confira o período.'; end if;
  if p_ate - p_de > 92 then raise exception 'Escolha um período de até 93 dias.'; end if;
  todos := public.sou_master() or eu.papel in ('gestor','adm','select');
  return coalesce((select jsonb_agg(jsonb_build_object('pessoa', f.id, 'nome', f.nome, 'membro', f.membro, 'dia', g.dia, 'ligacoes', g.n, 'atendidas', g.a, 'segundos', g.s, 'viraram', g.v) order by g.dia, f.nome)
    from (select l.quem, (l.inicio at time zone 'America/Sao_Paulo')::date as dia, count(*) as n,
                 count(*) filter (where l.atendeu_em is not null or l.resultado = 'conversou') as a, coalesce(sum(l.duracao_s), 0) as s,
                 count(distinct l.cliente_id) filter (where l.criou_cliente) as v
          from ligacoes l
          where (l.inicio at time zone 'America/Sao_Paulo')::date between p_de and p_ate group by 1, 2) g
    join perfis f on f.id = g.quem
    where todos or g.quem = eu.id or (eu.lider_sdr and f.papel = 'sdr')), '[]');
end $$;

-- ---------- 8) permissões ----------
do $$ declare f text; begin
  foreach f in array array['proximo_protocolo()','ligacao_efeitos(uuid)','ligacao_central(uuid,timestamptz,timestamptz,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  execute 'grant execute on function public.ligacao_central(uuid,timestamptz,timestamptz,text) to service_role';
  foreach f in array array['fone_normal(text)','hora_de_lista(timestamptz)','vejo_ligacao(uuid,uuid)','posso_ouvir(uuid)','ligacao_iniciar(text,uuid,uuid)','ligacao_resultado(uuid,text,timestamptz,text,text)',
                           'ligacao_registrar(text,text,uuid,text,text,text,text)','lista_importar(text,jsonb)','painel_ligacoes(date,date)','rd_equipe()','rd_equipe_salvar(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
