-- Contas Master: Tom Pires e Gabriel Coelho (veem e fazem tudo).
-- 1) Troque os dois e-mails abaixo pelos e-mails de login de vocês. 2) Run.
-- 3) Depois crie os logins em Authentication > Users > Add user, com os MESMOS e-mails.
insert into public.equipe (email, nome, membro, area, papel, ativo, master) values
  (lower('EMAIL-DO-TOM'),     'Tom Pires',      'tom', 'com', 'gestor', true, true),
  (lower('EMAIL-DO-GABRIEL'), 'Gabriel Coelho', 'gab', 'com', 'gestor', true, true)
on conflict (email) do update set nome = excluded.nome, membro = excluded.membro, area = excluded.area, papel = excluded.papel, ativo = true, master = true;
-- conferência: os dois precisam aparecer com master = true
select e.nome, e.email, e.papel, e.master, e.ativo, exists (select 1 from public.perfis p where p.email = e.email) as ja_tem_login from public.equipe e order by e.master desc, e.nome;
