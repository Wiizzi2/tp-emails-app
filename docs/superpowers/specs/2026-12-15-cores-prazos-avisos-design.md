# TP E-mails 1.6.0 · Calma neutra, prazos e rede de avisos — design

Data: 15/12/2026 · Pedido do Gab · Aprovado em 15/12 (com o toque Apple). Aprovações: direção "A · Calma neutra" e prazo "B · urgência escolhida pelo consultor" (conversa de 15/12).

## 1. Intenção e o porquê

A equipe da TP (Comercial e ADM) passa o dia inteiro no TP E-mails. Hoje a tela usa azul elétrico, manchas de fundo e um laranja único para todo contador. Isso cansa a vista e faz com que nada pareça urgente. E as demandas não têm prazo, então uma demanda pode ficar parada sem ninguém perceber.

Objetivo: **ninguém deixa um cliente esperando sem perceber, e o programa não vira uma árvore de Natal.**
- A prévia do e-mail é o centro da tela.
- A cor só aparece quando pede uma ação.
- Os avisos sobem de volume conforme o risco.

## 2. Metas, não-metas e anti-metas

**Metas**
- Paleta Calma neutra com tokens semânticos (claro como padrão, escuro como opção), no lugar das cores soltas.
- Ícones de um único conjunto (Tabler, outline), embutidos como SVG.
- Prazo em toda demanda, escolhido pela urgência, contado em horário útil, com tolerância e atraso visíveis.
- Rede de avisos em 4 níveis: silencioso, visível, atenção, interrompe.
- Bloco "Em aberto com você" no topo da Fila e de Demandas, ordenado pelo vencimento.

**Não-metas**
- Mudar a distribuição da tela, as etapas, as abas ou o dock do chat ("a distribuição está perfeita").
- Mudar os e-mails gerados: a marca TP no e-mail fica como está.
- Mudar quem vê o quê (RLS).
- Feriados nesta versão (fica para depois, numa tabela própria).

**Anti-metas (seria um fracasso mesmo funcionando)**
- Mais de um elemento vermelho por motivo, ou vermelho usado como decoração.
- Popup para qualquer coisa que não seja "atrasada", "urgente nova (ADM)" ou "recado obrigatório".
- Status que só se entende pela cor.
- O atraso da operadora contando contra a ADM.

## 3. Restrições

- Electron 33 com o HTML ofuscado. Chave publishable apenas. Nada carregado online: ícones e fontes ficam embutidos.
- Precisa rodar com a base atual, com o 05 aplicado. O 06 depende do 05 (usa `atualizada_em`/`atualizada_por` e `demanda_notas`).
- Sem SQL em produção sem o "sim" do Gab.
- Contraste mínimo de 4,5:1 para texto e 3:1 para ícones e bordas de controles.
- A versão 1.5.0 instalada precisa continuar funcionando depois do 06: as colunas novas são opcionais e os defaults são preenchidos pela base.

## 4. Abordagens consideradas

**Cor**
- **A · Calma neutra — escolhida.** Neutros lisos, azul fechado só para ação e seleção, navy só na prévia e na marca.
- B · Navy de marca: coluna escura. Cria uma faixa de alto contraste o dia inteiro.
- C · Tudo escuro: em escritório iluminado não ajuda.

**Prazo**
- A · Prazo fixo por tipo: as demandas não têm tipo, então não se aplica.
- **B · Urgência escolhida pelo consultor (Normal / Hoje / Urgente) — escolhida.** A ADM pode corrigir.
- C · A ADM define ao receber: a demanda fica sem relógio até alguém olhar.

**Onde calcular o prazo**
- **Na base (trigger) — escolhida.** É uma regra só para todas as versões instaladas e não depende do relógio do PC.
- Calcular no app foi descartado, porque cada PC poderia ter um relógio ou fuso diferente.

## 5. O que foi decidido

