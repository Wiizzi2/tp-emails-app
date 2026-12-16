# Ecossistema TP 2.0 · RD + E-mails · design aprovado (15/12/2026)

## Intenção
Um programa só, com dois aplicativos: **RD** (do cadastro ao contrato assinado) e **E-mails** (o TP E-mails atual, sem mudança). O mesmo cliente, código e histórico nos dois.

## Decidido pelo Gab
- Painel inicial com os 2 únicos programas. Nome do programa: **Ecossistema TP**. Mesmo repositório.
- O RD não envia e-mail. Um atalho no cartão abre o E-mails com o cliente e o modelo escolhidos.
- Só entra quem uma pessoa cadastrar, no RD ou pelo primeiro e-mail de venda. Nada de planilha. Quem está no dia a dia não entra.
- O gestor distribui. Consultor vê só os dele. Gestor vê a equipe. Master vê tudo.
- Sem tempo de resposta por consultor e sem textos de horas úteis.
- Fotos e nomes reais, ícones em tudo, menos branco, cor em movimento.

## Abordagens
1. **Duas telas na mesma janela, ligadas pelo processo principal (escolhida).** A tela de e-mails publicada não muda, então nada do que já funciona é reescrito.
2. Reescrever tudo numa página: exigiria o código-fonte da 1.6.0, que não está no repositório.
3. Dois programas: dois logins e avisos repetidos.

## Como a cor se move
Cada etapa tem um azul da marca, do navy (Novos) ao azul vivo (Fechamento). O cartão muda de cor quando o cliente avança. O fundo tem luz lenta, feita só com `transform`, e para quando a janela não está em uso ou com movimento reduzido.

## Etapas
novo › distribuir › contato › estudo › negociacao › fechamento · saídas: ganho, declinado.
E-mail copiado move o cartão (só para a frente): primeiro → estudo; cotacao e planoacao → negociacao; pedido → fechamento; efetivacao e repasse → ganho.

## Regras de acesso
Iguais às do documento `claude/tp-ecossistema-rd-regras.md`. Todas valem na base, não só na tela.

## Decisões do construtor
- `master` é uma marca separada do papel, para não mudar o que ADM e gestor já fazem no E-mails.
- O login novo ainda é criado no painel do Supabase. O Master define nome, papel e se está ativo.
- `appId`, `name` do pacote, executável e pasta de dados ficam iguais, para a atualização automática e o login continuarem.
- Se a base ainda não tiver o 07, o RD avisa e o E-mails segue normal.
