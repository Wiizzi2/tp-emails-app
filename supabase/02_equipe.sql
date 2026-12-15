-- =====================================================================
-- Quem pode entrar no programa. Troque os e-mails pelos reais da TP.
-- Rode depois do 01_estrutura.sql. Pode rodar de novo sempre que mudar
-- alguém (atualiza nome, área, papel e se está ativo).
-- papel: consultor (vê a própria carteira) · adm · select · gestor (veem tudo)
-- =====================================================================
insert into public.equipe (email, nome, membro, area, papel) values
  ('eric@seu-dominio.com.br',     'Eric Dias',        'eric',     'com', 'gestor'),
  ('rafael@seu-dominio.com.br',   'Rafael Paiva',     'rafael',   'com', 'consultor'),
  ('lucas@seu-dominio.com.br',    'Lucas Correia',    'lucas',    'com', 'consultor'),
  ('sofia@seu-dominio.com.br',    'Sofia Sales',      'sofia',    'com', 'gestor'),
  ('fernanda@seu-dominio.com.br', 'Fernanda Santos',  'fernanda', 'com', 'consultor'),
  ('gustavo@seu-dominio.com.br',  'Gustavo Oliveira', 'gustavo',  'adm', 'adm'),
  ('laura@seu-dominio.com.br',    'Laura',            'laura',    'adm', 'adm'),
  ('thaisa@seu-dominio.com.br',   'Thaisa',           'thaisa',   'adm', 'select')
on conflict (email) do update set nome = excluded.nome, membro = excluded.membro,
  area = excluded.area, papel = excluded.papel, ativo = true;
