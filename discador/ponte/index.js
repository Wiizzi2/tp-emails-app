'use strict';
// =====================================================================
// Ecossistema TP · ponte da central
// HTTPS (atrás do Caddy): POST /credencial, POST /gravacao/:id/link, GET /gravacao/:id?t=
// Interno (só 127.0.0.1): GET /rota?did=&de=  (o plano de discagem pergunta para quem tocar)
// ARI: acompanha as ligações e fecha cada uma na base (ligacao_central).
// Realtime: pessoa desligada em Acessos perde o ramal e a ligação cai na hora.
// Tarefa diária 03:00 (São Paulo): apaga gravações vencidas e copia as do dia.
// =====================================================================
const http = require('node:http');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { criarCentral, criarRastreador, RAMAL_OK, UUID } = require('./asterisk');
const grav = require('./gravacoes');

const RESERVA = 'RESERVA'; // marcador: a ponte não conseguiu montar a rota; o plano de discagem disca COMERCIAL_RESERVA
const COMERCIAL = ['consultor', 'gestor', 'sdr'];
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const senha24 = () => Array.from({ length: 24 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');

// mesma regra de public.fone_normal (supabase/20_discador.sql)
function foneNormal(t) {
  const s = String(t ?? '');
  let d = s.replace(/\D/g, '');
  if (s.trimStart().startsWith('+')) {
    if (!d.startsWith('55')) return null;
    d = d.slice(2);
  } else {
    d = d.replace(/^0+/, '');
    if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  }
  if (/^[1-9][1-9]9\d{8}$/.test(d) || /^[1-9][1-9][2-5]\d{7}$/.test(d)) return '+55' + d;
  return null;
}

function criarPonte({ base, central, cfg, agora = () => new Date(), log = () => {}, existe = (p) => fs.existsSync(p), gerarSenha = senha24 }) {
  const rastreador = criarRastreador({ base, existe, agora, log, raiz: cfg.gravacoes || '/gravacoes' });

  // ---------- respostas ----------
  const cabecalhos = {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
  const json = (res, status, obj) => { res.writeHead(status, { ...cabecalhos, 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
  const jwtDe = (req) => { const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || ''); return m ? m[1] : null; };
  const ipDe = (req) => {
    const r = req.socket.remoteAddress || '';
    const xff = req.headers['x-forwarded-for'];
    return (/^(::ffff:)?127\.|^::1$/.test(r) && xff) ? String(xff).split(',').pop().trim() : r;
  };

  // limite simples por IP: 30 pedidos por minuto nas rotas com login
  const contas = new Map();
  function demais(req) {
    const ip = ipDe(req); const t = agora().getTime();
    const c = contas.get(ip);
    if (!c || t - c.desde > 60000) { contas.set(ip, { desde: t, n: 1 }); if (contas.size > 5000) contas.clear(); return false; }
    return ++c.n > 30;
  }

  async function quemPede(req, res) {
    let u = null;
    try { u = await base.usuario(jwtDe(req)); } catch (e) { log('usuario: ' + e.message); }
    if (!u) { json(res, 401, { erro: 'Sessão expirada. Saia e entre de novo no programa.' }); return null; }
    return u;
  }

  // ---------- ramais na central ----------
  let fila = Promise.resolve();
  const emFila = (fn) => { const p = fila.then(fn, fn); fila = p.catch(() => {}); return p; };

  const ativosComRamal = (perfis) => perfis.filter((p) => p.ativo && p.ramal && RAMAL_OK.test(p.ramal));

  // a central fica igual à base: ramal sem dono ativo sai (com as ligações), DID trocado é atualizado, limite = ramais ativos
  const sincronizar = () => emFila(async () => {
    const validos = new Map(ativosComRamal(await base.perfisComRamal()).map((p) => [p.ramal, p]));
    for (const r of await central.ramais()) {
      const p = validos.get(r);
      if (!p) { log(`ramal ${r} sem dono ativo: removido`); await central.removerRamal(r); continue; }
      // outro dono (ou endpoint sem dono registrado): cai o ramal; a pessoa nova pede /credencial e recebe senha nova
      if ((await central.donoDo(r)) !== p.id) { log(`ramal ${r} mudou de dono: removido`); await central.removerRamal(r); continue; }
      const did = await central.didDo(r);
      if ((did || null) !== (p.did || null)) await central.trocarDid(r, p.did || null, p.id);
    }
    await central.limite(validos.size);
  });

  function vigiarPerfis() {
    return base.assinarPerfis(() => { sincronizar().catch((e) => log('sincronizar: ' + e.message)); });
  }

  // ---------- rotas públicas ----------
  async function credencial(req, res) {
    const u = await quemPede(req, res); if (!u) return;
    const p = await base.perfil(u.id);
    if (!p || !p.ativo) return json(res, 403, { erro: 'Sem acesso: o seu usuário está desligado.' });
    if (!p.ramal || !RAMAL_OK.test(p.ramal)) return json(res, 403, { erro: 'Você ainda não tem ramal. Peça ao Master em Acessos.' });
    const senha = gerarSenha();
    await emFila(async () => {
      const antes = await central.donoDo(p.ramal);
      if (antes && antes !== p.id) await central.removerRamal(p.ramal); // ramal que era de outra pessoa: derruba tudo dela
      await central.criarRamal({ ramal: p.ramal, senha, did: p.did || null, dono: p.id });
      const n = ativosComRamal(await base.perfisComRamal()).length;
      await central.limite(n);
    });
    json(res, 200, { ramal: p.ramal, senha, wss: cfg.wss });
  }

  async function pedirLink(req, res, id) {
    const u = await quemPede(req, res); if (!u) return;
    if (!(await base.possoOuvir(jwtDe(req), id))) return json(res, 403, { erro: 'Você não pode ouvir esta gravação.' });
    const t = grav.assinar({ id, usuario: u.id, agora: agora(), segredo: cfg.segredo });
    json(res, 200, { url: `${cfg.publico}/gravacao/${id}?t=${encodeURIComponent(t)}` });
  }

  async function ouvir(req, res, id, token) {
    const c = grav.conferir(token, id, cfg.segredo, agora());
    if (c.erro) return json(res, 403, { erro: c.erro });
    const p = await base.perfil(c.usuario);
    if (!p || !p.ativo) return json(res, 403, { erro: 'Sem acesso.' });
    const g = await base.gravacaoDe(id);
    if (!g || !g.gravacao || (g.apagar_em && g.apagar_em <= grav.hojeSP(agora()))) return json(res, 404, { erro: 'Gravação não encontrada.' });
    const caminho = grav.caminhoSeguro(cfg.gravacoes, g.gravacao);
    if (!caminho) return json(res, 404, { erro: 'Gravação não encontrada.' });
    let st; try { st = fs.statSync(caminho); } catch { return json(res, 404, { erro: 'Gravação não encontrada.' }); }
    const h = { ...cabecalhos, 'Content-Type': 'audio/ogg', 'Accept-Ranges': 'bytes', 'Content-Disposition': 'inline' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let ini = m[1] ? Number(m[1]) : st.size - Number(m[2]);
      let fim = m[1] && m[2] ? Number(m[2]) : st.size - 1;
      ini = Math.max(0, ini); fim = Math.min(fim, st.size - 1);
      if (ini > fim) { res.writeHead(416, { ...h, 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...h, 'Content-Range': `bytes ${ini}-${fim}/${st.size}`, 'Content-Length': fim - ini + 1 });
      return fs.createReadStream(caminho, { start: ini, end: fim }).pipe(res);
    }
    res.writeHead(200, { ...h, 'Content-Length': st.size });
    fs.createReadStream(caminho).pipe(res);
  }

  async function publico(req, res) {
    try {
      const u = new URL(req.url, 'http://ponte');
      if (req.method === 'OPTIONS') { res.writeHead(204, cabecalhos); return res.end(); }
      if (req.method === 'GET' && u.pathname === '/saude') return json(res, 200, { ok: true });
      let m;
      if (req.method === 'POST' && u.pathname === '/credencial') {
        if (demais(req)) return json(res, 429, { erro: 'Muitas tentativas. Espere um minuto.' });
        return await credencial(req, res);
      }
      if (req.method === 'POST' && (m = /^\/gravacao\/([^/]+)\/link$/.exec(u.pathname))) {
        if (demais(req)) return json(res, 429, { erro: 'Muitas tentativas. Espere um minuto.' });
        if (!UUID.test(m[1])) return json(res, 404, { erro: 'Gravação não encontrada.' });
        return await pedirLink(req, res, m[1]);
      }
      if (req.method === 'GET' && (m = /^\/gravacao\/([^/]+)$/.exec(u.pathname))) {
        if (!UUID.test(m[1])) return json(res, 404, { erro: 'Gravação não encontrada.' });
        return await ouvir(req, res, m[1], u.searchParams.get('t'));
      }
      json(res, 404, { erro: 'Não encontrado.' });
    } catch (e) {
      log('erro: ' + e.message);
      if (!res.headersSent) json(res, 503, { erro: 'A central não respondeu. Tente de novo em instantes.' });
      else res.destroy();
    }
  }

  // ---------- rota de entrada (interna) ----------
  // "dono | quem ligou nos últimos 7 dias | Comercial", cada parte no formato do Dial (PJSIP/201&PJSIP/202)
  async function rota(did, de) {
    const naCentral = new Set(await central.ramais());
    const perfis = ativosComRamal(await base.perfisComRamal()).filter((p) => naCentral.has(p.ramal));
    const porId = new Map(perfis.map((p) => [p.id, p]));
    const dial = (rs) => [...new Set(rs)].map((r) => `PJSIP/${r}`).join('&');
    const nDid = foneNormal(did);
    const dono = nDid ? perfis.find((p) => foneNormal(p.did) === nDid) : null;
    const nDe = foneNormal(de);
    const recentes = nDe ? (await base.quemLigou(nDe, new Date(agora().getTime() - 7 * 864e5))).map((q) => porId.get(q)?.ramal).filter(Boolean) : [];
    const comercial = perfis.filter((p) => COMERCIAL.includes(p.papel)).map((p) => p.ramal).sort();
    return [dono ? dial([dono.ramal]) : '', dial(recentes), dial(comercial)].join('|');
  }

  // saída: o Asterisk só completa a ligação se o X-Ligacao for uma ligação aberta, recente (2 min), do dono do ramal
  // e para o número discado; cada id vale uma vez
  const usados = new Map();
  async function autorizar(id, ramal, numero) {
    const t = agora().getTime();
    for (const [k, v] of usados) if (t - v > 10 * 60 * 1000) usados.delete(k);
    if (!UUID.test(id) || !RAMAL_OK.test(ramal) || usados.has(id)) return false;
    const n = foneNormal(numero);
    if (!n) return false;
    let ok = false;
    try { ok = await base.autorizar(id, ramal, n); } catch (e) { log('autorizar: ' + e.message); return false; }
    if (ok) usados.set(id, t);
    return ok;
  }
  // entrada: a ligação nasce quando chega (dono do DID; sem dono, o primeiro ramal da rota) e passa para quem atender
  async function entrada(did, de, r) {
    const primeiro = /PJSIP\/([0-9]{2,6})/.exec(String(r).split('|').find((x) => x) || '');
    const x = await base.entrada(foneNormal(de), foneNormal(did), primeiro ? primeiro[1] : null);
    return x ? `${x.id}|${x.protocolo}` : '';
  }

  async function interno(req, res) {
    try {
      const u = new URL(req.url, 'http://ponte');
      const q = (k) => u.searchParams.get(k) || '';
      const texto = (t) => { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(t); };
      if (req.method === 'GET' && u.pathname === '/autorizar') return texto((await autorizar(q('id').toLowerCase(), q('ramal'), q('numero'))) ? 'sim' : 'nao');
      if (req.method === 'GET' && u.pathname === '/entrada') return texto(await entrada(q('did'), q('de'), q('r')).catch((e) => { log('entrada: ' + e.message); return ''; }));
      if (req.method === 'GET' && u.pathname === '/atendeu') {
        const id = q('id').toLowerCase();
        const ok = UUID.test(id) && RAMAL_OK.test(q('ramal')) && await base.entradaAtendeu(id, q('ramal'), agora().toISOString()).catch((e) => { log('atendeu: ' + e.message); return false; });
        return texto(ok ? 'ok' : 'nao');
      }
      if (req.method === 'GET' && u.pathname === '/rota') {
        const r = await rota(u.searchParams.get('did') || '', u.searchParams.get('de') || '');
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(r);
      }
      res.writeHead(404); res.end();
    } catch (e) {
      log('rota: ' + e.message);
      res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end(RESERVA); // sem rota: o dialplan disca o grupo de reserva
    }
  }

  // ---------- tarefa diária ----------
  let ultimoDia = null;
  async function tarefaDiaria() {
    const t = agora();
    if (!grav.deveRodar(t, ultimoDia)) return;
    ultimoDia = grav.hojeSP(t);
    const r = await grav.limpar({ base, raiz: cfg.gravacoes, hoje: ultimoDia, agora: t, log });
    log(`limpeza: ${r.apagadas} gravações apagadas`);
    if (cfg.copia) {
      const ontem = grav.hojeSP(new Date(t.getTime() - 864e5));
      const c = await grav.copiarDoDia({ raiz: cfg.gravacoes, dia: ontem, destino: cfg.copia, log });
      log(`cópia: ${c.copiados} gravações copiadas, ${c.falhas.length} para tentar de novo`);
    }
  }

  return { publico, interno, rastreador, sincronizar, vigiarPerfis, tarefaDiaria, rota };
}

// ---------- servidor ----------
function main() {
  const env = process.env;
  const falta = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'SUPABASE_ANON_KEY', 'ARI_USER', 'ARI_SENHA', 'HMAC_SEGREDO', 'PUBLICO_URL', 'WSS_URL'].filter((k) => !env[k]);
  if (falta.length) { console.error('Faltam no .env: ' + falta.join(', ')); process.exit(1); }
  if (env.HMAC_SEGREDO.length < 32) { console.error('HMAC_SEGREDO precisa de pelo menos 32 caracteres.'); process.exit(1); }
  const log = (m) => console.log(new Date().toISOString(), m);
  const { criarBase } = require('./supabase');
  const base = criarBase({ url: env.SUPABASE_URL, chaveSecreta: env.SUPABASE_SERVICE_KEY, chavePublica: env.SUPABASE_ANON_KEY, log });
  const central = criarCentral({ url: env.ARI_URL || 'http://127.0.0.1:8088', usuario: env.ARI_USER, senha: env.ARI_SENHA, permitir: env.RAMAL_PERMITIR || '127.0.0.1/32', webrtc: env.RAMAL_WEBRTC !== 'nao', log });
  const cfg = { wss: env.WSS_URL, publico: env.PUBLICO_URL.replace(/\/$/, ''), segredo: env.HMAC_SEGREDO, gravacoes: env.GRAVACOES || '/gravacoes', copia: env.COPIA_URL || '' };
  const p = criarPonte({ base, central, cfg, log });

  http.createServer(p.publico).listen(Number(env.PORTA || 3000), env.HOST || '127.0.0.1', () => log('ponte: pública ok'));
  http.createServer(p.interno).listen(Number(env.PORTA_INTERNA || 3001), env.HOST_INTERNO || '127.0.0.1', () => log('ponte: interna ok'));
  const sinc = () => p.sincronizar().catch((e) => log('sincronizar: ' + e.message));
  central.eventos({ aoEvento: (e) => p.rastreador.evento(e), aoAbrir: sinc });
  p.vigiarPerfis();
  setInterval(sinc, Number(env.SINCRONIZAR_S || 60) * 1000);                                     // rede de segurança do realtime
  setInterval(() => p.rastreador.varrer(central).catch((e) => log('varrer: ' + e.message)), 5 * 60 * 1000);
  setInterval(() => p.tarefaDiaria().catch((e) => log('tarefa diária: ' + e.message)), 20 * 1000);
}

if (require.main === module) main();

module.exports = { criarPonte, foneNormal, senha24 };
