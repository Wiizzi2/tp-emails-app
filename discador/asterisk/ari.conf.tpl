; ARI: só para a ponte. O http.conf deixa a porta 8088 presa em 127.0.0.1.
[general]
enabled=yes
pretty=no
allowed_origins=
; estas variáveis vão junto de todo evento de canal: a ponte sabe de que ligação é cada canal
channelvars=TP_LIGACAO,TP_ARQUIVO,TP_RAMAL,TP_PROTOCOLO

[${ARI_USER}]
type=user
read_only=no
password=${ARI_SENHA}
