# Revisão do Ecossistema TP · dezembro de 2026

Gravidade: alta (dados ou dinheiro errados), média (trabalho parado ou acesso a mais), baixa (incômodo).

| # | Grav. | Hoje | Correção | Lote |
|---|---|---|---|---|
| 1 | alta | Gestora dos SDRs anexa e apaga documentos de clientes que não abre | Anexar e apagar com o mesmo acesso de abrir | A |
| 2 | média | ADM muda qualquer campo de uma demanda | Só situação e resposta | A |
| 3 | média | Desligar alguém deixa os clientes abertos parados | Só desliga depois de redistribuir; Carteira fica | A |
| 4 | média | Cliente criado por e-mail fica fora do RD (4 na produção, desde 15/12) | Todo cliente novo ganha cartão; sem consultor vai à fila do gestor; os 4 entram | A |
| 5 | alta | Valor do pagamento calculado só no computador do Tom | A base recalcula e recusa se não bater | B |
| 6 | média | 1º boleto não pago: um aviso só, venda esperando para sempre | Avisos nos dias 1, 7 e 15; Tom decide no dia 30 | B |
| 7 | baixa | Feriados só pelo Tom; Natal e Ano-Novo ainda sem decisão | Tom e Master decidem | B |
| 8 | baixa | Cadastro duplicado recusado sem ninguém saber | Aviso à gestora dos SDRs e ao gestor | B |
| 9 | baixa | Datas usam o fuso do computador | Sempre São Paulo | C |
| 10 | média | Fotos de quem tem login não apareciam | Corrigido em 21/12 (17_fotos_login.sql) | feito |

Conferido e sem problema: ninguém sem login lê ou executa nada; todas as tabelas com regra de acesso; nenhuma função muda dados sem conferir quem chama; botões não gravam em dobro; na produção não há cliente aberto sem dono há mais de 2 dias, venda sem vencimento, venda sem cartão, CNPJ repetido, login sem cadastro nem cliente de pessoa desligada.

Mantido por decisão do Gab: envio de e-mail casando cliente pelo CNPJ ou e-mail; programa sem pedir senha de novo.

Em aberto: 3 demandas pendentes com prazo vencido (a mais antiga de 16/12), para a ADM.
