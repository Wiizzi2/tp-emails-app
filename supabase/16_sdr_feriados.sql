-- =====================================================================
-- Ecossistema TP 2.11 · Acesso dos SDRs, gestora dos SDRs e feriados com a decisão do Tom
-- Requer 01 a 15. Pode rodar mais de uma vez. Não mexe em nenhum cliente nem em pagamento já feito. Quem estiver na 2.10 continua trabalhando.
-- Nomes e e-mails entram pelo programa ou por um arquivo à parte, que não vai para o GitHub.
-- =====================================================================

-- ---------- 1) feriados ----------
create table if not exists public.feriados (
  dia date primary key, nome text not null check (length(trim(nome)) between 2 and 80), facultativo boolean not null default false,
  trabalha boolean not null default false,       -- o Tom decide: conta como dia de trabalho, no prazo da ADM e no VT e VR
  mudou_em timestamptz, mudou_por uuid references public.perfis(id) on delete set null
);
alter table public.feriados enable row level security; revoke all on public.feriados from public, anon, authenticated;
create or replace function public.pascoa(a int) returns date language plpgsql immutable as $$
declare b int := a % 19; c int := a / 100; d int := a % 100; e int := (19*b + c - c/4 - (c - (c+8)/25 + 1)/3 + 15) % 30; f int := (32 + 2*(c%4) + 2*(d/4) - e - d%4) % 7; m int := (b + 11*e + 22*f) / 451;
begin return make_date(a, (e + f - 7*m + 114) / 31, (e + f - 7*m + 114) % 31 + 1); end $$;
-- nacionais, do estado e da cidade de São Paulo. Carnaval é ponto facultativo: começa contando como trabalho
create or replace function public.feriados_do_ano(a int) returns table (dia date, nome text, facultativo boolean) language sql immutable set search_path = public as $$
  select * from (values (make_date(a,1,1),'Ano-Novo',false), (make_date(a,1,25),'Aniversário de São Paulo',false), (pascoa(a)-48,'Carnaval, segunda',true), (pascoa(a)-47,'Carnaval, terça',true), (pascoa(a)-2,'Sexta-feira Santa',false),
    (make_date(a,4,21),'Tiradentes',false), (make_date(a,5,1),'Dia do Trabalho',false), (pascoa(a)+60,'Corpus Christi',false), (make_date(a,7,9),'Revolução Constitucionalista',false), (make_date(a,9,7),'Independência',false),
    (make_date(a,10,12),'Nossa Senhora Aparecida',false), (make_date(a,11,2),'Finados',false), (make_date(a,11,15),'Proclamação da República',false), (make_date(a,11,20),'Consciência Negra',false), (make_date(a,12,25),'Natal',false)) v(d,n,f) $$;
