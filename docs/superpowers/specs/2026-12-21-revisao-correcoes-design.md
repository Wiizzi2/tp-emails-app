# Ecossistema TP · Revisão e correções antes de novidades (21/12/2026)

## Por quê
Antes de acrescentar coisas novas, deixar o que já existe seguro e coerente: ninguém mexe no que não é seu, as contas de dinheiro não dependem do computador de quem usa e nada fica parado sem dono. A equipe está crescendo (SDRs, gestora dos SDRs), então os furos aparecem mais.

## Como (aprovado: opção 2)
1. Revisão completa escrita: cada item com gravidade, o que acontece hoje e a correção proposta.
2. Correções em três lotes, cada um testado e publicado com o ok do Gab:
   - **Lote A, permissões e dados**
   - **Lote B, dinheiro e regras**
   - **Lote C, facilidades de tela** (escolhidas pelo Gab depois da revisão)

Alternativas descartadas: uma versão grande só (risco de quebrar muita coisa junto) e só o documento (atrasa correções de segurança).

## Decidido pelo Gab
- **Quem sai da TP:** só desliga depois de redistribuir os clientes abertos. Os da Carteira continuam com a pessoa, por causa da comissão.
- **Feriados:** Tom e Master decidem.
- **Cliente duplicado:** continua bloqueado; a gestora dos SDRs e o gestor recebem aviso com quem tentou e com quem está.
- **1º boleto não pago:** aviso ao consultor e à ADM nos dias 1, 7 e 15 de atraso; no dia 30, o Tom decide cancelar ou manter.
- **Sessão:** fica como está (sem pedir senha de novo).
- **Envio de e-mail:** fica como está.
- **Fotos no login:** correção aplicada e funcionando (arquivo `17_fotos_login.sql` ainda não está no GitHub).

## Achados até agora e correção (chamadas de Claude, para o Gab conferir)
| Lote | Achado | Correção |
|---|---|---|
| A | Gestora dos SDRs ainda anexa e apaga documentos de clientes que não abre | Anexar e apagar só com o mesmo acesso de abrir |
| A | ADM pode mudar qualquer campo de uma demanda | ADM só muda situação e resposta |
| A | Desligar alguém deixa clientes parados (decidido acima) | Bloqueio e lista para redistribuir em Acessos |
| B | Valor do pagamento calculado no computador do Tom; a base só confere a soma | A base recalcula os valores e recusa se não bater |
| B | Feriados só pelo Tom | Tom e Master |
| B | Boleto não pago: aviso único | Avisos 1/7/15 e decisão no dia 30 |
| B | Cliente duplicado sem aviso | Aviso à gestora dos SDRs e ao gestor |
| C | Datas na tela usam o fuso do computador | Sempre horário de São Paulo |

## Ainda a revisar
Telas de cada papel (SDR, consultor, gestora, gestor, ADM, Select, Master), chat e recados, modelos de e-mail por dentro, avisos do computador, e conferência só de leitura dos dados de produção (clientes sem dono, cartões em etapa errada, vendas sem vencimento, pessoas sem login).

## Fora do escopo
Salários do Eric e da Sofia (o Gab informa depois). Novas funções.

## Regras de sempre
Nada em produção sem ok; nomes, e-mails, fotos e valores fora do GitHub; código legível fora do repositório público; não mudar appId, nome, executável nem pasta de dados.
