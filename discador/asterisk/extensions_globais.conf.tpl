; Gerado pelo iniciar.sh a partir do .env
[globals]
; como a operadora quer os números: nacional = DDD+número (11987654321); e164 = 5511987654321
TRONCO_FORMATO=${TRONCO_FORMATO}
; ligações ao mesmo tempo; a ponte troca pelo número de ramais ativos assim que conecta. 0 = ninguém liga
MAX_CANAIS=0
; rota de entrada: serviço interno da ponte (nunca exposto)
ROTA=${ROTA_URL}
; grupo de reserva da entrada, no formato do Dial (PJSIP/201&PJSIP/202): toca quando a ponte não responde /rota. Vazio = a ligação cai
COMERCIAL_RESERVA=${COMERCIAL_RESERVA}
