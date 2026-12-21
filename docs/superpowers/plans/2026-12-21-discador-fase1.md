# Discador próprio · Fase 1 · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ligar pelo Ecossistema com número próprio por pessoa, gravar, gerar protocolo, marcar resultado, importar listas e ver o painel, para rodar 2 semanas ao lado do Linkus e então desligá-lo.

**Architecture:** Servidor nosso em São Paulo com Asterisk 20 (PJSIP + WebRTC por WSS) e um serviço pequeno em Node, a "ponte", que fala com o Asterisk (ARI) e com o Supabase (chave secreta só no servidor). O Ecossistema faz a ligação com JsSIP na janela do programa. Registros, protocolos, listas e permissões ficam no Supabase; o áudio fica no disco do servidor.

**Tech Stack:** Asterisk 20 em Docker, Node 20 (ponte, `node:test`), JsSIP no Electron 33, Postgres (Supabase), Playwright para telas.

**Spec:** `docs/superpowers/specs/2026-12-21-discador-proprio-design.md`

## Global Constraints
- Nada em produção, nenhuma contratação e nenhum gasto sem o ok do Gab para aquela etapa.
- Nomes, e-mails, telefones, senhas SIP e chaves nunca vão ao GitHub; o servidor guarda as suas num `.env` fora do repositório.
- A página nunca vê a chave secreta do Supabase; a senha SIP de cada pessoa só chega ao programa depois do login, pela ponte, por HTTPS.
- Só código embaralhado no repositório público; não mudar appId, `name`, executável nem pasta de dados.
- Anatel: número sempre real e da TP; nada de ligação sem pessoa do outro lado.
- Limites de horário (dias úteis 9h–18h, sem `feriados`) e de 3 tentativas em 7 dias valem só para listas e modo automático; ligação manual e retorno ficam livres.
- Gravação sem aviso; guardada 1 ano e apagada sozinha; cópia diária para outro lugar.
- Protocolo `TP` + AAMMDD + `-` + 4 dígitos por dia, um por ligação.
- Quem ouve: a própria pessoa; Master todas; gestor e `lider_sdr` as dos clientes que já veem; ADM e TP Select as dos clientes que já veem.
- ADM e TP Select: só manual e "Registrar ligação", sem listas e sem criar cliente no RD.

## Review Focus
1. Internet cai no meio da ligação: o registro fecha com a duração real e o resultado continua pendente para a pessoa marcar, sem ligação fantasma "em andamento".
2. Telefone na planilha em formatos variados (`(11) 9 8765-4321`, `11987654321`, `+55 11 98765-4321`, fixo com 8 dígitos, número sem DDD): normaliza ou rejeita com motivo, sem duplicar.
3. Duas pessoas ligam ao mesmo tempo: protocolos diferentes e sequenciais, sem repetir.
4. Pessoa desligada em Acessos: o ramal para de funcionar na hora, mesmo com o programa aberto.
5. Link de gravação reaproveitado depois de expirar, ou aberto por quem não pode ouvir: recusado.

---

