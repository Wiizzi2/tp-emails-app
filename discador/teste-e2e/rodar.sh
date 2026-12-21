#!/bin/bash
# Teste local da central, de ponta a ponta. Precisa de Docker e do Postgres local com as migrações (porta 5499).
#   ./rodar.sh          sobe, testa e derruba
#   MANTER=1 ./rodar.sh deixa os contêineres de pé para olhar
set -u
cd "$(dirname "$0")"
PSQL="psql -h ${PGHOST:-/tmp} -p ${PGPORT:-5499} -U postgres -d ${PGDATABASE:-t} -v ON_ERROR_STOP=1 -Atq"
DC="docker compose -f docker-compose.yml"
U=00000000-0000-0000-0000-0000000e2e01
RAMAL=291; DID=+551130009291
falhas=0; ok() { echo "  OK   $1"; }; ruim() { echo "  FALHA $1"; falhas=$((falhas+1)); }
espera() { for _ in $(seq 1 "$2"); do eval "$1" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
central() { $DC exec -T central asterisk -rx "$1"; }
fone() { $DC exec -T telefone asterisk -rx "$1"; }
operadora() { $DC exec -T operadora asterisk -rx "$1"; }

limpar_base() {
  $PSQL -c "delete from ligacoes where quem = '$U'; delete from perfis where id = '$U'; delete from auth.users where id = '$U';" >/dev/null
}
derrubar() {
  [ -n "${BASE_PID:-}" ] && kill "$BASE_PID" 2>/dev/null
  if [ "${MANTER:-0}" != 1 ]; then $DC down -v --remove-orphans >/dev/null 2>&1; limpar_base; fi
}
trap derrubar EXIT

echo "== preparando"
$PSQL -f ../../supabase/21_discador_central.sql >/dev/null
limpar_base
$PSQL -c "insert into auth.users (id, email) values ('$U', 'central-e2e@exemplo.test');
          insert into perfis (id, email, nome, papel, ativo, ramal, did) values ('$U', 'central-e2e@exemplo.test', 'Teste Central', 'consultor', true, '$RAMAL', '$DID')
          on conflict (id) do update set ativo = true, ramal = '$RAMAL', did = '$DID', papel = 'consultor';" >/dev/null
$DC down -v --remove-orphans >/dev/null 2>&1
rm -rf saida; mkdir -p saida/{gravacoes,operadora,telefone,fone}; chmod -R 777 saida
node base-falsa.js > saida/base-falsa.log 2>&1 & BASE_PID=$!
$DC up -d --build central ponte operadora caddy >saida/compose.log 2>&1 || { cat saida/compose.log; exit 1; }
espera "$DC logs ponte 2>&1 | grep -q 'ARI conectado'" 40 || { ruim "ponte não conectou no ARI"; $DC logs ponte | tail -20; exit 1; }

echo "== credencial"
st=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Authorization: Bearer jwt-falso' http://172.30.0.10:3000/credencial)
[ "$st" = 401 ] && ok "JWT inválido recusado (401)" || ruim "JWT inválido deu $st"
CRED=$(curl -s -X POST -H "Authorization: Bearer jwt-teste-$U" http://172.30.0.10:3000/credencial)
SENHA=$(node -e "const c=JSON.parse(process.argv[1]);if(c.ramal!=='$RAMAL'||!/^[A-Za-z0-9]{24}$/.test(c.senha))process.exit(1);console.log(c.senha)" "$CRED") \
  && ok "credencial com ramal $RAMAL e senha de 24 caracteres" || { ruim "credencial: $CRED"; exit 1; }
central "pjsip show endpoint $RAMAL" | grep -q "InAuth:  $RAMAL/$RAMAL" && ok "ramal criado no Asterisk (memória, por ARI)" || ruim "ramal não apareceu no Asterisk"
grep -rq "$SENHA" ../asterisk saida/gravacoes 2>/dev/null && ruim "senha SIP apareceu em arquivo" || ok "senha SIP não está em nenhum arquivo"
central "dialplan show globals" | grep -q "MAX_CANAIS=[1-9]" && ok "limite de ligações ($(central 'dialplan show globals' | grep -o 'MAX_CANAIS=[0-9]*'))" || ruim "MAX_CANAIS não foi definido"

sed "s/RAMAL/$RAMAL/g; s/SENHA/$SENHA/g" telefone/pjsip.conf.tpl > saida/telefone/pjsip.conf
$DC up -d telefone >>saida/compose.log 2>&1
espera "fone 'pjsip show registrations' | grep -q Registered" 30 && ok "telefone de teste registrado com a credencial" || ruim "telefone não registrou"

echo "== portas"
espera "$DC exec -T central curl -sk https://localhost/saude | grep -q ok" 20 && ok "ponte por HTTPS (Caddy :443): /saude" || ruim "ponte não responde pelo Caddy"
st=$($DC exec -T central curl -sk -o /dev/null -w '%{http_code}' -u ponte:senha-de-teste-do-ari https://localhost:8089/ari/endpoints)
[ "$st" = 404 ] && ok "ARI não passa pelo 8089 (404)" || ruim "ARI pelo 8089 deu $st"
r=$($DC exec -T ponte node /teste/wss-register.js $RAMAL)
[ "$r" = "SIP/2.0 401 Unauthorized" ] && ok "SIP por wss://:8089/ws chega ao Asterisk e pede senha ($r)" || ruim "WSS: $r"
curl -s -m 3 http://172.30.0.10:8088/ari/endpoints >/dev/null 2>&1 && ruim "ARI aberto fora do servidor" || ok "ARI (8088) fechado para fora"
curl -s -m 3 "http://172.30.0.10:3001/rota?did=1" >/dev/null 2>&1 && ruim "rota interna aberta fora do servidor" || ok "rota interna (3001) fechada para fora"

echo "== saída: ramal -> operadora, grava, ponte fecha na base"
LIG=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal) values (proximo_protocolo(), '$U', '+5511987654321', 'saida', 'central') returning id")
fone "dialplan set global LIG $LIG" >/dev/null
fone "channel originate Local/+5511987654321@ligar extension s@tocar" >/dev/null
espera "grep -q 'para=11987654321' saida/operadora/chamadas.log" 15 && ok "operadora recebeu: $(tail -1 saida/operadora/chamadas.log)" || ruim "a ligação não chegou na operadora"
grep -q "de=1130009291 para=11987654321" saida/operadora/chamadas.log && ok "número mostrado é o DID da pessoa (formato nacional)" || ruim "número mostrado errado"
espera "[ -n \"\$($PSQL -c \"select 1 from ligacoes where id = '$LIG' and fim is not null\")\" ]" 25 && ok "ponte chamou ligacao_central" || ruim "ligação não foi fechada na base"
read -r AT FIM DUR GRAV APAGAR <<<"$($PSQL -F' ' -c "select atendeu_em is not null, fim is not null, duracao_s, gravacao, apagar_em = ((inicio at time zone 'America/Sao_Paulo')::date + interval '1 year')::date from ligacoes where id = '$LIG'")"
[ "$AT" = t ] && ok "atendeu_em gravado" || ruim "sem atendeu_em"
[ -n "$DUR" ] && [ "$DUR" -ge 4 ] && [ "$DUR" -le 9 ] && ok "duracao_s = $DUR (operadora fica 5 s)" || ruim "duracao_s = $DUR"
ANO_MES=$(TZ=America/Sao_Paulo date +%Y/%m)
[ "$GRAV" = "/gravacoes/$ANO_MES/$LIG.ogg" ] && ok "caminho da gravação: $GRAV" || ruim "gravacao = $GRAV"
[ "$APAGAR" = t ] && ok "apagar_em = 1 ano" || ruim "apagar_em errado"
F="saida/gravacoes/$ANO_MES/$LIG.ogg"
if [ -s "$F" ] && head -c 4 "$F" | grep -q OggS; then ok "arquivo Ogg gravado ($(stat -c %s "$F") bytes)"; else ruim "arquivo de gravação ausente ou vazio"; fi

echo "== recusas"
n0=$(wc -l < saida/operadora/chamadas.log)
fone "dialplan set global LIG nenhum" >/dev/null
fone "channel originate Local/+5511987654321@ligar extension s@tocar" >/dev/null; sleep 4
fone "dialplan set global LIG $LIG" >/dev/null
fone "channel originate Local/+12025550100@ligar extension s@tocar" >/dev/null; sleep 4
fone "channel originate Local/+5509001234567@ligar extension s@tocar" >/dev/null; sleep 4
[ "$(wc -l < saida/operadora/chamadas.log)" = "$n0" ] && ok "sem X-Ligacao, internacional e 0900: nada chega na operadora" || ruim "ligação recusável passou"
OUTRA=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal) select proximo_protocolo(), id, '+5511987654321', 'saida', 'central' from perfis where id <> '$U' and ativo and ramal is not null limit 1 returning id")
VELHA=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal, inicio) values (proximo_protocolo(), '$U', '+5511987654321', 'saida', 'central', now() - interval '3 minutes') returning id")
for X in "$OUTRA" "$(cat /proc/sys/kernel/random/uuid)" "$VELHA" "$LIG"; do
  fone "dialplan set global LIG $X" >/dev/null; fone "channel originate Local/+5511987654321@ligar extension s@tocar" >/dev/null; sleep 3
