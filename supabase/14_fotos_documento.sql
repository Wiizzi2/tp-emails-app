-- =====================================================================
-- Ecossistema TP 2.9 · Foto de quem não tem login e CNPJ com letras
-- Requer 01 a 13. Pode rodar mais de uma vez. Não mexe em nenhum cliente; quem estiver na 2.8 continua trabalhando.
-- =====================================================================
-- a foto fica na base, em miniatura: este repositório é público
alter table public.pag_pessoas add column if not exists foto text check (foto is null or (length(foto) <= 60000 and foto ~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$'));

-- a foto não vai no quadro, que é lido a cada minuto
create or replace function public.pag_quadro() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform pag_master();
  return jsonb_build_object(
    'regras', (select to_jsonb(g) - 'id' - 'mudou_por' from pag_regras g),
    'feriados', coalesce((select to_jsonb(feriados) from ajustes), '[]'),
    'pessoas', coalesce((select jsonb_agg(to_jsonb(p) - 'foto' || jsonb_build_object('membro', (select membro from perfis f where lower(f.email) = lower(p.email))) order by p.ativo desc, p.criado_em, p.nome) from pag_pessoas p), '[]'),
    'pagamentos', coalesce((select jsonb_agg(to_jsonb(x) - 'pago_por' || jsonb_build_object('quem', (select nome from perfis where id = x.pago_por)) order by x.ini) from pagamentos x), '[]'),
    'contratos', coalesce((select jsonb_agg(jsonb_build_object('id', r.cliente_id, 'nome', c.nome, 'codigo', c.codigo, 'em', r.fechado_em, 'sdr', r.sdr_pessoa,
        'vend', (select p.id from pag_pessoas p join perfis f on lower(f.email) = lower(p.email) where f.id = c.consultor_id),
        'custas', (select jsonb_build_object('total', k.total, 'cliente', k.cliente) from pag_custas k where k.cliente_id = r.cliente_id),
        'consultor', (select nome from perfis where id = c.consultor_id),
        'dados', jsonb_build_object('valor', r.dados->'valor', 'proposta', jsonb_build_object('vl', r.dados->'proposta'->'vl'), 'opcoes', r.dados->'opcoes')) order by r.fechado_em)
      from rd_cartoes r join clientes c on c.id = r.cliente_id where r.fase = 'ganho' and r.fechado_em >= (select min(inicio) from pag_pessoas)), '[]'));
end $$;

create or replace function public.pag_foto(p_pessoa uuid, p_foto text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform pag_master();
  if p_foto is not null and (length(p_foto) > 60000 or p_foto !~ '^data:image/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$') then raise exception 'Esta foto não serve. Use PNG, JPG ou WEBP.'; end if;
  update pag_pessoas set foto = p_foto where id = p_pessoa; if not found then raise exception 'Pessoa não encontrada.'; end if;
end $$;
-- quem aparece no RD como SDR é visto por toda a equipe; os outros, só pelo Master
create or replace function public.sdr_fotos() returns table (id uuid, foto text) language sql stable security definer set search_path = public as $$
  select p.id, p.foto from pag_pessoas p where p.foto is not null and public.ativo() and (p.traz or public.sou_master()) $$;

-- ---------- CNPJ com letras (Receita Federal, desde julho de 2026) ----------
-- antes, a base comparava só os números: dois CNPJs novos e diferentes poderiam parecer o mesmo
create or replace function public.doc_limpo(v text) returns text language sql immutable set search_path = public as $$ select upper(regexp_replace(coalesce(v,''), '[^0-9A-Za-z]', '', 'g')) $$;
do $do$ declare f record; d text; n text; begin
  for f in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname in ('rd_cadastrar','rd_salvar','registrar_envio','buscar_clientes') loop
    d := pg_get_functiondef(f.oid);
    n := replace(d, $x$regexp_replace(coalesce(p->>'cnpj',''),'\D','','g')$x$, $x$public.doc_limpo(p->>'cnpj')$x$);
    n := replace(n, $x$regexp_replace(coalesce(p_cliente->>'cnpj',''),'\D','','g')$x$, $x$public.doc_limpo(p_cliente->>'cnpj')$x$);
    n := replace(n, $x$regexp_replace(coalesce(cnpj,''),'\D','','g') = $x$, $x$public.doc_limpo(cnpj) = $x$);
    if n <> d then execute n; end if;
  end loop;
end $do$;
do $do$ begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'clientes_cnpj_uk' and indexdef like '%doc_limpo%') then
    drop index if exists public.clientes_cnpj_uk;
    create unique index clientes_cnpj_uk on public.clientes (public.doc_limpo(cnpj)) where cnpj is not null and cnpj <> '';
  end if;
end $do$;

do $$ declare f text; begin
  foreach f in array array['pag_quadro()','pag_foto(uuid,text)','sdr_fotos()','doc_limpo(text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
end $$;
notify pgrst, 'reload schema';
