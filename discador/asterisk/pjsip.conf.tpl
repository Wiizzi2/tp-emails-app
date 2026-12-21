; Ecossistema TP · central · PJSIP
; Gerado na partida do contêiner a partir do .env do servidor (iniciar.sh). Não guarde o .conf gerado.
; Ramais NÃO estão aqui: a ponte cria cada ramal por ARI (sorcery em memória, ver sorcery.conf).

[global]
type=global
user_agent=TP Central
; sem endpoint anônimo: quem não for o tronco nem um ramal com senha recebe 401/403 e vira evento de segurança (fail2ban)
endpoint_identifier_order=ip,username

[system]
type=system
disable_tcp_switch=yes

; ---------- transportes ----------
; WebRTC: o Ecossistema conecta em wss://DOMINIO:8089/ws. O TLS fica no Caddy, que repassa só /ws para
; 127.0.0.1:8088. Por isso cada ramal só aceita SIP vindo de 127.0.0.1 (deny/permit que a ponte grava no ramal).
[transport-ws]
type=transport
protocol=ws
bind=0.0.0.0

; Operadora: UDP 5060. O firewall (firewall.sh) só deixa entrar o IP da operadora nesta porta.
[transport-tronco]
type=transport
protocol=udp
bind=0.0.0.0:5060
external_media_address=${IP_PUBLICO}
external_signaling_address=${IP_PUBLICO}
local_net=127.0.0.0/8
local_net=10.0.0.0/8
local_net=172.16.0.0/12
local_net=192.168.0.0/16

; ---------- tronco da operadora (modelo: a operadora ainda não foi escolhida) ----------
[tronco-auth]
type=auth
auth_type=userpass
username=${TRONCO_USUARIO}
password=${TRONCO_SENHA}

[tronco]
type=aor
contact=sip:${TRONCO_HOST}:${TRONCO_PORTA}
qualify_frequency=60

[tronco]
type=endpoint
transport=transport-tronco
context=entrada
disallow=all
allow=${TRONCO_CODECS}
aors=tronco
outbound_auth=tronco-auth
from_domain=${TRONCO_HOST}
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes
dtmf_mode=rfc4733
send_pai=yes
trust_id_outbound=yes
; nada de reencaminhar (REFER) para fora: evita fraude de ligação paga
allow_transfer=no

[tronco]
type=identify
endpoint=tronco
match=${TRONCO_HOST}