### 5.1 Paleta (tokens)

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `--bg` | #F3F5F8 | #0B1222 | fundo liso (sem gradiente nem manchas) |
| `--panel` | #FFFFFF | #121B2E | cartões e painéis |
| `--soft` | #F7F9FB | #172238 | campos, linhas alternadas |
| `--ink` | #14203A | #E3EAF4 | texto |
| `--mute` | #5A6880 | #9AA9BF | texto de apoio |
| `--line` | #E1E6ED | #22304A | bordas |
| `--act` / `--on-act` | #0B6BCB / #FFFFFF | #4C9BE8 / #06122B | botão principal, etapa ativa, seleção, foco |
| `--act-soft` / `--act-ink` | #E7F0FB / #0B4F94 | #13284A / #9CCBFF | "é com você", em andamento |
| `--warn-soft` / `--warn-ink` | #FFF3DC / #7A4A00 | #3A2C0C / #FFD38A | vence hoje / em tolerância |
| `--bad` / `--bad-soft` / `--bad-ink` | #C23B3B / #FCEBEB / #8E2424 | #E06A6A / #3A1616 / #FFB3B3 | atrasada, recado obrigatório |
| `--ok-soft` / `--ok-ink` | #E4F3EA / #1E6B45 | #12301F / #9FE0B8 | concluída |
| `--brand-navy` | #040C26 | #040C26 | prévia do e-mail e faixa da marca |

Regras:
- Um botão principal (`--act`) por área visível. Os outros são contorno.
- Os cabeçalhos do Controle, do chat e da ficha do cliente deixam de ser navy com manchas: passam para `--panel` com borda.
- O navy fica só na faixa da marca do topo e na prévia do e-mail.
- O body perde os `radial-gradient`.
- O escuro segue o sistema (`prefers-color-scheme`), como hoje.

### 5.2 Ícones

- Tabler outline, só os usados (cerca de 25), embutidos num sprite SVG dentro do HTML.
- Traço 1,75 e tamanho 16/18 px. A cor vem de `currentColor`.
- Todo ícone de status vem com texto ao lado.
- Mapa principal:

| Ícone | Significado |
|---|---|
| `clock` | prazo |
| `alarm` | vence hoje |
| `alert-triangle` | atrasada |
| `player-pause` | aguardando terceiros |
| `check` | concluída |
| `bolt` | urgente |
| `message` | chat |
| `bell` | recados |
| `inbox` | fila |
| `send` | demandas |
| `user` | cliente |
| `copy` | copiar |

- Os ícones atuais desenhados à mão são substituídos.
- Ícone próprio só para o que é marca: o logo TP e o selo TP Select, já existentes.

### 5.3 Prazos e tolerância

**Urgência escolhida ao abrir a demanda.** O padrão é Normal. O seletor fica no formulário de demanda, com uma linha explicando cada opção.

| Urgência | Prazo | Entra em tolerância (âmbar) |
|---|---|---|
| Normal | fim do próximo dia útil (18:00) | 09:00 do dia do vencimento |
| Hoje | 17:00 do dia em que foi aberta (aberta depois das 16:00 → 17:00 do próximo dia útil) | 1 h antes |
| Urgente | 2 h úteis | 30 min antes |
| TP Select (automática) | igual a Normal | igual a Normal |

**Regras do relógio**
- Horário útil: seg–sex, 09:00–18:00, America/Sao_Paulo.
- Demanda aberta fora do horário começa a contar no próximo horário útil.

**Pausa**
- A ADM dá seguimento marcando "aguardando operadora/cliente".
- O relógio pausa e o card mostra `player-pause` + "aguardando operadora".
- O relógio volta a correr quando a ADM retoma o caso ou quando o consultor responde.
- O tempo pausado é somado ao prazo.

**Atraso**
- Passou do prazo e não está pausada: a demanda fica vermelha com "atrasada há X".

**Troca de urgência**
- A ADM pode trocar a urgência, e o prazo é recalculado a partir da abertura.
- Fica uma nota automática no seguimento: "ADM mudou a urgência para Normal".

### 5.4 Rede de avisos

| Nível | Quando | Como |
|---|---|---|
| Silencioso | mensagem de chat, novidade comum | ponto no ícone do dock; sem som |
| Visível | demanda nova Normal/Hoje, resposta, seguimento | contador azul (`--act`) e notificação do sistema sem som |
| Atenção | demanda entrou em tolerância | faixa âmbar fixa no topo da Fila (ADM) / Demandas (consultor): "2 vencem hoje" |
| Interrompe | demanda atrasada; Urgente nova (para a ADM); recado obrigatório | popup como o recado obrigatório atual + vermelho; traz a janela da bandeja |