done
[ -n "$OUTRA" ] && [ "$(wc -l < saida/operadora/chamadas.log)" = "$n0" ] && ok "X-Ligacao de outra pessoa, inventado, velho (3 min) ou já usado: recusado" || ruim "X-Ligacao indevido passou"
LIG5=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal) values (proximo_protocolo(), '$U', '+5511987654321', 'saida', 'central') returning id")
fone "dialplan set global LIG $LIG5" >/dev/null
# a ponte devolve o limite a cada 3 s: segura o 0 enquanto a ligação tenta entrar
( for _ in $(seq 1 15); do central "dialplan set global MAX_CANAIS 0" >/dev/null; sleep 0.2; done ) & SEGURA=$!
sleep 0.5; fone "channel originate Local/+5511987654321@ligar extension s@tocar" >/dev/null; wait $SEGURA; sleep 1
[ "$(wc -l < saida/operadora/chamadas.log)" = "$n0" ] && ok "acima do limite de ligações ao mesmo tempo: recusada" || ruim "limite de ligações não segurou"
espera "central 'dialplan show globals' | grep -q 'MAX_CANAIS=[1-9]'" 10 && ok "a ponte devolve o limite certo sozinha" || ruim "MAX_CANAIS não voltou"
[ "$(grep -c 'dialstatus=CHANUNAVAIL' saida/fone/discou.log)" = 7 ] && [ "$(grep -c 'dialstatus=CONGESTION' saida/fone/discou.log)" = 1 ] && ! grep -q 'dialstatus=ANSWER' saida/fone/discou.log && ok "as 8 recusadas voltaram ao ramal (7 indisponíveis, 1 central cheia)" || ruim "discou.log: $(cat saida/fone/discou.log)"

