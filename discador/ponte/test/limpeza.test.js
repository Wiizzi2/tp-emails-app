'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fakeBase } = require('./fakes');
const { limpar, copiarDoDia, hojeSP, deveRodar } = require('../gravacoes');

function pasta() { return fs.mkdtempSync(path.join(os.tmpdir(), 'limpa-')); }
function arquivo(raiz, rel, dataMod) {
  const p = path.join(raiz, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'OggS');
  if (dataMod) fs.utimesSync(p, dataMod, dataMod);
  return p;
}

test('limpeza: apaga só as gravações vencidas e tira o caminho da base', async () => {
  const raiz = pasta(); const base = fakeBase();
  const v1 = base.novaLigacao({ quem: 'u', gravacao: arquivo(raiz, '2025/12/v1.ogg'), apagar_em: '2026-12-20' });
  const v2 = base.novaLigacao({ quem: 'u', gravacao: arquivo(raiz, '2025/12/v2.ogg'), apagar_em: '2026-12-21' });
  const ok = base.novaLigacao({ quem: 'u', gravacao: arquivo(raiz, '2025/12/ok.ogg'), apagar_em: '2026-12-22' });
  const r = await limpar({ base, raiz, hoje: '2026-12-21', agora: new Date('2026-12-21T06:00:00Z') });
  assert.equal(r.apagadas, 2);
  assert.equal(fs.existsSync(v1.gravacao), false);
  assert.equal(fs.existsSync(ok.gravacao), true);
  assert.equal(base.ligacoes.get(v1.id).gravacao, null);
  assert.equal(base.ligacoes.get(v2.id).gravacao, null);
  assert.ok(base.ligacoes.get(ok.id).gravacao);
});

test('limpeza: nunca apaga fora da pasta de gravações, mesmo que a base peça', async () => {
  const raiz = pasta(); const fora = arquivo(pasta(), 'segredo.ogg'); const base = fakeBase();
  base.novaLigacao({ quem: 'u', gravacao: fora, apagar_em: '2026-01-01' });
  await limpar({ base, raiz, hoje: '2026-12-21', agora: new Date('2026-12-21T06:00:00Z') });
  assert.equal(fs.existsSync(fora), true);
});

test('limpeza: arquivo sem registro (entrada, ou ligação que a base não fechou) sai depois de 1 ano pela data do arquivo', async () => {
  const raiz = pasta(); const base = fakeBase();
  const velho = arquivo(raiz, '2025/11/entrada-1.ogg', new Date('2025-11-01T12:00:00Z'));
  const recente = arquivo(raiz, '2026/06/entrada-2.ogg', new Date('2026-06-01T12:00:00Z'));
  await limpar({ base, raiz, hoje: '2026-12-21', agora: new Date('2026-12-21T06:00:00Z') });
  assert.equal(fs.existsSync(velho), false);
  assert.equal(fs.existsSync(recente), true);
});

test('cópia diária: copia só as gravações até o dia anterior (não as mais velhas que 7 dias nem as de hoje) para o destino (file://)', async () => {
  const raiz = pasta(); const destino = pasta();
  const ontem = arquivo(raiz, '2026/12/a.ogg', new Date('2026-12-20T18:00:00Z'));
  arquivo(raiz, '2026/12/b.ogg', new Date('2026-12-21T12:00:00Z'));
  arquivo(raiz, '2026/11/c.ogg', new Date('2026-11-01T18:00:00Z'));
  const r = await copiarDoDia({ raiz, dia: '2026-12-20', destino: 'file://' + destino });
  assert.equal(r.copiados, 1);
  assert.equal(fs.readFileSync(path.join(destino, '2026/12/a.ogg'), 'utf8'), 'OggS');
  assert.equal(fs.existsSync(path.join(destino, '2026/12/b.ogg')), false);
  assert.ok(ontem);
});

test('horário: a tarefa roda às 03:00 de São Paulo, uma vez por dia', () => {
  assert.equal(hojeSP(new Date('2026-12-21T02:30:00Z')), '2026-12-20');
  assert.equal(deveRodar(new Date('2026-12-21T06:00:30Z'), null), true);           // 03:00 em SP
  assert.equal(deveRodar(new Date('2026-12-21T06:00:30Z'), '2026-12-21'), false);  // já rodou hoje
  assert.equal(deveRodar(new Date('2026-12-21T05:59:00Z'), null), false);          // 02:59
});

test('cópia: um PUT que falha não para o resto e é tentado de novo na próxima vez (até 7 dias)', async () => {
  const raiz = pasta();
  arquivo(raiz, '2026/12/a.ogg', new Date('2026-12-20T18:00:00Z'));
  arquivo(raiz, '2026/12/b.ogg', new Date('2026-12-20T18:00:00Z'));
  const enviados = []; let falharB = true;
  const fetch = async (url) => { const n = String(url).split('/').pop(); if (n === 'b.ogg' && falharB) return { ok: false, status: 500 }; enviados.push(n); return { ok: true, status: 201 }; };
  const r1 = await copiarDoDia({ raiz, dia: '2026-12-20', destino: 'https://u:s@webdav.exemplo.test/tp', fetch });
  assert.deepEqual(enviados, ['a.ogg']); assert.equal(r1.falhas.length, 1);
  falharB = false;
  const r2 = await copiarDoDia({ raiz, dia: '2026-12-21', destino: 'https://u:s@webdav.exemplo.test/tp', fetch });
  assert.deepEqual(enviados, ['a.ogg', 'b.ogg']); assert.equal(r2.copiados, 1); assert.equal(r2.falhas.length, 0);
});
