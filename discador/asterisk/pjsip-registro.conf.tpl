; Só entra quando TRONCO_REGISTRO=sim (operadoras que exigem REGISTER em vez de liberar o IP)
[tronco-registro]
type=registration
transport=transport-tronco
outbound_auth=tronco-auth
server_uri=sip:${TRONCO_HOST}:${TRONCO_PORTA}
client_uri=sip:${TRONCO_USUARIO}@${TRONCO_HOST}
contact_user=${TRONCO_USUARIO}
retry_interval=60
forbidden_retry_interval=600
expiration=300
line=yes
endpoint=tronco
