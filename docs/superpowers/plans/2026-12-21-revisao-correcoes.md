# Revisão e correções do Ecossistema TP · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Terminar a revisão completa e corrigir em três lotes (permissões e dados, dinheiro e regras, facilidades), cada lote publicado com ok do Gab.

**Architecture:** Regras na base (Supabase, arquivos `supabase/NN_*.sql`, funções security definer, testes `supabase/testes/cenNN.sql` rodados por `lab/db.sh`). Telas em `fonte/eco/eco.js` (montadas por `fonte/montar.sh`), testadas com base simulada (`lab/fake.js`, `lab/vNN.py`). Avisos do computador em `src/main.js` e `src/backend.js`.

**Tech Stack:** Postgres 16 (Supabase), Electron 33, JS puro, Playwright (testes de tela).

**Spec:** `docs/superpowers/specs/2026-12-21-revisao-correcoes-design.md`

## Global Constraints
- Nada em produção sem o "sim" do Gab para aquela mudança; consultas só de leitura podem.
- Nomes, e-mails, fotos e valores da equipe nunca vão ao GitHub.
- Só código embaralhado no repositório público (`montar.sh` sem `cru` antes do commit).
- Não mudar `appId`, `name` (`tp-emails`), executável `TP E-mails` nem a pasta `TP E-mails`.
- Cada SQL pode rodar mais de uma vez e não mexe em cliente nem pagamento já feito.
- Textos em português simples; erros dizem o que fazer.
- Toda data mostrada e calculada usa `America/Sao_Paulo`.

## Review Focus
1. Desligar uma pessoa que só tem clientes na Carteira: deve desligar sem pedir redistribuição.
2. Pagamento com dias ajustados à mão pelo Tom (`dias`, `extras`): a conferência da base aceita o ajuste, não recusa.
3. Venda mantida pelo Tom no dia 30: os avisos param até a nova data, e não voltam a disparar a cada minuto.
4. Duas tentativas seguidas do mesmo CNPJ pelo mesmo SDR: um aviso só por dia.
5. Feriado decidido pelo Master: o histórico mostra quem decidiu.

---

### Task 0: Revisão completa escrita
**Files:** Create `docs/revisao-2026-12.md` (sem dados da equipe); Modify `supabase/17_fotos_login.sql` (só versionar).
- [ ] Revisar cada papel nas telas (SDR, consultor, gestora, gestor, ADM, Select, Master) com `lab/v31.py` estendido: lista do que cada um vê e pode fazer, comparada com a matriz em RD > Acessos.
- [ ] Revisar chat, recados, avisos de `src/main.js` (horários, repetição, quem recebe) e modelos de e-mail (campos obrigatórios, valores).
- [ ] Na produção, só leitura: clientes abertos sem consultor há mais de 2 dias úteis, cartões com fase incompatível com a venda, vendas sem `vence`, pessoas de Pagar com e-mail sem login, logins sem `equipe`.
- [ ] Escrever cada item: gravidade (alta, média, baixa), hoje, correção, lote. Itens novos que mudem regra de negócio vão ao Gab, uma pergunta por vez na caixa de opções.
- [ ] Commit do documento e do `17_fotos_login.sql`, após o ok para enviar ao GitHub.

### Task 1 (Lote A): Documentos, demandas e desligamento na base
**Files:** Create `supabase/18_correcoes_permissoes.sql`, `supabase/testes/cen18.sql`; Modify `lab/db.sh`.
**Interfaces:** Produces `public.abertos_de(p_email text) returns int` (clientes fora de ganho/declinado com `consultor_id` da pessoa); `rd_equipe_salvar` recusa `ativo=false` quando `abertos_de > 0` com a mensagem `Redistribua os N clientes abertos antes de desligar.`
- [ ] Testes em `cen18.sql`: gestora não insere nem apaga documento de cliente de outro consultor (`documentos_por`, `documentos_tirar`, `tp_doc_por`, `tp_doc_tirar` usam `mexo_cliente`); ADM que muda `titulo` de demanda recebe `A ADM muda só a situação e a resposta.`; ADM muda `status` e `resposta`; Master não desliga Fernanda com 2 abertos; desliga quem só tem clientes na Carteira.
- [ ] Rodar `bash lab/db.sh`: as novas falham.
- [ ] Implementar: trocar políticas para `mexo_cliente`; gatilho `antes_tarefa` recusa mudanças fora de `status, resposta, atualizada_*` quando quem muda não criou a demanda; `abertos_de` e a checagem em `rd_equipe_salvar`.
- [ ] `bash lab/db.sh`: tudo ok, sem FALHA.
- [ ] Commit.

