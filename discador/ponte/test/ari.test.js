'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { criarCentral } = require('../asterisk');

function fetchFalso(respostas = {}) {
  const pedidos = [];
  const f = async (url, op = {}) => {
    const u = new URL(url); const chave = `${op.method || 'GET'} ${u.pathname}`;
    pedidos.push({ chave, url: u, corpo: op.body ? JSON.parse(op.body) : null, auth: op.headers?.Authorization });
    const r = respostas[chave] ?? { status: 200, json: [] };
    return { ok: r.status < 300, status: r.status, json: async () => r.json, text: async () => JSON.stringify(r.json ?? '') };
  };
  f.pedidos = pedidos; return f;
}

test('ARI: criar ramal grava auth, aor e endpoint WebRTC, só aceitando SIP do proxy local', async () => {
  const fetch = fetchFalso({ 'GET /ari/asterisk/config/dynamic/res_pjsip/endpoint/201': { status: 404, json: { message: 'not found' } } });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'ponte', senha: 's3', fetch, permitir: '127.0.0.1/32' });
  await c.criarRamal({ ramal: '201', senha: 'SENHA24', did: '+551130000001', dono: 'u-ana' });
  assert.deepEqual(fetch.pedidos.map((p) => p.chave), [
    'PUT /ari/asterisk/config/dynamic/res_pjsip/auth/201',
    'PUT /ari/asterisk/config/dynamic/res_pjsip/aor/201',
    'GET /ari/asterisk/config/dynamic/res_pjsip/endpoint/201',
    'PUT /ari/asterisk/config/dynamic/res_pjsip/endpoint/201',
  ]);
  assert.equal(fetch.pedidos[0].auth, 'Basic ' + Buffer.from('ponte:s3').toString('base64'));
  const campos = (i) => Object.fromEntries(fetch.pedidos[i].corpo.fields.map((x) => [x.attribute, x.value]));
  assert.deepEqual(campos(0), { auth_type: 'userpass', username: '201', password: 'SENHA24' });
  assert.equal(campos(1).max_contacts, '1');
  const e = campos(3);
  assert.equal(e.webrtc, 'yes'); assert.equal(e.auth, '201'); assert.equal(e.aors, '201'); assert.equal(e.context, 'ramais');
  assert.equal(e.deny, '0.0.0.0/0'); assert.equal(e.permit, '127.0.0.1/32');
  const sv = fetch.pedidos[3].corpo.fields.filter((x) => x.attribute === 'set_var').map((x) => x.value);
  assert.deepEqual(sv, ['TP_DID=+551130000001', 'TP_RAMAL=201', 'TP_DONO=u-ana']);
  assert.equal(e.allow_transfer, 'no');
});

test('ARI: login de novo com o ramal já na central troca só a senha (o Asterisk não aceita PUT por cima de endpoint com set_var)', async () => {
  const atual = [{ attribute: 'TP_DID', value: '+551130000001' }, { attribute: 'TP_RAMAL', value: '201' }];
  const fetch = fetchFalso({ 'GET /ari/asterisk/config/dynamic/res_pjsip/endpoint/201': { status: 200, json: atual } });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  await c.criarRamal({ ramal: '201', senha: 'NOVA', did: '+551130000001' });
  assert.deepEqual(fetch.pedidos.map((p) => p.chave), [
    'PUT /ari/asterisk/config/dynamic/res_pjsip/auth/201',
    'PUT /ari/asterisk/config/dynamic/res_pjsip/aor/201',
    'GET /ari/asterisk/config/dynamic/res_pjsip/endpoint/201',
  ]);
});

test('ARI: DID diferente no endpoint que já existe: apaga e cria de novo', async () => {
  const atual = [{ attribute: 'TP_DID', value: '+551130000001' }];
  const fetch = fetchFalso({ 'GET /ari/asterisk/config/dynamic/res_pjsip/endpoint/201': { status: 200, json: atual } });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  await c.trocarDid('201', '+551130000009', 'u-ana');
  assert.deepEqual(fetch.pedidos.map((p) => p.chave), [
    'DELETE /ari/asterisk/config/dynamic/res_pjsip/endpoint/201',
    'PUT /ari/asterisk/config/dynamic/res_pjsip/endpoint/201',
  ]);
  assert.ok(fetch.pedidos[1].corpo.fields.some((x) => x.attribute === 'set_var' && x.value === 'TP_DID=+551130000009'));
});

