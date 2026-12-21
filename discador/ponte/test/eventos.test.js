'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeBase, fakeCentral } = require('./fakes');
const { criarRastreador } = require('../asterisk');

const canal = (id, lig, state, extra = {}) => ({ id, state, channelvars: { TP_LIGACAO: lig, TP_ARQUIVO: `/gravacoes/2026/12/${lig}.ogg` }, ...extra });

test('ChannelDestroyed sem atendimento: a ligação fecha com duracao_s = 0 e sem gravação', async () => {
  const base = fakeBase(); const l = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:00:00.000Z' });
  const r = criarRastreador({ base, existe: () => true });
  await r.evento({ type: 'ChannelCreated', timestamp: '2026-12-21T15:00:01.000-0300', channel: canal('c1', '', 'Ring', { channelvars: {} }) });
  await r.evento({ type: 'ChannelVarset', variable: 'TP_LIGACAO', value: l.id, timestamp: '2026-12-21T12:00:01.500-0300', channel: canal('c1', l.id, 'Ring') });
  await r.evento({ type: 'ChannelStateChange', timestamp: '2026-12-21T12:00:02.000-0300', channel: canal('c2', l.id, 'Ringing') });
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:00:20.000-0300', channel: canal('c2', l.id, 'Ringing') });
  assert.equal(base.chamadas.length, 0, 'ainda tem canal vivo: não fecha');
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:00:20.100-0300', channel: canal('c1', l.id, 'Ring') });
  assert.equal(base.chamadas.length, 1);
  assert.deepEqual(base.chamadas[0], { id: l.id, atendeu: null, fim: '2026-12-21T15:00:20.100Z', gravacao: null });
  const fim = base.ligacoes.get(l.id);
  assert.equal(fim.duracao_s, 0);
  assert.equal(fim.atendeu_em, null);
});

test('ligação atendida: grava atendeu_em, fim, duração real e o caminho da gravação', async () => {
  const base = fakeBase(); const l = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:00:00.000Z' });
  const r = criarRastreador({ base, existe: (p) => p === `/gravacoes/2026/12/${l.id}.ogg` });
  await r.evento({ type: 'ChannelVarset', timestamp: '2026-12-21T12:00:01.000-0300', channel: canal('c1', l.id, 'Ring') });
  await r.evento({ type: 'ChannelStateChange', timestamp: '2026-12-21T12:00:10.000-0300', channel: canal('c2', l.id, 'Up') });
  await r.evento({ type: 'ChannelStateChange', timestamp: '2026-12-21T12:00:10.050-0300', channel: canal('c1', l.id, 'Up') });
  // a internet do consultor cai: o WebRTC some e o Asterisk destrói os canais
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:01:15.000-0300', channel: canal('c1', l.id, 'Up') });
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:01:15.200-0300', channel: canal('c2', l.id, 'Up') });
  assert.equal(base.chamadas.length, 1);
  const fim = base.ligacoes.get(l.id);
  assert.equal(fim.atendeu_em, '2026-12-21T15:00:10.000Z');
  assert.equal(fim.duracao_s, 65);
  assert.equal(fim.gravacao, `/gravacoes/2026/12/${l.id}.ogg`);
});

test('canal sem TP_LIGACAO (ou com valor que não é uuid) é ignorado', async () => {
  const base = fakeBase();
  const r = criarRastreador({ base, existe: () => true });
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:00:00.000-0300', channel: { id: 'x', state: 'Up', channelvars: {} } });
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:00:00.000-0300', channel: canal('y', "1'; drop", 'Up') });
  assert.equal(base.chamadas.length, 0);
});

test('falha da base ao fechar: tenta de novo', async () => {
  const base = fakeBase(); const l = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:00:00.000Z' });
  let falhas = 1; const original = base.ligacaoCentral;
  base.ligacaoCentral = async (...a) => { if (falhas-- > 0) throw new Error('rede'); return original(...a); };
  const r = criarRastreador({ base, existe: () => false, espera: () => Promise.resolve() });
  await r.evento({ type: 'ChannelDestroyed', timestamp: '2026-12-21T12:00:05.000-0300', channel: canal('c1', l.id, 'Ring') });
  assert.equal(base.ligacoes.get(l.id).duracao_s, 0);
  assert.ok(base.ligacoes.get(l.id).fim);
});

test('varredura: ligação da central sem canal vivo e sem fim há mais de 5 min fecha sozinha (sem fantasma "em andamento")', async () => {
  const agora = () => new Date('2026-12-21T15:30:00Z');
  const base = fakeBase({ agora });
  const velha = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:00:00.000Z' });
  const viva = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:01:00.000Z' });
  const nova = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:28:00.000Z' });
  const central = fakeCentral(); central.canaisVivos = async () => [viva.id];
  const r = criarRastreador({ base, existe: () => false, agora });
  await r.varrer(central);
  assert.deepEqual(base.chamadas.map((c) => c.id), [velha.id]);
  assert.equal(base.ligacoes.get(velha.id).duracao_s, 0);
  assert.equal(base.ligacoes.get(nova.id).fim, null);
});

test('varredura: o WebSocket do ARI caiu e o ChannelDestroyed se perdeu: fecha com o atendimento que a ponte viu', async () => {
  const agora = () => new Date('2026-12-21T15:30:00Z');
  const base = fakeBase({ agora });
  const l = base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:00:00.000Z' });
  const r = criarRastreador({ base, existe: () => true, agora });
  await r.evento({ type: 'ChannelStateChange', timestamp: '2026-12-21T12:00:10.000-0300', channel: canal('c1', l.id, 'Up') });
  const central = fakeCentral(); central.canaisVivos = async () => [];
  await r.varrer(central);
  const f = base.ligacoes.get(l.id);
  assert.equal(f.atendeu_em, '2026-12-21T15:00:10.000Z');
  assert.equal(f.gravacao, `/gravacoes/2026/12/${l.id}.ogg`);
  assert.equal(r.vivas.size, 0);
});

test('varredura: se a central não responde sobre os canais, não fecha nada', async () => {
  const agora = () => new Date('2026-12-21T15:30:00Z');
  const base = fakeBase({ agora }); base.novaLigacao({ quem: 'u', inicio: '2026-12-21T15:00:00.000Z' });
  const central = fakeCentral(); central.canaisVivos = async () => { throw new Error('ARI'); };
  const r = criarRastreador({ base, existe: () => false, agora });
  await assert.rejects(r.varrer(central));
  assert.equal(base.chamadas.length, 0);
});