Regras dos avisos:
- O aviso de atraso dispara uma vez por demanda e por pessoa: para todos da ADM (a demanda é da área, não de alguém) e para o consultor que abriu. O "já avisei" fica guardado no próprio PC (localStorage `tp-atraso-visto`), sem coluna na base.
- O contador fica vermelho só se houver atrasada ou recado obrigatório. O laranja `#F2A100` sai.
- O ícone da bandeja e o badge seguem a mesma regra: vermelho só para "interrompe".
- A virada para tolerância ou atraso é verificada no app a cada 60 s contra o `prazo` vindo da base. Não precisa de job no servidor.

### 5.5 Bloco "Em aberto com você"

- Fica no topo da aba Fila (ADM) e da aba Demandas (Comercial). Fica fixo enquanto houver itens.
- Uma linha por demanda: ícone de status, título, cliente, quem abriu e o relógio ("vence 17:00", "vence amanhã 18:00", "atrasada há 40 min", "aguardando operadora").
- Ordem: atrasadas, em tolerância, as que vencem primeiro, pausadas.
- Concluídas e resolvidas saem do bloco e aparecem em cinza (`--mute`, ícone `check`) nas listas normais.
- Na aba do cliente, a seção "Em aberto" usa a mesma linha com relógio.

### 5.6 Base de dados (arquivo 06)

Arquivo: `supabase/06_prazos_urgencia.sql`. É idempotente e requer o 05.

**Colunas novas em `tarefas`**

| Coluna | Tipo | Detalhe |
|---|---|---|
| `urgencia` | text | default 'normal'; check: normal, hoje, urgente |
| `prazo` | timestamptz | |
| `pausada_em` | timestamptz | nulo quando não está pausada |
| `pausa_seg` | int | default 0 |

**Função** `prazo_util(inicio timestamptz, urgencia text, pausa_seg int)`
- Implementa as regras de 5.3 em horário útil de São Paulo.

**Trigger em `tarefas`**
- No insert: calcula o `prazo`.
- Na troca de urgência: recalcula e grava a nota automática.
- Na pausa e na retomada: acumula `pausa_seg` e recalcula.

**RLS**
- O consultor define `urgencia` só no insert.
- Só a ADM altera `urgencia` e a pausa depois.
- Ajusta a policy `demanda_abrir` e a de update.

**Seguimento**
- O seguimento da ADM ganha a opção "aguardando terceiros", que liga a pausa.
- A resposta do consultor ou a retomada pela ADM desligam a pausa.
- Liga ao `apos_nota` do 05.

**Backfill**
- Demandas e TP Select em aberto recebem `urgencia` = 'normal' e o `prazo` calculado a partir de `criada_em`.

**Realtime**
- As colunas novas já vão no payload de `tarefas` que o app escuta.

### 5.7 App

- **`backend.js`**
  - `abrirDemanda` passa a aceitar `urgencia`.
  - Novos `mudarUrgencia(id, urg)` e `pausarDemanda(id, motivo)` / `retomarDemanda(id)` no `tpSys`.
  - A tradução de erros cobre "só a ADM pode mudar a urgência".
- **`sys.js`**
  - tokens e sprite de ícones;
  - seletor de urgência;
  - bloco "Em aberto com você";
  - relógio (60 s);
  - faixa de atenção;
  - popup de atraso (reusa o modal obrigatório);
  - contadores com a cor nova.
- **`main.js`**
  - Novo evento `demanda_atrasada`: notificação, traz a janela e badge vermelho.
  - O badge e o ícone da bandeja ganham a variante vermelha.
- **`template.html`**: troca dos tokens e remoção dos gradientes. A distribuição não muda.

### 5.8 Toque Apple (pedido do Gab, 15/12)

Princípio: a interface responde no instante do toque, se move de forma contínua e pode ser interrompida a qualquer momento. Cada coisa entra e sai pelo mesmo caminho.

**Resposta**
- Todo botão, aba, linha clicável e etapa reage no *pointer-down*: `:active` com `scale(.97)`, 100 ms ease-out.
- Hover só com `@media (hover:hover) and (pointer:fine)`.
- Nenhum atraso artificial no caminho do clique.

