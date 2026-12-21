-- 2.13 Discador · listas (22): trocar o dono de uma lista. Pode rodar mais de uma vez. Rode depois do 20 e do 21.
create or replace function public.lista_dono(p_lista uuid, p_dono uuid) returns void
language plpgsql security definer set search_path = public as $$
declare eu public.perfis; novo public.perfis; l public.listas;
begin
  select * into eu from perfis where id = auth.uid() and ativo;
  if eu.id is null then raise exception 'Sem acesso.'; end if;
  if not public.pode_distribuir() then raise exception 'Só o gestor ou o Master troca o dono da lista.'; end if;
  select * into l from listas where id = p_lista for update;
  if l.id is null then raise exception 'Lista não encontrada.'; end if;
  select * into novo from perfis where id = p_dono;
  if novo.id is null or not novo.ativo then raise exception 'Escolha uma pessoa com acesso.'; end if;
  if novo.papel in ('adm','select') and not novo.master then raise exception 'A Administração e o TP Select não ligam de listas.'; end if;
  update listas set dono = novo.id where id = l.id;
end $$;

revoke all on function public.lista_dono(uuid, uuid) from public, anon;
grant execute on function public.lista_dono(uuid, uuid) to authenticated;
notify pgrst, 'reload schema';