### Task 1: Base das ligações (Supabase)
**Files:** Create `supabase/20_discador.sql`, `supabase/testes/cen20.sql`; Modify `lab/db.sh`.
**Interfaces — Produces:**
- Tabelas: `ligacoes(id uuid, protocolo text unique, quem uuid, cliente_id uuid null, contato_id uuid null, numero text, direcao text check in ('saida','entrada','registro'), canal text check in ('central','whatsapp','celular'), operadora text null, protocolo_operadora text null, assunto text null, inicio timestamptz, atendeu_em timestamptz null, fim timestamptz null, duracao_s int null, resultado text null check in ('conversou','nao_atendeu','caixa','errado','retornar','nao_ligar'), retorno_em timestamptz null, nota text null, gravacao text null, apagar_em date null)`; `protocolos_dia(dia date pk, n int)`; `nao_ligar(numero text pk, por uuid, em timestamptz)`; `listas(id, nome, dono uuid, criada_em)`; `lista_contatos(id, lista_id, numero text, dados jsonb, tentativas int, ultima_em timestamptz, cliente_id uuid null, unique(lista_id, numero))`.
- `perfis.ramal text unique`, `perfis.did text unique`, `perfis.whatsapp text` (+ espelho em `equipe`, `rd_equipe_salvar` aceita `ramal`, `did`, `whatsapp`).
- `fone_normal(t text) returns text` (E.164 `+55…` ou null).
- `ligacao_iniciar(p_numero text, p_cliente uuid, p_contato uuid) returns jsonb {id, protocolo}`.
- `ligacao_central(p_id uuid, p_atendeu timestamptz, p_fim timestamptz, p_gravacao text)` — só para a ponte (`service_role`).
- `ligacao_resultado(p_id uuid, p_resultado text, p_retorno timestamptz, p_nota text, p_protocolo_op text)` — dono da ligação; `conversou` em contato de lista cria cliente no RD (`fase='sdr'` para SDR, `'negociacao'` para consultor) e liga `lista_contatos.cliente_id`; ADM/Select não criam; `nao_ligar` grava em `nao_ligar`; `retornar` com cliente grava `rd_cartoes.retorno_em`.
- `ligacao_registrar(p_canal text, p_numero text, p_cliente uuid, p_operadora text, p_assunto text, p_resultado text, p_nota text) returns jsonb {id, protocolo}`.
- `posso_ouvir(p_id uuid) returns boolean`; `lista_importar(p_nome text, p_linhas jsonb) returns jsonb {entraram, repetidos, bloqueados, invalidos:[{linha, motivo}]}`; `painel_ligacoes(p_de date, p_ate date) returns jsonb` (por pessoa e dia: ligações, atendidas, segundos falados, viraram cliente), com alcance do RD.
- [ ] Testes `cen20.sql`: protocolo `TP261221-0001` e `-0002` em duas chamadas seguidas; ninguém lê ligação de outro consultor; Master lê todas; `posso_ouvir` falso para consultor em ligação alheia e verdadeiro para `lider_sdr` em cliente de SDR; `ligacao_resultado` por quem não é dono recusa `Esta ligação não é sua.`; `conversou` de contato de lista cria cartão `sdr` para SDR e não cria para ADM; `nao_ligar` faz `lista_importar` pular o número; `fone_normal` dos 5 formatos do Review Focus 2 (os 3 primeiros viram `+5511987654321`, fixo `+551134567890`, sem DDD → null); `ligacao_central` recusa usuário comum; visitante não executa nada.
- [ ] `bash lab/db.sh` → as novas falham.
- [ ] Implementar `20_discador.sql` (protocolo com `insert … on conflict (dia) do update set n = n + 1 returning n`, que serializa as duas chamadas do Review Focus 3).
- [ ] `bash lab/db.sh` → tudo ok.
- [ ] Commit.

### Task 2: Leitura de planilhas
**Files:** Create `src/discador/planilha.js`, `lab/tplanilha.js`.
**Interfaces — Produces:** `lerPlanilha(buffer: Buffer, nome: string) -> {colunas: string[], linhas: object[]}` (xlsx/csv, primeira aba, até 20.000 linhas); `montarLinhas(linhas, mapa: {numero, cnpj?, nome?, socio?, setor?, redes?}) -> {numero, dados}[]`; usa a biblioteca `xlsx` já disponível no npm.
- [ ] Teste `tplanilha.js`: CSV com `;` e com `,`; xlsx com cabeçalho na linha 1; coluna de telefone com números como número (Excel tira o zero) volta texto; arquivo com 20.001 linhas recusa `A planilha passa de 20.000 linhas. Divida em partes.`
- [ ] Rodar: falha. Implementar. Rodar: passa. Commit.

### Task 3: Central (Asterisk) e ponte
**Files:** Create `discador/docker-compose.yml`, `discador/asterisk/{pjsip.conf.tpl, extensions.conf, ari.conf.tpl, http.conf}`, `discador/ponte/{index.js, supabase.js, asterisk.js, gravacoes.js}`, `discador/ponte/test/*.test.js`, `discador/LEIA-ME.md` (sem dados reais).
**Interfaces — Consumes:** Task 1 (`ligacao_central`, `posso_ouvir`, `perfis.ramal/did`). **Produces (HTTPS da ponte):**
- `POST /credencial` com `Authorization: Bearer <jwt Supabase>` → `{ramal, senha, wss}`; recusa perfil inativo ou sem ramal. A senha é gerada na hora (24 caracteres), gravada só no Asterisk por ARI e trocada a cada login.
- `GET /gravacao/:id?t=<token>` → áudio, só se `t` (HMAC, 5 min) for válido e `posso_ouvir` for verdadeiro para quem pediu o token; `POST /gravacao/:id/link` com JWT → `{url}`.
- Asterisk: saída pelo tronco da operadora com o `did` da pessoa como número mostrado; grava toda ligação com `MixMonitor` em `/gravacoes/AAAA/MM/<id>.ogg`; entrada no `did` toca o ramal dono; se ele não atender em 20 s, ou o `did` não tiver dono, toca para quem ligou para esse número nos últimos 7 dias, e depois para todos do Comercial.
- Ponte assina os eventos ARI e chama `ligacao_central` no fim de cada chamada (também quando o WebRTC cai: `ChannelDestroyed`).
- Tarefa diária 03:00: apaga gravações com `apagar_em` vencido e copia as do dia para o destino de cópia (`COPIA_URL` no `.env`).
- Proteção: Asterisk só aceita registro por WSS vindo da ponte/Ecossistema; sem SIP aberto à internet; `fail2ban`; limite de chamadas simultâneas = ramais ativos.
- [ ] Testes `node --test discador/ponte/test`: credencial recusa JWT inválido e perfil inativo; link de gravação expira em 5 min e não abre para outro usuário; evento `ChannelDestroyed` sem atendimento grava `duracao_s = 0`; limpeza apaga só vencidas (Asterisk e Supabase falsos em memória).
- [ ] Rodar: falha. Implementar. Rodar: passa.
- [ ] Teste de central em Docker local com um segundo Asterisk fazendo papel de operadora: ramal → número externo toca, grava, e a ponte registra a ligação na base de teste.
- [ ] Commit.