### Task 2 (Lote A): Acessos mostra os clientes a redistribuir
**Files:** Modify `fonte/eco/eco.js` (função `acessos`), `lab/v31.py`.
**Interfaces:** Consumes a mensagem de `rd_equipe_salvar` (Task 1).
- [ ] Teste `v31.py`: ao desligar com abertos, aparece o aviso com o número e o botão `Ver clientes`, que abre o Funil filtrado por essa pessoa.
- [ ] Implementar e rodar `v31.py`, `v29.py`, `v25.py` (esperado: só as diferenças já conhecidas de abas).
- [ ] Publicar o Lote A só com o ok do Gab (SQL 18 + push + workflow).

### Task 3 (Lote B): Base confere o valor dos pagamentos
**Files:** Create `supabase/19_dinheiro_regras.sql`, `supabase/testes/cen19.sql`; Modify `lab/tpag.js`.
**Interfaces:** Produces `public.pag_conta(p_pessoa uuid, p_ini date, p_fim date, p_dias int, p_extras jsonb) returns jsonb` com os mesmos itens de `PAG.periodos` (`fixo`, `vt`, `vr`, `bonus`, `saldo`, `custas`, `extra`); `pag_pagar` chama `pag_conta` e recusa `O valor não bate com a conta da base. Atualize o programa.` se algum item diferir mais de R$ 0,01.
- [ ] Testes `cen19.sql` com os mesmos casos de `lab/tpag.js` (470 do exemplo de 1.000 a 50%, saída no meio do mês, SDR com faixas, custas 800 + 1,8%, dias ajustados pelo Tom).
- [ ] Rodar: falham.
- [ ] Implementar `pag_conta` (porta de `src/pagar.js`) e a conferência em `pag_pagar`.
- [ ] Rodar `db.sh` e `node lab/tpag.js`: os dois dão os mesmos valores.
- [ ] Commit.

### Task 4 (Lote B): Feriados pelo Master, boleto e duplicado
**Files:** `supabase/19_dinheiro_regras.sql`, `cen19.sql`, `src/main.js`, `src/backend.js`, `src/eco-preload.js`, `fonte/eco/eco.js`.
**Interfaces:** Produces `feriado_salvar` aceita `sou_tom() or sou_master()`; `vendas.espera_ate date`; `public.boletos_atrasados() returns jsonb` (lista `{id, nome, dias, dono}` para consultor dono, ADM e Tom com `dias` em 1, 7, 15 ou ≥30 e `espera_ate` vencida); `public.venda_manter(p_cliente uuid, p_ate date)` só Tom; tabela `tentativas_dup(cliente_id, quem, em)` gravada por `rd_cadastrar` antes de recusar, no máximo uma por quem/cliente/dia; aviso `rd_duplicado` para gestora dos SDRs e gestor via realtime.
- [ ] Testes `cen19.sql`: Master decide feriado; boleto atrasado 7 dias aparece, 8 não; dia 30 aparece para o Tom; manter até 15/01 cala os avisos; duas tentativas no mesmo dia geram uma linha.
- [ ] Implementar base; em `main.js`, `conferirBoletos` usa `boletos_atrasados` e notifica uma vez por item por dia; no dia 30, o aviso do Tom abre Pagar com `Cancelar venda` e `Manter até…`.
- [ ] Testes de tela e `e30.js` (avisos Electron).
- [ ] Publicar Lote B só com o ok do Gab.

### Task 5 (Lote C): Datas em São Paulo e facilidades
**Files:** `fonte/eco/eco.js`, `fonte/comum/comum.js`, `fonte/app/ponte.js`.
**Interfaces:** Produces `TP.dataBR(x)` = `toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })`.
- [ ] Teste: com o fuso do teste em `America/Manaus`, 17/12 às 23h30 de SP aparece como 17/12.
- [ ] Trocar as 5 chamadas de `toLocaleDateString('pt-BR')` por `TP.dataBR`.
- [ ] Facilidades: escolhidas pelo Gab depois da Task 0 (pergunta na caixa de opções), cada uma com seu teste.
- [ ] Publicar Lote C só com o ok do Gab.