**Interrompível**
- Estados (sanfona das etapas, painel, dock, faixa âmbar, abas de cliente) usam só `transition` de `transform`/`opacity`/cor.
- `@keyframes` não são usados nisso. Assim, abrir e fechar no meio do caminho parte do valor atual, sem pulo.
- Nunca bloquear clique durante transição.

**Curvas e tempos (casa)**

| Variável | Valor | Uso |
|---|---|---|
| `--ease-out` | `cubic-bezier(.23,1,.32,1)` | entradas, respostas |
| `--ease-io` | `cubic-bezier(.77,0,.175,1)` | movimentos na tela |
| `--t-fast` | 100 ms | pressão |
| `--t-ui` | 200 ms | estados, faixas |
| `--t-sheet` | 280 ms | dock e popup |

- A saída é cerca de 30% mais rápida que a entrada.
- Sem bounce: nada aqui é arremessado.

**Coerência espacial**
- O dock do chat nasce do botão dele (`transform-origin` no canto inferior direito, de `scale(.96)` + opacidade) e volta para ele.
- Popups (recado obrigatório, atraso) ficam centrados, de `scale(.96)` + opacidade, com um véu que escurece o fundo (tarefa modal).
- A faixa âmbar desce do topo da lista e sobe ao sumir.
- O toast entra e sai pelo mesmo lado.

**Materiais**
- O dock do chat, a barra fixa "Em aberto com você" e o cabeçalho fixo das listas viram camada translúcida: `--panel` a 82% + `backdrop-filter: blur(16px) saturate(160%)`, com borda superior clara.
- No lugar da linha dura sob o cabeçalho fixo, um *scroll edge* (máscara de 12 px que esmaece o conteúdo) só quando há conteúdo rolando por baixo.
- Nunca vidro sobre vidro.
- `prefers-reduced-transparency` e `prefers-contrast: more` → fundo sólido e borda definida.

**Tipografia**
- Tracking por tamanho: títulos de seção −0.01em, título grande −0.02em, texto corrido 0, rótulos pequenos (≤12 px) +0.01em.
- Entrelinha mais justa nos títulos (1.15) e 1.5 no corpo.
- Relógios, contadores e valores com `font-variant-numeric: tabular-nums`, para os números não "dançarem" a cada minuto.
- Hierarquia por peso, não só por tamanho.

**Feedback em quatro tipos, sempre com causa clara**
- **Status:** o relógio da demanda.
- **Conclusão:** toast "Demanda concluída" com `check`; ao copiar, o ícone `copy` vira `check` por 1,2 s no mesmo frame da cópia.
- **Aviso:** âmbar.
- **Erro:** vermelho inline, junto do campo, não só no envio.

**Movimento reduzido**
- `prefers-reduced-motion` → sem escala nem deslize; só troca de opacidade de 150 ms.
- Nada em loop. A troca claro↔escuro é suave, sem salto de brilho.

## 6. Ficou para quem constrói

- Ajuste fino de espaçamento dos ícones e alinhamento óptico.
- Texto exato das linhas de explicação da urgência (seguindo o tom atual: frases curtas, sem "por favor").
- Movimento: seguir 5.8.
- Testes:
  - cenário SQL local cen6 para prazo útil: sexta 17:50, Hoje depois das 16:00, Urgente cruzando 18:00, pausa e retomada, troca de urgência pela ADM, recusa para o consultor;
  - Playwright com relógio simulado para tolerância e atraso;
  - regressões t20n, t28, t31, t34 e t36.

## 7. Ordem de entrega

1. 06 escrito e testado localmente. Rodar na produção só com o "sim" do Gab, depois do 05.
2. App 1.6.0: tokens, ícones, prazos, avisos e bloco "Em aberto".
3. Zip mais as instruções. O Gab publica a tag v1.6.0.

## 8. Chamadas feitas por mim (conferir)

- Horário útil seg–sex 9h–18h, sem feriados nesta versão.
- Aviso de atraso vai para toda a ADM e é marcado como visto por PC, não na base.
- "Hoje" aberto depois das 16:00 vira 17:00 do próximo dia útil.
- Relógio de tolerância e atraso verificado no app a cada 60 s, sem job no servidor.
- Tabler como conjunto de ícones.
- Os três cabeçalhos navy viram painéis claros.
- A ADM troca a urgência e o consultor não troca depois de abrir.
