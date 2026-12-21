'use strict';
// Supabase e Asterisk falsos, em memória, com a mesma interface que a ponte usa.
const { randomUUID } = require('node:crypto');

function fakeBase({ agora = () => new Date() } = {}) {
  const b = {
    jwts: new Map(),          // jwt -> id do usuário
    perfis: new Map(),        // id -> { id, ativo, ramal, did, papel }
    ligacoes: new Map(),      // id -> { id, quem, numero, canal, direcao, inicio, atendeu_em, fim, duracao_s, gravacao, apagar_em }
    ouvir: new Set(),         // `${usuario}|${ligacao}` que posso_ouvir devolve true
    chamadas: [],             // ligacao_central recebidas
    ouvintes: [],
    async usuario(jwt) { const id = b.jwts.get(jwt); return id ? { id } : null; },
    async perfil(id) { return b.perfis.get(id) || null; },
    async perfisComRamal() { return [...b.perfis.values()].filter((p) => p.ramal); },
    async possoOuvir(jwt, id) { const u = b.jwts.get(jwt); return !!u && b.ouvir.has(`${u}|${id}`); },
    // mesma regra de public.ligacao_central (supabase/20_discador.sql)
    async ligacaoCentral(id, atendeu, fim, gravacao) {
      b.chamadas.push({ id, atendeu, fim, gravacao });
      const l = b.ligacoes.get(id);
      if (!l) throw new Error('Ligação não encontrada.');
      if (l.canal !== 'central') throw new Error('Só ligações da central têm atendimento e gravação.');
      const ini = new Date(l.inicio).getTime();
      let a = atendeu ? new Date(atendeu).getTime() : (l.atendeu_em ? new Date(l.atendeu_em).getTime() : null);
      if (a !== null) a = Math.max(a, ini);
      const f = Math.max(fim ? new Date(fim).getTime() : (l.fim ? new Date(l.fim).getTime() : agora().getTime()), ini, a ?? ini);
      l.atendeu_em = a === null ? null : new Date(a).toISOString();
      l.fim = new Date(f).toISOString();
      l.duracao_s = a === null ? 0 : Math.max(0, Math.round((f - a) / 1000));
      l.gravacao = gravacao || l.gravacao || null;
    },
    async gravacaoDe(id) { const l = b.ligacoes.get(id); return l ? { gravacao: l.gravacao, apagar_em: l.apagar_em } : null; },
    async vencidas(hoje) {
      return [...b.ligacoes.values()].filter((l) => l.gravacao && l.apagar_em && l.apagar_em <= hoje).map((l) => ({ id: l.id, gravacao: l.gravacao }));
    },
    async esquecerGravacoes(ids) { for (const id of ids) { const l = b.ligacoes.get(id); if (l) l.gravacao = null; } },
    async quemLigou(numero, desde) {
      return [...b.ligacoes.values()].filter((l) => l.numero === numero && new Date(l.inicio) >= desde)
        .sort((x, y) => new Date(y.inicio) - new Date(x.inicio)).map((l) => l.quem);
    },
    // mesmas regras de ligacao_autorizar / ligacao_entrada / ligacao_entrada_atendeu (supabase/21)
    async autorizar(id, ramal, numero) {
      const l = b.ligacoes.get(id); if (!l) return false;
      const p = b.perfis.get(l.quem);
      return l.canal === 'central' && l.direcao === 'saida' && !l.fim && (agora() - new Date(l.inicio)) < 120000
        && l.numero === numero && !!p && p.ativo && p.ramal === ramal;
    },
    async entrada(numero, did, ramalPadrao) {
      const ps = [...b.perfis.values()].filter((p) => p.ativo);
      const dono = ps.find((p) => did && p.did === did) || ps.find((p) => ramalPadrao && p.ramal === ramalPadrao);
      if (!dono) return null;
      const l = b.novaLigacao({ quem: dono.id, numero, direcao: 'entrada', protocolo: 'TP261221-' + String(b.ligacoes.size + 1).padStart(4, '0') });
      return { id: l.id, protocolo: l.protocolo };
    },
    async entradaAtendeu(id, ramal, atendeu) {
      const l = b.ligacoes.get(id); const p = [...b.perfis.values()].find((x) => x.ativo && x.ramal === ramal);
      if (!l || l.direcao !== 'entrada' || l.fim || !p) return false;
      l.quem = p.id; l.atendeu_em = l.atendeu_em || atendeu; return true;
    },
    async abertas(antesDe) {
      return [...b.ligacoes.values()].filter((l) => l.canal === 'central' && !l.fim && new Date(l.inicio) < antesDe)
        .map((l) => ({ id: l.id, inicio: l.inicio }));
    },
    assinarPerfis(cb) { b.ouvintes.push(cb); return () => { b.ouvintes = b.ouvintes.filter((x) => x !== cb); }; },
    // ajuda dos testes
    mudarPerfil(id, mudanca) { const p = { ...b.perfis.get(id), ...mudanca }; b.perfis.set(id, p); for (const cb of b.ouvintes) cb({ eventType: 'UPDATE', new: p }); },
    novaLigacao(c = {}) { const l = { id: randomUUID(), canal: 'central', direcao: 'saida', inicio: agora().toISOString(), atendeu_em: null, fim: null, duracao_s: null, gravacao: null, apagar_em: null, ...c }; b.ligacoes.set(l.id, l); return l; },
  };
  return b;
}

function fakeCentral() {
  const c = {
    ramaisCriados: new Map(),   // ramal -> { senha, did }
    canais: new Map(),          // id do canal -> ramal
    desligados: [], removidos: [], limites: [],
    async criarRamal({ ramal, senha, did, dono }) { c.ramaisCriados.set(ramal, { senha, did, dono: dono ?? null }); },
    async removerRamal(ramal) {
      for (const [id, r] of c.canais) if (r === ramal) { c.canais.delete(id); c.desligados.push(id); }
      c.ramaisCriados.delete(ramal); c.removidos.push(ramal);
    },
    async ramais() { return [...c.ramaisCriados.keys()]; },
    async didDo(ramal) { return c.ramaisCriados.get(ramal)?.did ?? null; },
    async donoDo(ramal) { return c.ramaisCriados.get(ramal)?.dono ?? null; },
    async trocarDid(ramal, did, dono) { const r = c.ramaisCriados.get(ramal); r.did = did; if (dono !== undefined) r.dono = dono; },
    async limite(n) { c.limites.push(n); },
    async canaisVivos() { return []; },
  };
  return c;
}

module.exports = { fakeBase, fakeCentral };