echo "== entrada: DID -> ramal dono"
operadora "channel originate Local/1130009291@sai extension s@escutar" >/dev/null
espera "grep -q atendi saida/fone/atendi.log" 15 && ok "ramal dono atendeu: $(tail -1 saida/fone/atendi.log)"; grep -q "de=11987654321 chamada=[0-9]" saida/fone/atendi.log && ok "ramal recebeu o número do cliente e o X-Chamada" || ruim "atendi.log: $(cat saida/fone/atendi.log)" || ruim "entrada não tocou no ramal dono"
EL=$(sed -n 's/.* lig=\([0-9a-f-]*\) prot=\(TP[0-9-]*\).*/\1/p' saida/fone/atendi.log | head -1)
EP=$(sed -n 's/.* prot=\(TP[0-9-]*\).*/\1/p' saida/fone/atendi.log | head -1)
[ -n "$EL" ] && [ -n "$EP" ] && ok "ramal recebeu X-Ligacao e X-Protocolo ($EP)" || ruim "sem X-Ligacao/X-Protocolo na entrada"
espera "[ -n \"\$($PSQL -c \"select 1 from ligacoes where id = '$EL' and fim is not null\")\" ]" 15 && ok "entrada fechada na base" || ruim "entrada não fechou"
read -r EQ ED EC EA EDUR EG <<<"$($PSQL -F' ' -c "select quem, direcao, canal, atendeu_em is not null, duracao_s, gravacao from ligacoes where id = '$EL'")"
[ "$EQ $ED $EC $EA" = "$U entrada central t" ] && [ -n "$EDUR" ] && [ "$EDUR" -ge 2 ] && ok "entrada registrada: de quem atendeu, atendida, duracao_s=$EDUR" || ruim "entrada: $EQ $ED $EC $EA $EDUR"
[ "$EG" = "/gravacoes/$ANO_MES/$EL.ogg" ] && [ -s "saida/gravacoes/$ANO_MES/$EL.ogg" ] && ok "entrada gravada em $EG" || ruim "entrada sem gravação ($EG)"
operadora "channel request hangup all" >/dev/null; sleep 2
n1=$(wc -l < saida/fone/atendi.log)
operadora "channel originate Local/1130009999@sai extension s@escutar" >/dev/null
espera "[ \$(wc -l < saida/fone/atendi.log) -gt $n1 ]" 15 && ok "DID sem dono toca para o Comercial: $(tail -1 saida/fone/atendi.log)" || ruim "DID sem dono não tocou"
sleep 4; operadora "channel request hangup all" >/dev/null

