#!/bin/sh
# Monta os .conf a partir dos modelos e do .env (variáveis do contêiner) e liga o Asterisk.
set -eu
falta=""
for v in IP_PUBLICO TRONCO_HOST TRONCO_PORTA TRONCO_USUARIO TRONCO_SENHA TRONCO_CODECS ARI_USER ARI_SENHA; do
  eval "x=\${$v:-}"; [ -n "$x" ] || falta="$falta $v"
done
[ -z "$falta" ] || { echo "Faltam no .env:$falta" >&2; exit 1; }
VARS='${IP_PUBLICO} ${TRONCO_HOST} ${TRONCO_PORTA} ${TRONCO_USUARIO} ${TRONCO_SENHA} ${TRONCO_CODECS} ${ARI_USER} ${ARI_SENHA} ${TRONCO_FORMATO} ${ROTA_URL} ${COMERCIAL_RESERVA}'
export COMERCIAL_RESERVA="${COMERCIAL_RESERVA:-}" TRONCO_FORMATO="${TRONCO_FORMATO:-nacional}" ROTA_URL="${ROTA_URL:-http://127.0.0.1:3001}"
D=/etc/asterisk; M=/opt/tp
envsubst "$VARS" < $M/pjsip.conf.tpl > $D/pjsip.conf
if [ "${TRONCO_REGISTRO:-nao}" = "sim" ]; then envsubst "$VARS" < $M/pjsip-registro.conf.tpl >> $D/pjsip.conf; fi
envsubst "$VARS" < $M/ari.conf.tpl > $D/ari.conf
envsubst "$VARS" < $M/extensions_globais.conf.tpl > $D/extensions_globais.conf
for f in extensions.conf http.conf sorcery.conf logger.conf modules.conf rtp.conf manager.conf; do cp $M/$f $D/$f; done
chmod 640 $D/pjsip.conf $D/ari.conf
mkdir -p /gravacoes && chown asterisk:asterisk /gravacoes /etc/asterisk/*.conf
exec /usr/local/bin/entrypoint.sh /usr/sbin/asterisk -f -n -U asterisk -p
