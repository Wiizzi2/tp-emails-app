'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeBase, fakeCentral } = require('./fakes');
const { subir } = require('./ajuda');
const { criarPonte } = require('../index');

async function montar() {
  let t = new Date('2026-12-21T15:00:00Z'); const agora = () => t;
  const base = fakeBase({ agora }); const central = fakeCentral();
  base.perfis.set('u-ana', { id: 'u-ana', ativo: true, ramal: '201', did: '+551130000001', papel: 'consultor' });
  base.perfis.set('u-bia', { id: 'u-bia', ativo: true, ramal: '202', did: '+551130000002', papel: 'consultor' });
  const p = criarPonte({ base, central, cfg: { segredo: 'z'.repeat(40) }, agora });
  const s = await subir(p.interno);
  const get = async (q) => (await fetch(s.url + q)).text();
  return { base, s, get, avancar: (ms) => { t = new Date(t.getTime() + ms); }, agora };
}
const aut = (id, ramal, num) => `/autorizar?id=${id}&ramal=${ramal}&numero=${encodeURIComponent(num)}`;

test('autorizar: só a ligação aberta, recente, do dono do ramal e para o número discado; uma vez só', async () => {
  const m = await montar();
  try {
    const l = m.base.novaLigacao({ quem: 'u-ana', numero: '+5511987654321' });
    assert.equal(await m.get(aut(l.id, '202', '+5511987654321')), 'nao', 'id de outra pessoa');
    assert.equal(await m.get(aut('11111111-2222-3333-4444-555555555555', '201', '+5511987654321')), 'nao', 'id inventado');
    assert.equal(await m.get(aut(l.id, '201', '+5511900000000')), 'nao', 'outro número');
    assert.equal(await m.get(aut(l.id, '201', '+5511987654321')), 'sim');
    assert.equal(await m.get(aut(l.id, '201', '+5511987654321')), 'nao', 'mesmo id duas vezes');
    const velha = m.base.novaLigacao({ quem: 'u-ana', numero: '+5511987654321' });
    m.avancar(3 * 60 * 1000);
    assert.equal(await m.get(aut(velha.id, '201', '+5511987654321')), 'nao', 'id velho');
  } finally { await m.s.fechar(); }
});

test('autorizar: falha da base recusa', async () => {
  const m = await montar();
  m.base.autorizar = async () => { throw new Error('rede'); };
  try { assert.equal(await m.get(aut('11111111-2222-3333-4444-555555555555', '201', '+5511987654321')), 'nao'); } finally { await m.s.fechar(); }
});

test('entrada: cria a ligação no dono do DID (id|protocolo) e quem atende vira o dono', async () => {
  const m = await montar();
  try {
    const r = await m.get('/entrada?did=1130000001&de=11987654321&r=PJSIP/201|PJSIP/202|PJSIP/201%26PJSIP/202');
    const [id, protocolo] = r.split('|');
    const l = m.base.ligacoes.get(id);
    assert.ok(protocolo.startsWith('TP'));
    assert.equal(l.direcao, 'entrada'); assert.equal(l.quem, 'u-ana'); assert.equal(l.numero, '+5511987654321');
    assert.equal(await m.get(`/atendeu?id=${id}&ramal=202`), 'ok');
    assert.equal(l.quem, 'u-bia'); assert.ok(l.atendeu_em);
  } finally { await m.s.fechar(); }
});

test('entrada: DID sem dono fica com o primeiro ramal da rota; sem ninguém, resposta vazia', async () => {
  const m = await montar();
  try {
    const [id] = (await m.get('/entrada?did=1199999999&de=11987654321&r=|PJSIP/202|PJSIP/201%26PJSIP/202')).split('|');
    assert.equal(m.base.ligacoes.get(id).quem, 'u-bia');
    assert.equal(await m.get('/entrada?did=1199999999&de=11987654321&r=||'), '');
  } finally { await m.s.fechar(); }
});

test('rota: se a base falha, a ponte responde RESERVA (o plano de discagem toca o grupo de reserva), nunca "||" (I2)', async () => {
  const m = await montar();
  try {
    m.base.perfisComRamal = async () => { throw new Error('rede'); };
    assert.equal(await m.get('/rota?did=%2B551130000001&de=%2B5511987654321'), 'RESERVA');
  } finally { await m.s.fechar(); }
});
