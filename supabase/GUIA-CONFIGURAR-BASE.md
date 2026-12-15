# TP E-mails 1.1 · Configurar a base central (Supabase)

Faça isto **uma vez**, antes de publicar a versão 1.1.0. Leva uns 20 minutos.
Até a base ser configurada, o programa continua funcionando como antes (sem login e sem registro).

## 1. Criar o projeto
1. Entre em **supabase.com** e crie a conta com o e-mail da TP (o ideal é um e-mail da empresa, não pessoal).
2. **New project**:
   - Name: `tp-consultoria`
   - Database password: gere uma senha forte e guarde num lugar seguro. O programa não usa essa senha.
   - Region: **South America (São Paulo)**.
3. Espere o projeto ficar pronto (2 a 3 minutos).

## 2. Criar as tabelas
1. Menu lateral › **SQL Editor** › **New query**.
2. Abra `01_estrutura.sql`, copie tudo, cole e clique em **Run**. Deve aparecer "Success". Depois faça o mesmo com `04_areas_demandas_chat.sql`, `05_seguimento_chat_geral.sql` e `06_prazos_urgencia.sql`, nessa ordem.
3. Abra `02_equipe.sql` e troque cada `@seu-dominio.com.br` pelo e-mail real de cada pessoa. Confira o papel de cada uma:
   - `consultor` vê só os próprios clientes;
   - `adm`, `select` e `gestor` veem tudo.
4. Cole numa nova query e clique em **Run**.

## 3. Fechar o cadastro e criar os logins
1. **Authentication › Sign In / Providers › Email**: desligue **Allow new users to sign up** e salve. Assim só entra quem você criar.
2. **Authentication › Users › Add user › Create new user**, para cada pessoa da equipe:
   - e-mail igual ao do passo 2;
   - uma senha provisória;
   - marque **Auto Confirm User**.
3. Passe a senha provisória para cada pessoa. No programa, ela clica em **Minha senha** e troca.

O perfil (nome, área e papel) é criado sozinho a partir da lista da equipe. Quem não estiver na lista não consegue registrar nada.

## 4. Ligar o programa à base
1. **Project Settings › API** (ou **Data API**): copie o **Project URL** e a chave **anon public** (ou **publishable**).
   - **Nunca use a `service_role`/`secret`.** Ela fura todas as regras de segurança.
2. No repositório, abra `src/config.json` e cole:
   ```json
   { "url": "https://xxxxxxxx.supabase.co", "anonKey": "eyJ..." }
   ```
   A chave anon é pública por natureza. Quem protege os dados são as regras do banco (RLS), que o `01_estrutura.sql` já liga.
3. Publique:
   ```
   git add -A
   git commit -m "TP E-mails 1.1.0 - base central"
   git tag v1.1.0
   git push origin main --tags
   ```

## 5. No dia a dia
- **Login:** ao abrir, cada pessoa entra com o e-mail e a senha dela. "Quem envia" fica travado nela.
- **Bloco Cliente:** buscar por código (TP-000123), nome, CNPJ ou e-mail, ou preencher um novo.
- **Copiar e-mail:** registra o envio no cliente. Se o cliente não existir, ele é cadastrado com código novo. Na implantação, as vidas ficam gravadas; a senha do acesso empresarial nunca é gravada.
- **Fluxo:** Contato › Estudo › Plano de Ação › Contrato › Implantação › Boleto › TP Select › Ativo. Avança sozinho conforme o modelo enviado.
- **Boleto enviado:** o cliente cai na **Fila** da TP Select ("Enviar o acesso TP Select"). Quando a Thaisa envia o Acesso TP Select, a tarefa fecha sozinha.
- **Controle** (botão azul): Fila, Envios, Clientes (ficha com histórico, vidas e notas) e Recados.
- **Recados:** para uma pessoa, para todo o ADM, para a TP Select ou para todos.
  - Se for **obrigatório**, abre na tela da pessoa um aviso que só fecha com "Li e entendi", mesmo com o programa minimizado.
  - Quem enviou vê quem leu e quando.

## Administração
- **Programa 1.5.0 (seguimento de demandas, chat entre todos, recado dos gestores):** rode `05_seguimento_chat_geral.sql` uma vez.
- **Programa 1.6.0 (prazos, urgência, tolerância e pausa):** rode `06_prazos_urgencia.sql` uma vez, depois do 05. Pode rodar de novo sem problema.
- **Programa 1.4.0 (demandas, chat e Contrato efetivado com boleto):** rode `04_areas_demandas_chat.sql` uma vez, no mesmo dia em que publicar a 1.4.0.
- **Base criada antes de 15/12 (versão 1.1.0):** rode `03_permissoes.sql` uma vez no SQL Editor. Ele libera as tabelas para quem está logado; sem isso o programa entra, mas não carrega nada.
- **Entrou alguém:** adicione a pessoa em `02_equipe.sql` e rode de novo, depois crie o login.
- **Saiu alguém:** no SQL Editor, rode
  ```sql
  update equipe set ativo = false where email = 'pessoa@...';
  ```
  O acesso é bloqueado na hora.
- **Esqueceu a senha:** Authentication › Users › a pessoa › **Reset password** ou **Send password recovery**, ou crie uma senha provisória nova.
- **Backup:** o plano gratuito do Supabase não guarda backups diários; o pago (Pro) guarda. Quando a base tiver uso real, vale ativar.

## LGPD
A base guarda dados pessoais de clientes e dependentes: nome, data de nascimento, e-mail e telefone.
- Cada pessoa entra com login próprio, e o consultor só vê a própria carteira.
- Desative logins de quem sair da TP no mesmo dia.
- A TP é a controladora desses dados. Vale registrar o uso na política de privacidade e combinar com o jurídico ou o contador.
