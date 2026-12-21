'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeBase, fakeCentral } = require('./fakes');
const { subir } = require('./ajuda');
const { criarPonte } = require('../index');

const cfg = { wss: 'wss://central.exemplo.test:8089/ws', publico: 'https://central.exemplo.test', segredo: 'x'.repeat(40), gravacoes: '/tmp/nao-usado' };

async function montar() {
  const base = fakeBase(); const central = fakeCentral();
  base.jwts.set('jwt-ana', 'u-ana'); base.perfis.set('u-ana', { id: 'u-ana', ativo: true, ramal: '201', did: '+551130000001', papel: 'consultor' });
  base.jwts.set('jwt-bia', 'u-bia'); base.perfis.set('u-bia', { id: 'u-bia', ativo: false, ramal: '202', did: '+551130000002', papel: 'consultor' });
  base.jwts.set('jwt-cris', 'u-cris'); base.perfis.set('u-cris', { id: 'u-cris', ativo: true, ramal: null, did: null, papel: 'adm' });
  const p = criarPonte({ base, central, cfg });
  const s = await subir(p.publico);
  const pedir = (jwt) => fetch(s.url + '/credencial', { method: 'POST', headers: jwt ? { Authorization: 'Bearer ' + jwt } : {} });
  return { base, central, s, pedir };
}

test('credencial: sem JWT ou JWT inválido é recusado e nada é criado na central', async () => {
  const { central, s, pedir } = await montar();
  try {
    assert.equal((await pedir(null)).status, 401);
    const r = await pedir('jwt-falso');
    assert.equal(r.status, 401);
    assert.match((await r.json()).erro, /entre de novo/i);
    assert.equal(central.ramaisCriados.size, 0);
  } finally { await s.fechar(); }
});

test('credencial: perfil inativo ou sem ramal é recusado', async () => {
  const { central, s, pedir } = await montar();
  try {
    const r1 = await pedir('jwt-bia');
    assert.equal(r1.status, 403);
    assert.match((await r1.json()).erro, /desligado|sem acesso/i);
    const r2 = await pedir('jwt-cris');
    assert.equal(r2.status, 403);
    assert.match((await r2.json()).erro, /ramal/i);
    assert.equal(central.ramaisCriados.size, 0);
  } finally { await s.fechar(); }
});

test('credencial: perfil ativo recebe ramal, senha de 24 caracteres e wss; a senha só fica na central e muda a cada login', async () => {
  const { central, s, pedir } = await montar();
  try {
    const r = await pedir('jwt-ana');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const c = await r.json();
    assert.equal(c.ramal, '201');
    assert.equal(c.wss, cfg.wss);
    assert.match(c.senha, /^[A-Za-z0-9]{24}$/);
    assert.deepEqual(central.ramaisCriados.get('201'), { senha: c.senha, did: '+551130000001', dono: 'u-ana' });
    const c2 = await (await pedir('jwt-ana')).json();
    assert.notEqual(c2.senha, c.senha);
    assert.equal(central.ramaisCriados.get('201').senha, c2.senha);
    assert.ok(central.limites.length >= 1, 'limite de ligações atualizado');
  } finally { await s.fechar(); }
});

test('credencial: ramal com formato estranho é recusado (não vira objeto no Asterisk)', async () => {
  const { base, central, s, pedir } = await montar();
  base.perfis.set('u-ana', { ...base.perfis.get('u-ana'), ramal: '201/../x' });
  try {
    assert.equal((await pedir('jwt-ana')).status, 403);
    assert.equal(central.ramaisCriados.size, 0);
  } finally { await s.fechar(); }
});

test('credencial: OPTIONS responde CORS sem pedir login', async () => {
  const { s } = await montar();
  try {
    const r = await fetch(s.url + '/credencial', { method: 'OPTIONS' });
    assert.equal(r.status, 204);
    assert.match(r.headers.get('access-control-allow-headers'), /authorization/i);
  } finally { await s.fechar(); }
});

test('credencial: pessoa nova no mesmo ramal recebe senha nova e a senha da anterior deixa de existir (I1)', async () => {
  const { base, central, s, pedir } = await montar();
  try {
    const a = await (await pedir('jwt-ana')).json();
    assert.equal(central.ramaisCriados.get('201').dono, 'u-ana');
    // Master passa o 201 para Cris
    base.perfis.set('u-ana', { ...base.perfis.get('u-ana'), ramal: null });
    base.perfis.set('u-cris', { ...base.perfis.get('u-cris'), ramal: '201', did: '+551130000001', papel: 'consultor' });
    const c = await (await pedir('jwt-cris')).json();
    assert.notEqual(c.senha, a.senha);
    const r = central.ramaisCriados.get('201');
    assert.equal(r.senha, c.senha);
    assert.equal(r.dono, 'u-cris');
    assert.ok(central.removidos.includes('201'), 'o ramal da anterior foi removido antes de criar');
  } finally { await s.fechar(); }
});
