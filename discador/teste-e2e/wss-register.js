'use strict';
// REGISTER por wss://localhost:8089/ws (Caddy -> Asterisk). Só para o teste local.
//   node wss-register.js 291          -> sem senha: espera "SIP/2.0 401 Unauthorized"
//   node wss-register.js 291 SENHA    -> responde ao desafio e mostra a resposta final
const crypto = require('node:crypto');
const WebSocket = require('/app/node_modules/ws');
const [ramal = '291', senha] = process.argv.slice(2);
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const ws = new WebSocket('wss://localhost:8089/ws', 'sip', { rejectUnauthorized: false });
const id = Math.random().toString(36).slice(2);
const pedido = (cseq, auth) => [
  'REGISTER sip:localhost SIP/2.0',
  `Via: SIP/2.0/WSS ${id}.invalid;branch=z9hG4bK${id}${cseq}`,
  'Max-Forwards: 70',
  `To: <sip:${ramal}@localhost>`,
  `From: <sip:${ramal}@localhost>;tag=${id}`,
  `Call-ID: ${id}`,
  `CSeq: ${cseq} REGISTER`,
  `Contact: <sip:${ramal}@${id}.invalid;transport=ws>`,
  ...(auth ? [auth] : []),
  'Expires: 60',
  'Content-Length: 0', '', ''].join('\r\n');
ws.on('open', () => ws.send(pedido(1)));
ws.on('message', (m) => {
  const txt = String(m); const linha = txt.split('\r\n')[0];
  const desafio = /WWW-Authenticate: Digest (.*)/i.exec(txt);
  if (senha && linha.includes('401') && desafio && !ws.respondido) {
    ws.respondido = true;
    const p = Object.fromEntries([...desafio[1].matchAll(/(\w+)="?([^",]*)"?/g)].map((x) => [x[1], x[2]]));
    const uri = 'sip:localhost'; const nc = '00000001'; const cnonce = id;
    const ha1 = md5(`${ramal}:${p.realm}:${senha}`); const ha2 = md5(`REGISTER:${uri}`);
    const resp = md5(`${ha1}:${p.nonce}:${nc}:${cnonce}:auth:${ha2}`);
    return ws.send(pedido(2, `Authorization: Digest username="${ramal}", realm="${p.realm}", nonce="${p.nonce}", uri="${uri}", response="${resp}", algorithm=MD5, qop=auth, nc=${nc}, cnonce="${cnonce}"${p.opaque ? `, opaque="${p.opaque}"` : ''}`));
  }
  console.log(linha); ws.close(); process.exit(0);
});
ws.on('error', (e) => { console.log('erro: ' + e.message); process.exit(1); });
setTimeout(() => { console.log('sem resposta'); process.exit(1); }, 5000);
