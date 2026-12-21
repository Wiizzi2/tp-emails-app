'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeBase, fakeCentral } = require('./fakes');
const { subir } = require('./ajuda');
const { criarPonte, foneNormal } = require('../index');

async function montar() {
  const agora = () => new Date('2026-12-21T15:00:00Z');
  const base = fakeBase({ agora }); const central = fakeCentral();
  const p = (id, ramal, did, papel, ativo = true) => base.perfis.set(id, { id, ativo, ramal, did, papel });
  p('u-ana', '201', '+551130000001', 'consultor'); p('u-bia', '202', '+551130000002', 'sdr');
  p('u-cai', '203', null, 'gestor'); p('u-dan', '204', null, 'adm'); p('u-eva', '205', null, 'consultor', false);
  p('u-fe', '206', null, 'consultor');
  for (const r of ['201', '202', '203', '204', '205']) central.ramaisCriados.set(r, { senha: 'x', did: null }); // 206 nunca entrou
  base.novaLigacao({ quem: 'u-bia', numero: '+5511987654321', inicio: '2026-12-19T15:00:00Z' });
  base.novaLigacao({ quem: 'u-dan', numero: '+5511987654321', inicio: '2026-12-20T15:00:00Z' });
  base.novaLigacao({ quem: 'u-cai', numero: '+5511987654321', inicio: '2026-12-01T15:00:00Z' }); // mais de 7 dias
  const pt = criarPonte({ base, central, cfg: { segredo: 'z'.repeat(40) }, agora });
  const s = await subir(pt.interno);
  const rota = async (did, de) => (await fetch(`${s.url}/rota?did=${encodeURIComponent(did)}&de=${encodeURIComponent(de)}`)).text();
  return { s, rota };
}

test('rota de entrada: dono do DID | quem ligou nos últimos 7 dias | Comercial com ramal na central', async () => {
  const { s, rota } = await montar();
  try {
    assert.equal(await rota('1130000001', '11987654321'), 'PJSIP/201|PJSIP/204&PJSIP/202|PJSIP/201&PJSIP/202&PJSIP/203');
    assert.equal(await rota('+551199999999', '0800'), '|' + '|PJSIP/201&PJSIP/202&PJSIP/203');
  } finally { await s.fechar(); }
});

test('foneNormal: mesmos formatos de public.fone_normal', () => {
  assert.equal(foneNormal('(11) 9 8765-4321'), '+5511987654321');
  assert.equal(foneNormal('5511987654321'), '+5511987654321');
  assert.equal(foneNormal('011 3000-0001'), '+551130000001');
  assert.equal(foneNormal('+1 202 555 0100'), null);
  assert.equal(foneNormal('987654321'), null);
});
