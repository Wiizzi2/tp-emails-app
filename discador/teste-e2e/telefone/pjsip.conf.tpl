; "ramal" de teste: o rodar.sh preenche RAMAL e SENHA com a credencial que a ponte devolveu
[transport-udp]
type=transport
protocol=udp
bind=0.0.0.0:5060

[nossa-auth]
type=auth
auth_type=userpass
username=RAMAL
password=SENHA

[nossa]
type=aor
contact=sip:172.30.0.10:5060

[nossa]
type=endpoint
transport=transport-udp
context=fone
disallow=all
allow=ulaw,alaw
outbound_auth=nossa-auth
aors=nossa
from_user=RAMAL
direct_media=no

[nossa]
type=identify
endpoint=nossa
match=172.30.0.10

[nossa-registro]
type=registration
transport=transport-udp
outbound_auth=nossa-auth
server_uri=sip:172.30.0.10:5060
client_uri=sip:RAMAL@172.30.0.10
contact_user=RAMAL
retry_interval=5
expiration=120
