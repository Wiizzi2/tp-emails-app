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
