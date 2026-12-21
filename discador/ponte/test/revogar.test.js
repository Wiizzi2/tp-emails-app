'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeBase, fakeCentral } = require('./fakes');
const { criarPonte } = require('../index');

const cfg = { wss: 'wss://x/ws', publico: 'https://x', segredo: 'y'.repeat(40), gravacoes: '/tmp' };
const espere = (ms) => new Promise((r) => setTimeout(r, ms));

function montar() {
  const base = fakeBase(); const central = fakeCentral();
  base.perfis.set('u-ana', { id: 'u-ana', ativo: true, ramal: '201', did: '+551130000001', papel: 'consultor' });
  base.perfis.set('u-bia', { id: 'u-bia', ativo: true, ramal: '202', did: '+551130000002', papel: 'sdr' });
  central.ramaisCriados.set('201', { senha: 'a', did: '+551130000001', dono: 'u-ana' });
  central.ramaisCriados.set('202', { senha: 'b', did: '+551130000002', dono: 'u-bia' });
  central.canais.set('canal-ana', '201');
  const p = criarPonte({ base, central, cfg });
  return { base, central, p };
}

test('pessoa desligada em Acessos: a ponte apaga o ramal e derruba a ligação em segundos (Review Focus 4)', async () => {
  const { base, central, p } = montar();
  const parar = p.vigiarPerfis();
  try {
    base.mudarPerfil('u-ana', { ativo: false });
    await espere(50);
    assert.deepEqual(central.desligados, ['canal-ana']);
    assert.equal(central.ramaisCriados.has('201'), false);
    assert.equal(central.ramaisCriados.has('202'), true);
    assert.equal(central.limites.at(-1), 1);
  } finally { parar(); }
});

test('pessoa perde o ramal (ou troca de ramal): o ramal antigo deixa de existir', async () => {
  const { base, central, p } = montar();
  const parar = p.vigiarPerfis();
  try {
    base.mudarPerfil('u-bia', { ramal: '209' });
    await espere(50);
    assert.equal(central.ramaisCriados.has('202'), false);
    assert.equal(central.ramaisCriados.has('201'), true);
  } finally { parar(); }
});

test('sincronizar: ramal que sobrou na central sem dono ativo sai; DID trocado é atualizado', async () => {
  const { base, central, p } = montar();
  central.ramaisCriados.set('299', { senha: 'z', did: null });
  base.perfis.set('u-bia', { ...base.perfis.get('u-bia'), did: '+551130000099' });
  await p.sincronizar();
  assert.deepEqual([...central.ramaisCriados.keys()].sort(), ['201', '202']);
  assert.equal(central.ramaisCriados.get('202').did, '+551130000099');
  assert.equal(central.limites.at(-1), 2);
});

test('sincronizar: se a base falhar, não apaga ninguém por engano', async () => {
  const { base, central, p } = montar();
  base.perfisComRamal = async () => { throw new Error('rede'); };
  await assert.rejects(p.sincronizar());
  assert.equal(central.ramaisCriados.size, 2);
});

test('sincronizar: ramal passado para outra pessoa derruba a senha da anterior (I1)', async () => {
  const { base, central, p } = montar();
  // o Master troca o 201 de Ana para Caio; Ana ainda tem a senha 'a' registrada
  base.perfis.set('u-ana', { ...base.perfis.get('u-ana'), ramal: null });
  base.perfis.set('u-caio', { id: 'u-caio', ativo: true, ramal: '201', did: '+551130000001', papel: 'consultor' });
  await p.sincronizar();
  assert.equal(central.ramaisCriados.has('201'), false, 'endpoint e senha da Ana saíram');
  assert.deepEqual(central.desligados, ['canal-ana'], 'ligação da Ana caiu');
  assert.ok(central.removidos.includes('201'));
});

test('sincronizar: mesmo dono não é recriado; endpoint sem dono registrado é tratado como dono diferente', async () => {
  const { central, p } = montar();
  await p.sincronizar();
  assert.equal(central.removidos.length, 0);
  central.ramaisCriados.set('202', { senha: 'b', did: '+551130000002' });
  await p.sincronizar();
  assert.deepEqual(central.removidos, ['202']);
});
