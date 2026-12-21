# Central de telefonia da TP (fase 1)

Servidor nosso em São Paulo com **Asterisk 20** (em Docker) e a **ponte**, um serviço pequeno em Node que liga o Asterisk ao Supabase. O Ecossistema liga pelo WebRTC (JsSIP, `wss://DOMINIO:8089/ws`) e pede a senha do ramal à ponte depois do login.

Nada aqui tem dado real: nomes, números, senhas e chaves ficam só no `.env` do servidor.

## Como funciona

```
Ecossistema (JsSIP) ──wss :8089/ws──▶ Caddy ──ws 127.0.0.1:8088/ws──▶ Asterisk ──UDP 5060──▶ operadora
Ecossistema ──https :443──▶ Caddy ──▶ ponte (127.0.0.1:3000)
ponte ◀──ARI 127.0.0.1:8088 (eventos + config)──▶ Asterisk
Asterisk ──CURL 127.0.0.1:3001/rota──▶ ponte (rota de entrada)
ponte ──service_role──▶ Supabase (ligacao_central, perfis, ligacoes) ; posso_ouvir com o JWT da pessoa
```

- **Saída:** o programa chama `ligacao_iniciar` (recebe `{id, protocolo}`) e disca `+55DDDNÚMERO` com o cabeçalho `X-Ligacao: <id>`. O plano de discagem (`asterisk/extensions.conf`) pergunta à ponte (`/autorizar`, interno) e só completa se o `X-Ligacao` for uma ligação aberta da central, de até 2 min, do dono do ramal que disca e para o número discado (cada id vale uma vez; `ligacao_autorizar` no `supabase/21`), recusa número que não seja celular/fixo do Brasil (nada de internacional, 0300, 0900), mostra o `did` da pessoa, grava com `MixMonitor` em `/gravacoes/AAAA/MM/<id>.ogg` (só a parte atendida) e sai pelo tronco. Nenhuma ligação passa de 4 h.
- **Fim da ligação:** a ponte assina os eventos do ARI (`subscribeAll`) e acompanha os canais de cada ligação pela variável `TP_LIGACAO` (vai em todo evento por `channelvars` no `ari.conf`). Quando o último canal some (`ChannelDestroyed`, também quando o WebRTC cai), chama `ligacao_central(id, atendeu, fim, gravação)`. Sem atendimento: `duracao_s = 0`, sem gravação. A cada 5 min, uma varredura fecha ligações da central sem fim há mais de 5 min e sem canal vivo (ponte fora do ar no fim, programa fechado antes de discar).
- **Entrada:** o Asterisk pergunta à ponte (`/rota`, só em 127.0.0.1) e toca: ramal dono do `did` (20 s) → quem ligou para esse número nos últimos 7 dias (20 s) → Comercial (consultor, gestor, SDR com ramal ativo, 40 s). Na chegada a ponte cria a linha em `ligacoes` (`ligacao_entrada`: direção `entrada`, protocolo, dono do DID; sem dono, o primeiro ramal tocado), grava em `/gravacoes/AAAA/MM/<id>.ogg` e manda `X-Ligacao`, `X-Protocolo` e `X-Chamada` no INVITE para o ramal. Quem atende vira o dono (`ligacao_entrada_atendeu`); sem atendimento a ligação fica como perdida no dono do DID. Fecha com `ligacao_central` como a saída.
- **Credencial:** `POST /credencial` (JWT do Supabase) → `{ramal, senha, wss}`. Recusa JWT inválido (401), pessoa desligada ou sem ramal (403). A senha tem 24 caracteres, é gerada na hora, muda a cada login e só existe na memória do Asterisk.
- **Gravações:** `POST /gravacao/:id/link` (JWT) só devolve link se `posso_ouvir` (rodado com o JWT da própria pessoa) for verdadeiro. `GET /gravacao/:id?t=…` abre o áudio só com token HMAC válido por 5 min, para aquela ligação, de pessoa ainda ativa, dentro da pasta de gravações e antes de `apagar_em`.
- **Desligar em Acessos:** a ponte ouve `perfis` pelo Realtime; quem fica inativo ou perde o ramal tem a senha apagada e as ligações derrubadas na hora. A mesma sincronização roda a cada 60 s (rede de segurança se o Realtime cair) e quando o ARI reconecta. Também atualiza o DID de quem trocou de número e o limite de ligações.
- **Tarefa diária 03:00 (São Paulo):** apaga as gravações com `apagar_em` vencido (e tira o caminho da base), apaga qualquer `.ogg` com mais de 400 dias (entradas, ligações não fechadas) e copia para `COPIA_URL` as gravações dos últimos 7 dias ainda não copiadas (uma falha não para as outras e é tentada de novo na noite seguinte; estado em `/gravacoes/.copia-estado.json`).