test('ARI: remover ramal derruba os canais e apaga endpoint, aor e auth (404 não é erro)', async () => {
  const fetch = fetchFalso({
    'GET /ari/endpoints/PJSIP/201': { status: 200, json: { channel_ids: ['c1', 'c2'] } },
    'DELETE /ari/asterisk/config/dynamic/res_pjsip/aor/201': { status: 404, json: { message: 'not found' } },
  });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  await c.removerRamal('201');
  assert.deepEqual(fetch.pedidos.map((p) => p.chave), [
    'DELETE /ari/asterisk/config/dynamic/res_pjsip/auth/201',
    'GET /ari/endpoints/PJSIP/201',
    'DELETE /ari/channels/c1',
    'DELETE /ari/channels/c2',
    'DELETE /ari/asterisk/config/dynamic/res_pjsip/endpoint/201',
    'DELETE /ari/asterisk/config/dynamic/res_pjsip/aor/201',
  ]);
});

test('ARI: lista de ramais ignora o tronco; limite vira a variável global MAX_CANAIS', async () => {
  const fetch = fetchFalso({ 'GET /ari/endpoints/PJSIP': { status: 200, json: [{ resource: 'tronco' }, { resource: '201' }, { resource: '202' }] } });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  assert.deepEqual(await c.ramais(), ['201', '202']);
  await c.limite(7);
  const p = fetch.pedidos.at(-1);
  assert.equal(p.chave, 'POST /ari/asterisk/variable');
  assert.equal(p.url.searchParams.get('variable'), 'MAX_CANAIS');
  assert.equal(p.url.searchParams.get('value'), '7');
});

test('ARI: erro do Asterisk vira exceção sem a senha na mensagem', async () => {
  const fetch = fetchFalso({ 'PUT /ari/asterisk/config/dynamic/res_pjsip/auth/201': { status: 500, json: { message: 'boom' } } });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  await assert.rejects(c.criarRamal({ ramal: '201', senha: 'NAOVAZAR', did: null }), (e) => !String(e.message).includes('NAOVAZAR'));
});

test('ARI: canaisVivos falha (não devolve lista parcial) se algum canal não responder', async () => {
  const fetch = fetchFalso({
    'GET /ari/channels': { status: 200, json: [{ id: 'c1' }, { id: 'c2' }] },
    'GET /ari/channels/c1/variable': { status: 200, json: { value: '11111111-2222-3333-4444-555555555555' } },
    'GET /ari/channels/c2/variable': { status: 500, json: {} },
  });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  await assert.rejects(c.canaisVivos());
});

test('ARI: o endpoint guarda TP_DONO e donoDo lê de volta; dono diferente recria o endpoint (I1)', async () => {
  const atual = [{ attribute: 'TP_DID', value: '+551130000001' }, { attribute: 'TP_DONO', value: 'u-ana' }];
  const fetch = fetchFalso({ 'GET /ari/asterisk/config/dynamic/res_pjsip/endpoint/201': { status: 200, json: atual } });
  const c = criarCentral({ url: 'http://127.0.0.1:8088', usuario: 'p', senha: 's', fetch });
  assert.equal(await c.donoDo('201'), 'u-ana');
  await c.criarRamal({ ramal: '201', senha: 'x'.repeat(24), did: '+551130000001', dono: 'u-bia' });
  const chaves = fetch.pedidos.map((p) => p.chave);
  assert.ok(chaves.includes('DELETE /ari/asterisk/config/dynamic/res_pjsip/endpoint/201'));
  const put = fetch.pedidos.filter((p) => p.chave === 'PUT /ari/asterisk/config/dynamic/res_pjsip/endpoint/201').pop();
  assert.ok(put.corpo.fields.some((x) => x.attribute === 'set_var' && x.value === 'TP_DONO=u-bia'));
});
