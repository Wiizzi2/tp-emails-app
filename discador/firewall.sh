#!/bin/sh
# Firewall do servidor da central (ufw). Rode como root depois de preencher o .env.
# Abre: 22 (SSH), 80 (Let's Encrypt), 443 (ponte), 8089 (WebRTC), 10000-20000/udp (áudio).
# A 5060/udp (SIP) só para o IP da operadora. ARI (8088) e a rota interna (3001) ficam presos em 127.0.0.1.
set -eu
cd "$(dirname "$0")"
TRONCO_IP=$(grep '^TRONCO_IP=' .env | cut -d= -f2)
[ -n "$TRONCO_IP" ] || { echo "Preencha TRONCO_IP no .env"; exit 1; }
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 8089/tcp
ufw allow 10000:20000/udp
ufw allow from "$TRONCO_IP" to any port 5060 proto udp
ufw --force enable
ufw status verbose