echo "== entrar de novo e trocar o DID"
SENHA2=$(curl -s -X POST -H "Authorization: Bearer jwt-teste-$U" http://172.30.0.10:3000/credencial | node -pe 'JSON.parse(require("fs").readFileSync(0)).senha')
[ "${#SENHA2}" = 24 ] && [ "$SENHA2" != "$SENHA" ] && ok "novo login: outra senha" || ruim "novo login falhou ($SENHA2)"
r=$($DC exec -T ponte node /teste/wss-register.js $RAMAL "$SENHA2")
[ "$r" = "SIP/2.0 401 Unauthorized" ] && $DC logs central 2>&1 | grep -q "Not match Endpoint ACL" && ok "senha certa vinda de IP fora do permit do ramal: recusada pelo ACL ($r)" || ruim "ACL do ramal: $r"
sed "s/RAMAL/$RAMAL/g; s/SENHA/$SENHA/g" telefone/pjsip.conf.tpl > saida/telefone/pjsip.conf; $DC exec -T telefone cp /etc/asterisk/tp/pjsip.conf /etc/asterisk/pjsip.conf
fone "module reload res_pjsip.so" >/dev/null; sleep 1; fone "pjsip send register nossa-registro" >/dev/null
sleep 3; fone "pjsip show registrations" | grep -q Registered && ruim "senha antiga ainda registra" || ok "senha antiga não registra mais"
sed "s/RAMAL/$RAMAL/g; s/SENHA/$SENHA2/g" telefone/pjsip.conf.tpl > saida/telefone/pjsip.conf; $DC exec -T telefone cp /etc/asterisk/tp/pjsip.conf /etc/asterisk/pjsip.conf
fone "module reload res_pjsip.so" >/dev/null; sleep 1; fone "pjsip send register nossa-registro" >/dev/null
espera "fone 'pjsip show registrations' | grep -q Registered" 15 && ok "senha nova registra" || ruim "senha nova não registrou"
LIG3=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal) values (proximo_protocolo(), '$U', '+5511999990000', 'saida', 'central') returning id")
fone "dialplan set global LIG $LIG3" >/dev/null
fone "channel originate Local/+5511999990000@ligar extension s@tocar" >/dev/null; sleep 3
$PSQL -c "update perfis set did = '+551130009292' where id = '$U'" >/dev/null
sleep 6
central "core show channels concise" | grep -q "PJSIP/$RAMAL" && ok "ligação continua enquanto o DID é trocado" || ruim "trocar o DID derrubou a ligação"
fone "channel request hangup all" >/dev/null; sleep 2
LIG4=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal) values (proximo_protocolo(), '$U', '+5511987654321', 'saida', 'central') returning id")
fone "dialplan set global LIG $LIG4" >/dev/null
fone "channel originate Local/+5511987654321@ligar extension s@tocar" >/dev/null
espera "grep -q 'de=1130009292' saida/operadora/chamadas.log" 15 && ok "próxima ligação sai com o DID novo" || ruim "DID novo não apareceu: $(tail -1 saida/operadora/chamadas.log)"
sleep 6

echo "== desligado em Acessos: ramal para na hora, com a ligação no meio"
LIG2=$($PSQL -c "insert into ligacoes (protocolo, quem, numero, direcao, canal) values (proximo_protocolo(), '$U', '+5511999990000', 'saida', 'central') returning id")
fone "dialplan set global LIG $LIG2" >/dev/null
fone "channel originate Local/+5511999990000@ligar extension s@tocar" >/dev/null
espera "central 'core show channels concise' | grep -q PJSIP/$RAMAL" 10 || true
sleep 3
central "core show channels concise" | grep -q "PJSIP/$RAMAL" && ok "ligação em andamento" || ruim "ligação longa não começou"
T0=$(date +%s)
$PSQL -c "update perfis set ativo = false where id = '$U'" >/dev/null
espera "! central 'core show channels concise' | grep -q PJSIP/$RAMAL" 15 && ok "ligação derrubada em $(( $(date +%s) - T0 )) s" || ruim "ligação continuou depois de desligar"
espera "! central 'pjsip show endpoints' | grep -q 'Endpoint:  $RAMAL '" 5 && ok "ramal apagado do Asterisk" || ruim "ramal continua no Asterisk"
espera "[ -n \"\$($PSQL -c \"select 1 from ligacoes where id = '$LIG2' and fim is not null\")\" ]" 15 && ok "ligação derrubada também fechou na base (duracao_s=$($PSQL -c "select duracao_s from ligacoes where id='$LIG2'"))" || ruim "ligação derrubada ficou aberta"
st=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer jwt-teste-$U" http://172.30.0.10:3000/credencial)
[ "$st" = 403 ] && ok "nova credencial recusada para quem foi desligado (403)" || ruim "credencial depois de desligar deu $st"

echo
if [ "$falhas" = 0 ]; then echo "TUDO OK"; else echo "$falhas FALHA(S)"; echo "--- ponte"; $DC logs ponte 2>&1 | tail -30; fi
exit "$falhas"
