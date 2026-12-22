# Discador em demonstração + FDI — desenho (aprovado 22/12/2026)

## 1. Discador em modo demonstração (prioridade: apresentar hoje)
- Só Master vê o botão "Modo demonstração"; liga a aba Discador com faixa "Demonstração · dados fictícios". Nada vai para a base, nenhuma ligação real.
- Discador automático: vários números chamando ao mesmo tempo; o primeiro que atende fica, os outros desligam. Chave automático/manual.
- Listas: escolher planilha → prévia → relatório (entraram, repetidos, bloqueados, inválidos) → busca de dados das empresas em tempo real com barra, quantas faltam e tempo estimado (simulado ~2 s/empresa; 500 ≈ 17 min, mostrado acelerado na demo).
- Na ligação: ficha da empresa, protocolo TP+AAMMDD-NNNN, cronômetro, gravação.
- Depois: resultado, resumo por IA, "SMS enviado com link do WhatsApp"; regras visíveis (3 tentativas/7 dias, 9h–18h, não ligar mais).
- Painel: por consultor (ligações, atendidas, tempo falado, conversões), gráfico, últimas chamadas com gravação.
- Visual do Ecossistema, movimento só transform/opacity 150–250 ms, prefers-reduced-motion. Não-objetivo: funcionalidade real (vem com a central).
- Abordagem: arquivos novos isolados (eco/demo.js, eco/demo.css com prefixo `dm-`), gancho mínimo no eco.js. Rejeitado: página separada (Gab escolheu o botão), aba para todos.

## 2. FDI
- Venda de consultor: líquido após IOF e advogado → 10% vai ao FDI; consultor recebe 90%. Só consultor.
- Aba "FDIs": Tom/Master veem todos (por venda e acumulado do ano); consultor vê só o seu.
- Pagamento de dezembro soma o FDI do ano e zera o ano seguinte. Precisa SQL novo (roda em produção só com "sim" do Gab).
