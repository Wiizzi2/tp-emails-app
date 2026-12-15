-- =====================================================================
-- Libera as tabelas SÓ para quem está logado (role authenticated).
-- Projetos novos do Supabase não fazem isso sozinhos. As regras (RLS)
-- continuam decidindo o que cada pessoa vê. Visitantes (anon) seguem sem nada.
-- =====================================================================
grant usage on schema public to authenticated;
grant select on public.perfis, public.clientes, public.beneficiarios, public.envios,
                public.eventos, public.tarefas, public.recados, public.recado_leituras to authenticated;
grant update on public.clientes, public.tarefas to authenticated;
grant insert on public.eventos, public.recados, public.recado_leituras to authenticated;
revoke all on public.equipe from anon, authenticated;
grant usage on all sequences in schema public to authenticated;