## Decisões (e por quê)

1. **Ramais só na memória do Asterisk (sorcery `memory`, `asterisk/sorcery.conf`).** A ponte cria `auth`, `aor` e `endpoint` de cada ramal por ARI (`/asterisk/config/dynamic/res_pjsip/...`). Nenhuma senha SIP em arquivo, no repositório ou no Supabase. Se o Asterisk reiniciar, os ramais somem e o programa pede outra credencial. O Asterisk não aceita `PUT` por cima de um endpoint que tem `set_var` (devolve cada variável como opção e recusa), por isso: login de novo troca só a senha; DID diferente apaga e recria o endpoint (testado: a ligação em andamento continua).
2. **TLS no Caddy, não no Asterisk.** O HTTPS do próprio Asterisk serviria também o `/ari` para a internet. O Caddy publica só `/ws` na 8089 e a ponte na 443, com certificado automático. O ARI fica em 127.0.0.1. Custo: o Asterisk vê o WebRTC vindo de 127.0.0.1, então o fail2ban só protege a 5060/udp; no WSS a proteção é a senha de 24 caracteres que muda a cada login.
3. **Cada ramal só aceita SIP de 127.0.0.1** (`deny=0.0.0.0/0`, `permit=RAMAL_PERMITIR`): mesmo com a senha certa, ninguém usa o ramal pela 5060 da internet; só pelo Caddy. O Asterisk responde 401 também nesse caso (não revela que a senha estava certa).
4. **Limite de ligações ao mesmo tempo** = ramais ativos: a ponte grava a variável global `MAX_CANAIS`; o plano de discagem conta as ligações com `GROUP_COUNT`. Começa em 0 (ninguém liga) até a ponte conectar.
5. **Ponte passiva na saída:** o plano de discagem faz a ligação sozinho; a ponte só observa. Se a ponte cair, quem já está conectado continua ligando para fora (a varredura fecha os registros depois). Mas param: login novo (credencial), a rota de entrada (sem resposta da ponte a ligação que chega toca o grupo de reserva (`COMERCIAL_RESERVA`, item 11)) e o fechamento na hora. Por isso a ponte reinicia sozinha (`restart: unless-stopped`).
6. **Link de gravação:** `posso_ouvir` depende de `auth.uid()`, então é conferido no pedido do link, com o JWT da pessoa. Na hora de abrir, a ponte confere o token (5 min, aquela ligação, aquela pessoa) e se a pessoa continua ativa; não repete `posso_ouvir` (não tem o JWT nessa hora).
7. **Cópia diária:** `COPIA_URL` aceita `file:///copia` (pasta montada: outro disco, `rclone mount`, NFS) ou `https://usuario:senha@servidor/pasta` (WebDAV, `PUT`). Sem dependência nova.
8. **`.ogg`:** a imagem `andrius/asterisk:20` não traz o codificador Vorbis; `asterisk/Dockerfile` instala `libvorbisenc2`, `libvorbisfile3` e `libogg0`.
9. **Node 22** na ponte: a `@supabase/supabase-js` atual pede Node 22.
10. **Tudo em `network_mode: host`:** o `ufw` do servidor vale para todos os contêineres (o Docker não abre portas por fora do firewall) e o RTP (10000–20000/udp) não precisa de mapeamento.
11. **Entrada sem a ponte:** se `/rota` falha ou vem vazia (ponte reiniciando, deploy, Supabase lento), o plano de discagem toca o grupo `COMERCIAL_RESERVA` (variável do `.env`, formato do Dial: `PJSIP/201&PJSIP/202`; vazio = a ligação cai como antes). A ligação é gravada em `entrada-<id>.ogg`, mas sem protocolo nem registro na base; o `.env.exemplo` só traz um placeholder.
12. **Dono do ramal:** o endpoint guarda `TP_DONO` (id do perfil). Se o Master passa o ramal para outra pessoa, o `sincronizar` (e o `/credencial` da pessoa nova) remove o endpoint e a senha antiga: o programa de quem perdeu o ramal cai e precisa de credencial nova (que a ponte só dá a quem hoje é o dono).
13. **Operadora ainda não escolhida:** o tronco é um modelo (`asterisk/pjsip.conf.tpl`) preenchido pelo `.env` (`TRONCO_*`). G.711 (alaw/ulaw). `TRONCO_FORMATO` diz como a operadora quer os números (`nacional` = 11987654321, `e164` = 5511987654321). `TRONCO_REGISTRO=sim` para operadora que exige REGISTER. O número mostrado vai no `From` e no `P-Asserted-Identity`.

