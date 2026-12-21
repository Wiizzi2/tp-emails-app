-- Ecossistema TP 2.11 · Fotos do Pagar também na pessoa do login (mesmo e-mail). Pode rodar mais de uma vez.
-- Quem tem login aparece com foto para toda a equipe; quem não tem, como antes.
create or replace function public.sdr_fotos() returns table (id uuid, foto text) language sql stable security definer set search_path = public as $$
  select p.id, p.foto from pag_pessoas p where p.foto is not null and public.ativo() and (p.traz or p.email is not null or public.sou_master())
  union all
  select f.id, p.foto from pag_pessoas p join perfis f on lower(f.email) = lower(p.email) where p.foto is not null and public.ativo() $$;
revoke all on function public.sdr_fotos() from public, anon; grant execute on function public.sdr_fotos() to authenticated;
notify pgrst, 'reload schema';
