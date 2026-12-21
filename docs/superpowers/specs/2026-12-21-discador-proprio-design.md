# Discador próprio da TP · desenho (21/12/2026)

## Por quê
A TP paga cerca de R$ 940 por mês pelo Linkus (Yeastar, hospedado por um fornecedor) para 11 pessoas. O Gab quer tecnologia própria, dentro do Ecossistema TP, para: ligar mais rápido, parar de pagar a ferramenta, ouvir e medir as ligações, ligar com número da TP, discar automaticamente sem queimar leads, resumir cada ligação e gerar protocolo próprio. Vale para a TP toda: vendas (SDR e consultores), ADM e TP Select (ligações para clientes e para operadoras).

## Decidido pelo Gab
- **Caminho:** central própria na nuvem (Asterisk em servidor nosso em São Paulo) com linha de uma operadora VoIP brasileira. Alternativas descartadas: operadora com API, porque a parte da ligação continua sendo de terceiros; integrar o Linkus, porque a TP continua pagando.
- **Onde liga:** só pelo computador, dentro do Ecossistema, com fone de ouvido. Sem aplicativo de celular.
- **Números:** fixos novos de São Paulo, de uma operadora VoIP, só para ligar. Os chips do WhatsApp ficam fora da central e não há portabilidade do Linkus.
- **SMS:** ao fim de cada ligação atendida, o número recebe um SMS com o link do WhatsApp do consultor.
- **Gravação:** sem aviso no início da ligação. Inclui uma linha na política de privacidade da TP dizendo que as ligações são gravadas.
- **Resumo:** transcrição e resumo por serviço de IA externo, pago por uso.
- **Protocolo:** em ligações com clientes, com operadoras e de vendas.
- **Planilhas:** listas importadas no discador.
- **Dados da empresa durante a ligação:** quando alguém atende, a tela mostra os dados da lista e busca informações da empresa na hora, para o consultor usar na conversa.
- **Troca:** o Linkus e a central nova funcionam juntos por 2 semanas. O Linkus só é desligado depois de 10 dias úteis sem queda. Se a central cair, a equipe volta para o celular da empresa.
- **Número:** um número fixo por pessoa (11). Quem liga de volta cai em quem falou com ele.
- **Custo:** sem teto agora; primeiro funcionar, depois cortar. O custo mensal fica visível para o Master.
- **Individual:** cada consultor tem acesso igual ao RD, a própria fila e o próprio modo automático, e pode trocar entre automático e manual a qualquer momento.

## Chamadas de Claude (o Gab pode corrigir)
- **Automático:** até 3 números por vez para cada consultor. O primeiro que atende vai para ele, e os outros, ainda tocando, são desligados na hora. Se dois atendem juntos, o segundo ouve uma frase gravada ("A TP Consultoria vai te retornar em instantes") e vai para o topo da fila de retorno do consultor. Se isso passar de 3% das ligações atendidas no dia, o consultor passa a ligar para 2 números por vez, e se passar de novo, para 1.
- **Proteção dos leads:** toca por 25 s; no máximo 3 tentativas por número em 7 dias; dias úteis das 9h às 18h, sem feriados (tabela `feriados`); "Não ligar mais" vale para sempre e para todas as listas.
- **Listas:** Excel/CSV; na importação, a pessoa escolhe que coluna é cada campo. Telefones são normalizados para o formato +55, duplicados são unidos e os bloqueados ficam de fora. Contato da lista só vira cliente no RD quando atende e conversa (resultado diferente de "não atendeu" ou "número errado"). Cada lista tem um dono; o gestor e o Master distribuem listas.
- **Durante a ligação:** dados da lista + Receita pelo CNPJ (situação, sócios, CNAE, endereço) em menos de 2 s, por API pública e cache. Uma IA faz um resumo de 3 a 4 linhas. A busca ampla na internet aparece quando chegar, sem atrasar a ligação.
- **Protocolo:** `TP` + AAMMDD + `-` + sequência de 4 dígitos por dia, gerado pela base para toda ligação com cliente e registro manual (WhatsApp/celular). Em ligação para operadora, há um campo para o protocolo dela.
- **Gravações:** guardadas no nosso servidor por 1 ano e apagadas sozinhas depois. Quem ouve: a própria pessoa; o Master todas; o gestor e a gestora dos SDRs, as dos clientes que já veem. O link para ouvir expira em pouco tempo e só abre para quem pode ouvir.
- **Resultado em um clique:** atendeu e conversou, não atendeu, caixa postal, número errado, retornar (com data), não ligar mais.
- **Painel:** ligações, atendidas, tempo falado e conversas que viraram cliente, por pessoa e por dia, com o mesmo acesso do RD.
- **Ligações de entrada:** tocam para quem ligou para aquele número nos últimos 7 dias; se não houver ninguém ou ninguém atender, para todos do Comercial. Sem menu.
- **WhatsApp e celular:** botão "Registrar ligação" para anotar o resultado e gerar o protocolo de ligações feitas fora da central.

- **ADM e TP Select:** só ligação manual e "Registrar ligação", sem listas, sem modo automático e sem criar cliente no RD. Ouvem as gravações dos clientes que já veem.
- **Gestora dos SDRs:** é a marca `lider_sdr` que já existe.
- **Limites de horário e de 3 tentativas:** valem só para listas e para o modo automático. Ligação manual e retorno ficam livres.
- **Protocolo:** um por ligação. Ligado ao cliente do RD quando houver; ligação para operadora pode ficar sem cliente, com operadora e assunto.
- **WhatsApp de cada um:** campo novo no cadastro da pessoa, mantido pelo Master em Acessos. Sem ele, o SMS usa o WhatsApp geral da TP.
- **Gravações:** no disco do servidor de telefonia, com cópia diária para outro lugar. O Supabase guarda só o registro e o caminho.
- **IA:** resume só ligações atendidas com mais de 30 s.

## Fases
1. Ligação manual pelo Ecossistema, gravação, protocolo, resultado, listas e painel. **Ao fim desta fase, o Linkus é desligado.**
2. Modo automático por consultor e SMS.
3. Dados da empresa na tela, resumo por IA e busca na internet.

## Restrições
- Mesmas regras do Ecossistema: nada em produção sem ok do Gab; nada da equipe no GitHub; só código embaralhado no repositório público; não mudar appId, nome, executável nem pasta de dados.
- Anatel: nada de chamada muda, nada de ligação em massa sem atendente, número sempre real e da TP (sem número falso).
- LGPD: lista com base legal confirmada pelo Tom antes de importar; gravações e dados só para quem pode ver; "não ligar mais" respeitado sempre.
- O servidor de telefonia precisa de proteção contra fraude de ligação (senhas fortes, só aceita o Ecossistema, limite de gasto por dia na operadora).
- Supabase continua sendo a base (perfis, RD, protocolos, resultados); o servidor de telefonia só liga, grava e avisa.

## Não faz
Aplicativo de celular, ligações em massa sem consultor, menu de atendimento ("digite 1"), portabilidade dos números do Linkus, ligar com os chips dos celulares.

## Fica para quem construir
Escolha da operadora VoIP (preço por minuto, SMS e liberação para central própria), do servidor, da biblioteca de ligação no Electron e do serviço de IA. Custos mensais estimados antes de contratar.
