'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fakeBase, fakeCentral } = require('./fakes');
const { subir } = require('./ajuda');
const { criarPonte } = require('../index');

async function montar() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'grav-'));
  let t = new Date('2026-12-21T15:00:00Z');
  const agora = () => t;
  const base = fakeBase({ agora }); const central = fakeCentral();
  base.jwts.set('jwt-ana', 'u-ana'); base.perfis.set('u-ana', { id: 'u-ana', ativo: true, ramal: '201', papel: 'consultor' });
  base.jwts.set('jwt-bia', 'u-bia'); base.perfis.set('u-bia', { id: 'u-bia', ativo: true, ramal: '202', papel: 'consultor' });
  const arq = path.join(raiz, '2026', '12');
  fs.mkdirSync(arq, { recursive: true });
  const la = base.novaLigacao({ quem: 'u-ana', gravacao: path.join(raiz, '2026/12/a.ogg'), apagar_em: '2027-12-21' });
  const lb = base.novaLigacao({ quem: 'u-bia', gravacao: path.join(raiz, '2026/12/b.ogg'), apagar_em: '2027-12-21' });
  fs.writeFileSync(la.gravacao, Buffer.from('OggS-audio-da-ana-0123456789'));
  fs.writeFileSync(lb.gravacao, Buffer.from('OggS-audio-da-bia'));
  base.ouvir.add(`u-ana|${la.id}`); base.ouvir.add(`u-bia|${lb.id}`);
  const cfg = { wss: 'wss://x/ws', publico: 'https://central.exemplo.test', segredo: 's'.repeat(40), gravacoes: raiz };
  const p = criarPonte({ base, central, cfg, agora });
  const s = await subir(p.publico);
  const link = (jwt, id) => fetch(`${s.url}/gravacao/${id}/link`, { method: 'POST', headers: { Authorization: 'Bearer ' + jwt } });
  const abrir = (url, h = {}) => fetch(url.replace(cfg.publico, s.url), { headers: h });
  return { base, s, la, lb, link, abrir, avancar: (ms) => { t = new Date(t.getTime() + ms); }, cfg };
}

test('link de gravação: quem pode ouvir recebe o link e o áudio abre dentro de 5 minutos', async () => {
  const m = await montar();
  try {
    const r = await m.link('jwt-ana', m.la.id);
    assert.equal(r.status, 200);
    const { url } = await r.json();
    assert.ok(url.startsWith(`${m.cfg.publico}/gravacao/${m.la.id}?t=`));
    m.avancar(4 * 60 * 1000);
    const a = await m.abrir(url);
    assert.equal(a.status, 200);
    assert.equal(a.headers.get('content-type'), 'audio/ogg');
    assert.equal(a.headers.get('cache-control'), 'no-store');
    assert.equal(Buffer.from(await a.arrayBuffer()).toString(), 'OggS-audio-da-ana-0123456789');
    const parte = await m.abrir(url, { Range: 'bytes=5-8' });
    assert.equal(parte.status, 206);
    assert.equal(await parte.text(), 'audi');
  } finally { await m.s.fechar(); }
});

test('link de gravação: expira em 5 minutos', async () => {
  const m = await montar();
  try {
    const { url } = await (await m.link('jwt-ana', m.la.id)).json();
    m.avancar(5 * 60 * 1000 + 1000);
    const a = await m.abrir(url);
    assert.equal(a.status, 403);
    assert.match((await a.json()).erro, /expirou/i);
  } finally { await m.s.fechar(); }
});

test('link de gravação: quem não pode ouvir não recebe link', async () => {
  const m = await montar();
  try {
    const r = await m.link('jwt-bia', m.la.id);
    assert.equal(r.status, 403);
    assert.equal((await m.link('jwt-falso', m.la.id)).status, 401);
  } finally { await m.s.fechar(); }
});

test('link de gravação: o token de uma ligação não abre outra, e token mexido é recusado', async () => {
  const m = await montar();
  try {
    const { url } = await (await m.link('jwt-ana', m.la.id)).json();
    const t = new URL(url).searchParams.get('t');
    assert.equal((await m.abrir(`${m.cfg.publico}/gravacao/${m.lb.id}?t=${encodeURIComponent(t)}`)).status, 403);
    const partes = t.split('.'); partes[1] = 'u-bia';
    assert.equal((await m.abrir(`${m.cfg.publico}/gravacao/${m.la.id}?t=${encodeURIComponent(partes.join('.'))}`)).status, 403);
    const exp = t.split('.'); exp[0] = String(Number(exp[0]) + 3600);
    assert.equal((await m.abrir(`${m.cfg.publico}/gravacao/${m.la.id}?t=${encodeURIComponent(exp.join('.'))}`)).status, 403);
    assert.equal((await m.abrir(`${m.cfg.publico}/gravacao/${m.la.id}`)).status, 403);
  } finally { await m.s.fechar(); }
});

test('link de gravação: pessoa desligada depois de pedir o link não ouve mais', async () => {
  const m = await montar();
  try {
    const { url } = await (await m.link('jwt-ana', m.la.id)).json();
    m.base.perfis.set('u-ana', { ...m.base.perfis.get('u-ana'), ativo: false });
    assert.equal((await m.abrir(url)).status, 403);
  } finally { await m.s.fechar(); }
});

test('link de gravação: caminho fora da pasta de gravações nunca é servido', async () => {
  const m = await montar();
  try {
    const l = m.base.novaLigacao({ quem: 'u-ana', gravacao: '/etc/passwd', apagar_em: '2027-12-21' });
    m.base.ouvir.add(`u-ana|${l.id}`);
    const { url } = await (await m.link('jwt-ana', l.id)).json();
    assert.equal((await m.abrir(url)).status, 404);
  } finally { await m.s.fechar(); }
});
