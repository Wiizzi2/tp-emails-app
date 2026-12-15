# TP E-mails · como publicar

## Primeira vez (uma vez só)
1. No GitHub (conta Wiizzi2), crie um repositório **público** e **vazio** chamado `tp-emails-app` (sem README, sem .gitignore).
2. Abra o terminal nesta pasta e rode:
   ```
   git remote add origin https://github.com/Wiizzi2/tp-emails-app.git
   git push -u origin main --tags
   ```
3. No GitHub, aba **Actions**: o "Publicar versão" roda sozinho (uns 5 minutos).
4. Na aba **Releases** aparece a versão **v1.0.0** com o `TP-E-mails-Setup-1.0.0.exe`.

Se o Actions falhar por permissão: Settings › Actions › General › Workflow permissions › **Read and write permissions** › Save, e rode de novo.

## Instalar nos PCs
- Baixe o `TP-E-mails-Setup-x.y.z.exe` em Releases e dê dois cliques. Instala sem pedir senha de administrador.
- O Windows pode mostrar "O Windows protegeu o computador" (o programa não tem certificado pago): clique em **Mais informações › Executar assim mesmo**. Só acontece na instalação.
- Cria atalho na Área de Trabalho e no menu Iniciar, abre junto com o Windows e se atualiza sozinho.

## Atualizações
Cada versão nova é uma tag `v1.0.1`, `v1.0.2`… Ao chegar a tag no GitHub, o instalador é gerado e os PCs baixam a atualização sozinhos (ao abrir o programa e a cada 2 horas); ela entra ao reiniciar o programa.

O que vai público no repositório é só o código já embaralhado (o mesmo que vai dentro do instalador). O código-fonte original fica com você, no zip do projeto.