### Task 4: Telefone no Ecossistema
**Files:** Modify `fonte/eco/eco.js`, `fonte/eco/eco.css`, `src/backend.js`, `src/eco-preload.js`, `src/main.js` (permissão de microfone só para o Ecossistema); Create `fonte/eco/telefone.js`; Test `lab/v32.py` com telefone falso.
**Interfaces — Consumes:** Task 1 RPCs, Task 3 `/credencial` e `/gravacao`. **Produces:** `Telefone.ligar(numero, {cliente, contato}) -> Promise<{id, protocolo}>`, eventos `tocando`, `atendeu`, `fim`.
- Botão **Ligar** no cartão do RD e no campo de telefone; barra fixa da chamada (nome, número, tempo, mudo, teclado, desligar, protocolo visível para ditar); ao terminar, o painel de resultado em um clique (os 6 resultados; `retornar` pede data; `nao_ligar` pede confirmação) e nota opcional. A ligação sem resultado fica num aviso até a pessoa marcar.
- **Registrar ligação** (WhatsApp/celular) no cartão e no menu, com operadora e assunto para ADM/Select.
- Histórico do cliente mostra cada ligação com protocolo, duração e ▶ para quem pode ouvir.
- Acessos: campos Ramal, Número (DID) e WhatsApp, só para o Master.
- Sem internet ou sem microfone: aviso claro (`Sem microfone. Confira o fone e a permissão do Windows.`) e nenhuma ligação começa.
- [ ] Testes `v32.py`: ligar a partir do cartão mostra a barra e o protocolo; ao fim, o painel de resultado aparece e fecha só depois de escolher; queda simulada no meio fecha a barra, mantém a duração e deixa o resultado pendente (Review Focus 1); desligar a pessoa em Acessos encerra o telefone dela no próximo evento (Review Focus 4); ADM não vê "Listas"; ▶ some para quem não pode ouvir.
- [ ] Rodar: falha. Implementar. Rodar `v32.py`, `v31.py`, `v29.py`: passam.
- [ ] Commit (montagem embaralhada).

### Task 5: Listas e painel
**Files:** `fonte/eco/eco.js` (abas **Listas** e **Ligações** no RD), `lab/v32.py`.
**Interfaces — Consumes:** Task 1 `lista_importar`, `painel_ligacoes`; Task 2 `lerPlanilha`, `montarLinhas`.
- Listas: importar (arrastar arquivo → escolher colunas → ver prévia de 5 linhas → importar), mostrar o relatório `{entraram, repetidos, bloqueados, invalidos}` com o motivo por linha, e ligar manualmente para o próximo da lista. Gestor e Master trocam o dono.
- Painel: por pessoa e por dia, com o mesmo alcance do RD.
- [ ] Testes `v32.py`: importar a planilha de exemplo mostra 5 linhas na prévia e o relatório certo; consultor só vê as próprias listas; painel do Master soma a equipe.
- [ ] Rodar, implementar, rodar. Commit.

### Task 6: Contratação, instalação e troca (com o Gab)
**Files:** Create `docs/discador-contratacao.md` (sem dados sensíveis).
- [ ] Levantar 3 operadoras VoIP com números de São Paulo, liberação para central própria, SMS (para a fase 2) e preço por minuto; e 2 servidores em São Paulo. Levar ao Gab a comparação com o custo mensal estimado. **Parada: só contrata com o ok dele.**
- [ ] Com o ok: subir o servidor, instalar `discador/`, criar os 11 números e ramais, aplicar `20_discador.sql` (ok do Gab) e publicar a versão do Ecossistema (ok do Gab).
- [ ] Texto para a política de privacidade da TP: "As ligações com a TP Consultoria são gravadas para registro e qualidade do atendimento e guardadas por 1 ano." O Gab publica onde a política estiver.
- [ ] Teste real: uma ligação de cada pessoa para um celular da TP, com gravação ouvida pelo Master.
- [ ] Duas semanas junto com o Linkus. Registro diário de quedas. Critério: 10 dias úteis seguidos sem queda da central. Se cair, todos voltam para o celular da empresa até voltar.
- [ ] Ao passar no critério, o Gab cancela o Linkus.