## Instalar no servidor (só com o ok do Gab)

1. Servidor Linux em São Paulo com IP público fixo e um domínio apontando para ele. `apt install docker.io docker-compose-v2 ufw fail2ban`.
2. Copie a pasta `discador/` para o servidor. `cp .env.exemplo .env` e preencha (gere `ARI_SENHA` e `HMAC_SEGREDO` com `openssl rand -base64 48`). `chmod 600 .env`.
3. `mkdir -p /srv/tp/{gravacoes,log-asterisk,caddy,copia} && chown 1000:1000 /srv/tp/gravacoes /srv/tp/copia`.
4. Rode `supabase/21_discador_central.sql` no Supabase (põe `perfis` no Realtime).
5. `./firewall.sh` (abre 22, 80, 443, 8089, 10000–20000/udp; a 5060/udp só para `TRONCO_IP`).
6. `cp fail2ban/jail.d/asterisk-tp.conf /etc/fail2ban/jail.d/ && systemctl restart fail2ban`.
7. `docker compose up -d --build`. Conferir: `docker compose logs ponte` mostra "ARI conectado"; `docker exec tp-asterisk asterisk -rx "pjsip show registrations"` (se `TRONCO_REGISTRO=sim`).
8. Fixe as imagens por digest (`andrius/asterisk@sha256:…`, `caddy@sha256:…`, `node@sha256:…`) depois do primeiro teste no servidor.

Se o servidor estiver atrás de NAT 1:1 (alguns provedores), o WebRTC pode precisar de `stunaddr` no `asterisk/rtp.conf`.

## Testes

- **Ponte:** `node --test discador/ponte/test` (Supabase e Asterisk falsos em memória): credencial, link e áudio da gravação, eventos do ARI, varredura, limpeza e cópia, desligar em Acessos, rota de entrada, chamadas ao ARI.
- **Central de ponta a ponta (local):** `discador/teste-e2e/rodar.sh`. Sobe a central (com os mesmos modelos), a ponte, o Caddy, uma operadora falsa (2º Asterisk) e um "ramal" de teste (3º Asterisk, por UDP); a base é `base-falsa.js`, que responde como o Supabase usando o Postgres local com as migrações (`psql -h /tmp -p 5499`). Confere credencial, portas (ARI e rota interna fechados; WSS chega ao PJSIP), ligação de saída até a operadora com o DID, gravação `.ogg`, `ligacao_central` na base, recusas, limite, entrada (dono e Comercial), novo login, troca de DID e desligar em Acessos com a ligação no meio. Nunca rodar no servidor.