insert into public.feriados (dia, nome, facultativo, trabalha) select f.dia, f.nome, f.facultativo, f.facultativo from generate_series(2026, 2030) a, public.feriados_do_ano(a) f where f.dia >= date '2026-12-01' on conflict (dia) do nothing;
insert into public.feriados (dia, nome) select d, 'Feriado' from public.ajustes, unnest(feriados) d on conflict (dia) do nothing;
-- os prazos da ADM e os dias úteis do pagamento leem daqui
create or replace function public.feriados_valem() returns void language sql security definer set search_path = public as $$ update ajustes set feriados = coalesce((select array_agg(dia order by dia) from feriados where not trabalha), '{}') where id $$;
select public.feriados_valem();
create or replace function public.feriado_salvar(p_dia date, p_nome text, p_trabalha boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.sou_tom() then raise exception 'Só o Tom decide os feriados.'; end if;
  if p_dia is null or p_dia < current_date - 60 or p_dia > current_date + 2000 then raise exception 'Confira a data.'; end if;
  if not exists (select 1 from feriados where dia = p_dia) and length(trim(coalesce(p_nome,''))) < 2 then raise exception 'Escreva o nome do feriado.'; end if;
  insert into feriados (dia, nome, trabalha, mudou_em, mudou_por) values (p_dia, coalesce(nullif(left(trim(p_nome),80),''), 'Feriado'), coalesce(p_trabalha,false), now(), auth.uid())
  on conflict (dia) do update set trabalha = coalesce(p_trabalha, feriados.trabalha), nome = coalesce(nullif(left(trim(p_nome),80),''), feriados.nome), mudou_em = now(), mudou_por = auth.uid();
  perform feriados_valem();
end $$;
create or replace function public.feriado_apagar(p_dia date) returns void language plpgsql security definer set search_path = public as $$
begin if not public.sou_tom() then raise exception 'Só o Tom decide os feriados.'; end if; delete from feriados where dia = p_dia; perform feriados_valem(); end $$;
create or replace function public.feriados_lista() returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.ativo() then coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'nome', nome, 'facultativo', facultativo, 'trabalha', trabalha) order by dia) from feriados where dia >= current_date and dia < current_date + 400), '[]') end $$;
-- a ADM muda os prazos; os feriados são do Tom
create or replace function public.ajustes_salvar(p_urgente int, p_hoje time, p_normal int, p_feriados date[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.eh_area_adm() or public.sou_master()) then raise exception 'Só a Administração muda os prazos.'; end if;
  if p_urgente not between 1 and 9 or p_normal not between 1 and 10 or p_hoje not between '10:00' and '18:00' then raise exception 'Confira os prazos.'; end if;
  update ajustes set urgente_horas = p_urgente, hoje_ate = p_hoje, normal_dias = p_normal, mudou_em = now(), mudou_por = auth.uid() where id;
end $$;

-- ---------- 2) gestora dos SDRs: vê os clientes que vieram deles e distribui, mas só mexe nos próprios ----------
alter table public.equipe add column if not exists lider_sdr boolean not null default false;
alter table public.perfis add column if not exists lider_sdr boolean not null default false;
create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare e public.equipe;
begin
  select * into e from public.equipe where email = lower(new.email);
  insert into public.perfis (id, email, nome, membro, area, papel, ativo, master, lider_sdr)
  values (new.id, lower(new.email), coalesce(e.nome, new.email), e.membro,
          coalesce(e.area,'com'), coalesce(e.papel,'consultor'), coalesce(e.ativo,false), coalesce(e.master,false), coalesce(e.lider_sdr,false))
  on conflict (id) do nothing;
  return new;
end $$;
create or replace function public.sincronizar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.perfis set nome = new.nome, membro = new.membro, area = new.area,
         papel = new.papel, ativo = new.ativo, master = new.master, lider_sdr = new.lider_sdr
   where email = new.email;
  return new;
end $$;
drop function if exists public.rd_equipe();
create function public.rd_equipe() returns table (email text, nome text, membro text, area text, papel text, ativo boolean, master boolean, tem_login boolean, lider_sdr boolean) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.sou_master() then raise exception 'Só o Master vê os acessos.'; end if;
  return query select e.email, e.nome, e.membro, e.area, e.papel, e.ativo, e.master, exists (select 1 from perfis p where p.email = e.email), e.lider_sdr from equipe e order by e.ativo desc, e.nome;
end $$;
create or replace function public.rd_equipe_salvar(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := lower(trim(coalesce(p->>'email',''))); v_papel text := p->>'papel'; v_nome text := nullif(trim(coalesce(p->>'nome','')),'');
        v_ativo boolean := coalesce((p->>'ativo')::boolean, true); v_master boolean := coalesce((p->>'master')::boolean, false);
begin
  if not public.sou_master() then raise exception 'Só o Master muda os acessos.'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Confira o e-mail.'; end if;
  if v_nome is null then raise exception 'Preencha o nome.'; end if;
  if v_papel is null or v_papel not in ('consultor','gestor','sdr','adm','select') then raise exception 'Escolha o perfil.'; end if;
  if v_email = (select email from perfis where id = auth.uid()) and not (v_ativo and v_master) then raise exception 'Você não pode tirar o seu próprio acesso Master.'; end if;
  insert into equipe (email, nome, membro, area, papel, ativo, master, lider_sdr)
  values (v_email, v_nome, coalesce(nullif(p->>'membro',''), split_part(v_email,'@',1)), case when v_papel in ('adm','select') then 'adm' else 'com' end, v_papel, v_ativo, v_master, coalesce((p->>'lider_sdr')::boolean, false) and v_papel = 'consultor')
  on conflict (email) do update set nome = excluded.nome, area = excluded.area, papel = excluded.papel, ativo = excluded.ativo, master = excluded.master, lider_sdr = case when p ? 'lider_sdr' then excluded.lider_sdr else equipe.lider_sdr and v_papel = 'consultor' end;
end $$;
create or replace function public.sou_lider_sdr() returns boolean language sql stable security definer set search_path = public as $$ select coalesce((select lider_sdr and ativo from perfis where id = auth.uid()), false) $$;
create or replace function public.lidero(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.sou_lider_sdr() and exists (select 1 from rd_cartoes where cliente_id = cid and (sdr_id is not null or sdr_pessoa is not null)) $$;
create or replace function public.vejo_cliente(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.eh_adm() or (public.ativo() and (
       exists (select 1 from clientes where id = cid and consultor_id = auth.uid())
    or exists (select 1 from rd_cartoes r join clientes c on c.id = r.cliente_id where r.cliente_id = cid and r.sdr_id = auth.uid() and c.consultor_id is null)
    or public.lidero(cid))) $$;
-- mexer: e-mail, documentos e valores da venda ficam com o consultor do cliente e a ADM, mesmo quando a gestora dos SDRs acompanha
create or replace function public.mexo_cliente(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.vejo_cliente(cid) and (public.eh_adm() or exists (select 1 from clientes where id = cid and (consultor_id is null or consultor_id = auth.uid()))) $$;
drop policy if exists documentos_ler on public.documentos;
create policy documentos_ler on public.documentos for select to authenticated using (public.mexo_cliente(cliente_id));
drop policy if exists benef_ler on public.beneficiarios;
create policy benef_ler on public.beneficiarios for select to authenticated using (public.mexo_cliente(cliente_id));
create or replace function public.vejo_pasta(nome text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin return public.mexo_cliente(split_part(nome, '/', 1)::uuid); exception when invalid_text_representation then return false; end $$;
create or replace function public.antes_envio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.mexo_cliente(new.cliente_id) then
    raise exception 'Este cliente já está com outra pessoa da equipe. Fale com o gestor.';
  end if;
  return new;
end $$;
create or replace function public.vendas_lista() returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.ativo() then jsonb_build_object('regras', (select jsonb_build_object('custas', custas, 'custas_taxa', custas_taxa, 'custas_pct', custas_pct) from pag_regras),
    'l', coalesce((select jsonb_agg(jsonb_build_object('id', v.cliente_id, 'nome', c.nome, 'consultor', v.consultor, 'valor', v.valor, 'custo', v.custo_hoje, 'cancel', v.cancelamento, 'paga', v.paga, 'custas', public.venda_custas(v), 'vence', v.vence,
      'boleto', v.boleto_em, 'doc', v.boleto_doc, 'concluida', v.concluida_em, 'quem', (select nome from perfis where id = v.concluida_por), 'cancelou', v.cancelou_em, 'fechada', public.venda_paga(v.cliente_id)))
      from vendas v join clientes c on c.id = v.cliente_id where public.mexo_cliente(v.cliente_id)), '[]')) end $$;
-- só abrir o cartão, sem mudar
create or replace function public.rd_ver(cid uuid) returns public.rd_cartoes language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes;
begin
  if not public.ativo() then raise exception 'Sem acesso.'; end if;
  if not public.vejo_cliente(cid) then raise exception 'Este cliente não está com você.'; end if;
  select * into r from rd_cartoes where cliente_id = cid for update;
  if r.cliente_id is null then raise exception 'Este cliente não está no RD.'; end if;
  return r;
end $$;
-- todas as funções que mudam o cartão passam por aqui
create or replace function public.rd_pegar(cid uuid) returns public.rd_cartoes language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_ver(cid); dono uuid;
begin
  select consultor_id into dono from clientes where id = cid;
  if dono is not null and dono <> auth.uid() and not public.eh_adm() then raise exception 'Você acompanha este cliente. Quem mexe nele é o consultor.'; end if;
  return r;
end $$;

-- ---------- 3) o caminho do SDR ----------
-- trocar de consultor só por dentro das funções abaixo
create or replace function public.antes_dono() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.consultor_id is distinct from old.consultor_id and not public.pode_distribuir() and coalesce(current_setting('tp.dist', true),'') <> '1'
     and exists (select 1 from rd_cartoes where cliente_id = old.id and etapa in ('novo','distribuir')) then
    raise exception 'Este cliente ainda vai ser distribuído pelo gestor.';
  end if;
  return new;
end $$;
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
    if not public.vejo_cliente(c.id) then raise exception 'Este cliente já está na TP com outra pessoa. Fale com o gestor.'; end if;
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

create or replace function public.rd_distribuir(p_cliente uuid, p_consultor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_ver(p_cliente); q public.perfis; dono uuid; meu boolean;
begin
  select consultor_id into dono from clientes where id = p_cliente; meu := r.sdr_id = auth.uid() and dono is null;
  if not (public.pode_distribuir() or coalesce(meu, false) or public.lidero(p_cliente)) then raise exception 'Só o gestor distribui clientes.'; end if;
  -- quem distribui e também vende não escolhe a si mesma
  if p_consultor = auth.uid() and not public.pode_distribuir() then raise exception 'Para ficar com este cliente, peça ao gestor ou ao Master.'; end if;
  if dono = p_consultor then return; end if;
  perform set_config('tp.dist','1',true);
  if r.fase in ('ganho','declinado') then raise exception 'Este cliente já saiu do RD. Reabra para mexer.'; end if;
  select * into q from perfis where id = p_consultor and ativo and papel in ('consultor','gestor');
  if q.id is null then raise exception 'Escolha um consultor ativo.'; end if;
  update clientes set consultor_id = q.id, updated_at = now() where id = p_cliente;
  update rd_cartoes set recebido_em = now(), dist_para = q.id, dist_por = auth.uid(), dist_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Entregue para ' || q.nome);
end $$;

create or replace function public.rd_sdr(p_cliente uuid, p_pessoa uuid) returns void language plpgsql security definer set search_path = public as $$
declare a uuid; n text;
begin
  if not public.vejo_cliente(p_cliente) then raise exception 'Você não tem acesso a este cliente.'; end if;
  select sdr_pessoa into a from rd_cartoes where cliente_id = p_cliente for update; if not found then raise exception 'Este cliente não está no RD.'; end if;
  if a is not distinct from p_pessoa then return; end if;
  if not public.sou_master() and exists (select 1 from rd_cartoes where cliente_id = p_cliente and fase = 'ganho') then raise exception 'O cliente já está na Carteira. Só o Master troca o SDR.'; end if;
  if public.venda_paga(p_cliente) then raise exception 'A comissão desta venda já foi paga. O SDR não muda mais.'; end if;
  if a is not null and not (public.pode_distribuir() or public.lidero(p_cliente)) then raise exception 'Só o gestor ou o Master troca o SDR do cliente.'; end if;
  if p_pessoa is not null then select nome into n from pag_pessoas where id = p_pessoa and traz and ativo; if n is null then raise exception 'Escolha um SDR ativo.'; end if; end if;
  -- o acompanhamento segue o SDR novo
  update rd_cartoes set sdr_pessoa = p_pessoa, sdr_id = (select f.id from pag_pessoas x join perfis f on lower(f.email) = lower(x.email) where x.id = p_pessoa) where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', case when n is null then 'Tirou o SDR de origem' else 'Veio pelo SDR ' || n end);
end $$;

-- o consultor devolve ao SDR, com motivo, em até 2 dias úteis e antes da Documentação
create or replace function public.rd_devolver(p_cliente uuid, p_motivo text) returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_pegar(p_cliente); m text := nullif(left(trim(coalesce(p_motivo,'')),200),'');
begin
  if not exists (select 1 from clientes where id = p_cliente and consultor_id = auth.uid()) then raise exception 'Só o consultor do cliente devolve.'; end if;
  if r.sdr_id is null then raise exception 'Este cliente não veio de um SDR.'; end if;
  if rd_fase_ordem(r.fase) is null or rd_fase_ordem(r.fase) > 3 then raise exception 'O cliente já avançou. Fale com o gestor.'; end if;
  if r.dist_em is null or now() > biz_add(r.dist_em, 64800) then raise exception 'O prazo para devolver é de 2 dias úteis. Fale com o gestor.'; end if;
  if m is null then raise exception 'Conte por que está devolvendo.'; end if;
  perform set_config('tp.dist','1',true); update clientes set consultor_id = null, updated_at = now() where id = p_cliente;
  update rd_cartoes set fase = 'sdr', recebido_em = null, retorno_em = null, dist_para = null, dist_por = auth.uid(), dist_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Devolvido ao SDR. Motivo: ' || m);
end $$;
-- cliente que declinou volta com outro SDR. O bônus passa a ser só do novo
create or replace function public.rd_reativar(p_cliente uuid, p_pessoa uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.rd_cartoes := public.rd_ver(p_cliente); n text; f uuid;
begin
  if not (public.pode_distribuir() or public.lidero(p_cliente)) then raise exception 'Só a gestora dos SDRs, o gestor ou o Master reativam.'; end if;
  if r.fase <> 'declinado' then raise exception 'Só dá para reativar quem declinou.'; end if;
  if public.venda_paga(p_cliente) then raise exception 'Este cliente já gerou comissão uma vez. Fale com o Master.'; end if;
  select p.nome, x.id into n, f from pag_pessoas p left join perfis x on lower(x.email) = lower(p.email) and x.ativo where p.id = p_pessoa and p.traz and p.ativo; if n is null then raise exception 'Escolha um SDR ativo.'; end if;
  if f is null then raise exception 'Este SDR ainda não tem login.'; end if;
  delete from vendas where cliente_id = p_cliente;
  perform set_config('tp.dist','1',true); update clientes set consultor_id = null, updated_at = now() where id = p_cliente;
  update rd_cartoes set fase = 'sdr', sdr_id = f, sdr_pessoa = p_pessoa, motivo = null, fechado_em = null, retorno_em = null, recebido_em = null, dist_para = null, dist_em = now(), dist_por = auth.uid(), entrou_em = now(), mudou_em = now(), mudou_por = auth.uid() where cliente_id = p_cliente;
  perform rd_evento(p_cliente, 'etapa', 'Reativado com o SDR ' || n);
end $$;
-- depois que o consultor assume, o SDR vê só a etapa e com quem está
create or replace function public.sdr_acompanha() returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.ativo() then coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'codigo', c.codigo, 'fase', r.fase, 'consultor', jsonb_build_object('nome', f.nome, 'membro', f.membro), 'enviado', r.recebido_em, 'mudou', r.etapa_em) order by r.etapa_em desc)
    from rd_cartoes r join clientes c on c.id = r.cliente_id join perfis f on f.id = c.consultor_id where r.sdr_id = auth.uid() and c.consultor_id <> auth.uid()), '[]') end $$;
create or replace function public.pag_bonus(p public.pag_pessoas, v numeric) returns numeric language sql stable security definer set search_path = public as $$
  select case when p.variavel = 'percentual' then round((v - round(v * p.desconto / 100, 2)) * p.pct / 100, 2)
    when p.variavel = 'faixas' then (select (g.faixas->p.nivel->>(case when v <= (g.faixas->'limites'->>0)::numeric then 0 when v <= (g.faixas->'limites'->>1)::numeric then 1 else 2 end))::numeric from pag_regras g) else 0 end $$;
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
    -- feriados: dias que não contam no VT, no VR e nos prazos. bancos: todos, porque neles o banco não paga
    'feriados', coalesce((select to_jsonb(feriados) from ajustes), '[]'), 'bancos', coalesce((select jsonb_agg(dia order by dia) from feriados), '[]'),
    'calendario', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'nome', nome, 'facultativo', facultativo, 'trabalha', trabalha, 'extra', not exists (select 1 from feriados_do_ano(extract(year from feriados.dia)::int) x where x.dia = feriados.dia)) order by dia) from feriados where dia >= date_trunc('year', now())), '[]'),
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

do $$ declare f text; begin
  foreach f in array array['feriados_valem()','pag_bonus(public.pag_pessoas,numeric)','rd_ver(uuid)','pascoa(int)','feriados_do_ano(int)'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['feriado_salvar(date,text,boolean)','feriado_apagar(date)','feriados_lista()','rd_equipe()','rd_equipe_salvar(jsonb)','sou_lider_sdr()','lidero(uuid)','vejo_cliente(uuid)','mexo_cliente(uuid)','vendas_lista()','rd_cadastrar(jsonb)','rd_distribuir(uuid,uuid)','rd_sdr(uuid,uuid)','rd_devolver(uuid,text)','rd_reativar(uuid,uuid)','sdr_acompanha()','meus_ganhos()','pag_quadro()','ajustes_salvar(int,time,int,date[])'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
