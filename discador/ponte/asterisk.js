'use strict';
// Conversa com o Asterisk pelo ARI (HTTP + WebSocket de eventos) e acompanha cada ligação até o fim.
const RAMAL_OK = /^[0-9]{2,6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APP = 'tp-ponte';

function criarCentral({ url, usuario, senha, fetch = globalThis.fetch, permitir = '127.0.0.1/32', webrtc = true, WebSocket = null, log = () => {} }) {
  const auth = 'Basic ' + Buffer.from(`${usuario}:${senha}`).toString('base64');
  const base = url.replace(/\/$/, '') + '/ari';

  async function ari(metodo, caminho, corpo, { aceitar404 = false } = {}) {
    const r = await fetch(base + caminho, {
      method: metodo,
      headers: { Authorization: auth, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    if (r.status === 404 && aceitar404) return null;
    if (!r.ok) {
      // a resposta do Asterisk ecoa os campos (inclusive a senha): nunca vai para a mensagem
      const quem = caminho.replace(/\?.*$/, '');
      throw new Error(`ARI ${metodo} ${quem} respondeu ${r.status}`);
    }
    if (r.status === 204) return null;
    try { return await r.json(); } catch { return null; }
  }
  const campos = (obj) => ({ fields: obj.map(([attribute, value]) => ({ attribute, value: String(value) })) });
  const dyn = (tipo, id) => `/asterisk/config/dynamic/res_pjsip/${tipo}/${encodeURIComponent(id)}`;

  function camposEndpoint(ramal, did, dono) {
    return [
      ['transport', 'transport-ws'], ['context', 'ramais'], ['disallow', 'all'], ['allow', 'ulaw,alaw'],
      ['auth', ramal], ['aors', ramal], ['webrtc', webrtc ? 'yes' : 'no'],
      ['callerid', `<${ramal}>`], ['allow_transfer', 'no'], ['allow_subscribe', 'no'],
      ['deny', '0.0.0.0/0'], ['permit', permitir],
      ['set_var', `TP_DID=${did || ''}`], ['set_var', `TP_RAMAL=${ramal}`], ['set_var', `TP_DONO=${dono || ''}`],
    ];
  }

  // o Asterisk devolve cada set_var como atributo com o nome da variável
  const varDe = (f, nome) => { const v = (f || []).find((x) => x.attribute === nome); return v ? (v.value || null) : null; };
  const didDe = (f) => varDe(f, 'TP_DID');
  const donoDe = (f) => varDe(f, 'TP_DONO');
  async function recriarEndpoint(ramal, did, dono) {
    await ari('DELETE', dyn('endpoint', ramal), null, { aceitar404: true });
    await ari('PUT', dyn('endpoint', ramal), campos(camposEndpoint(ramal, did, dono)));
  }

  return {
    async criarRamal({ ramal, senha: s, did, dono }) {
      if (!RAMAL_OK.test(ramal)) throw new Error('ramal inválido');
      await ari('PUT', dyn('auth', ramal), campos([['auth_type', 'userpass'], ['username', ramal], ['password', s]]));
      await ari('PUT', dyn('aor', ramal), campos([['max_contacts', 1], ['remove_existing', 'yes'], ['qualify_frequency', 0]]));
      // PUT por cima de um endpoint que já existe falha (o Asterisk devolve cada set_var como opção e recusa):
      // se já existe com o mesmo DID, fica; com outro DID, apaga e cria de novo
      const atual = await ari('GET', dyn('endpoint', ramal), null, { aceitar404: true });
      if (!atual) return ari('PUT', dyn('endpoint', ramal), campos(camposEndpoint(ramal, did, dono)));
      if (didDe(atual) !== (did || null) || donoDe(atual) !== (dono || null)) await recriarEndpoint(ramal, did, dono);
    },
    // primeiro a senha (ninguém entra de novo), depois derruba as ligações e apaga o resto
    async removerRamal(ramal) {
      if (!RAMAL_OK.test(ramal)) return;
      await ari('DELETE', dyn('auth', ramal), null, { aceitar404: true });
      const e = await ari('GET', `/endpoints/PJSIP/${encodeURIComponent(ramal)}`, null, { aceitar404: true });
      for (const c of e?.channel_ids || []) await ari('DELETE', `/channels/${encodeURIComponent(c)}`, null, { aceitar404: true });
      await ari('DELETE', dyn('endpoint', ramal), null, { aceitar404: true });
      await ari('DELETE', dyn('aor', ramal), null, { aceitar404: true });
    },
    async ramais() {
      const l = (await ari('GET', '/endpoints/PJSIP')) || [];
      return l.map((e) => e.resource).filter((r) => RAMAL_OK.test(r));
    },
    async didDo(ramal) {
      return didDe((await ari('GET', dyn('endpoint', ramal), null, { aceitar404: true })) || []);
    },
    // dono (id do perfil) guardado no endpoint: ramal passado para outra pessoa não vale com a senha da anterior
    async donoDo(ramal) {
      return donoDe((await ari('GET', dyn('endpoint', ramal), null, { aceitar404: true })) || []);
    },
    async trocarDid(ramal, did, dono) { await recriarEndpoint(ramal, did, dono); },
    async limite(n) { await ari('POST', `/asterisk/variable?variable=MAX_CANAIS&value=${encodeURIComponent(String(n))}`); },
    // ids de ligação (TP_LIGACAO) com canal vivo agora
    // ids de ligação (TP_LIGACAO) com canal vivo agora. Se algum canal não responder, falha inteira:
    // uma lista incompleta faria a varredura fechar uma ligação viva
    async canaisVivos() {
      const l = (await ari('GET', '/channels')) || [];
      const ids = new Set();
      for (const c of l) {
        let v = c.channelvars ? c.channelvars.TP_LIGACAO : undefined;
        if (v === undefined) {
          const r = await ari('GET', `/channels/${encodeURIComponent(c.id)}/variable?variable=TP_LIGACAO`, null, { aceitar404: true });
          v = r?.value;
        }
        if (v && UUID.test(v)) ids.add(v);
      }
      return [...ids];
    },
    // eventos de todos os canais; reconecta sozinho. Devolve uma função para parar.
    eventos({ aoEvento, aoAbrir }) {
      const WS = WebSocket || require('ws');
      let ws = null; let parado = false; let espera = 1000;
      const wsUrl = base.replace(/^http/, 'ws') + `/events?app=${APP}&subscribeAll=true`;
      const ligar = () => {
        if (parado) return;
        ws = new WS(wsUrl, { headers: { Authorization: auth } });
        ws.on('open', () => { espera = 1000; log('ARI conectado'); aoAbrir && Promise.resolve(aoAbrir()).catch((e) => log('ao abrir: ' + e.message)); });
        ws.on('message', (m) => { let e; try { e = JSON.parse(m); } catch { return; } Promise.resolve(aoEvento(e)).catch((err) => log('evento: ' + err.message)); });
        ws.on('close', () => { if (!parado) { log(`ARI caiu; nova tentativa em ${espera / 1000}s`); setTimeout(ligar, espera); espera = Math.min(espera * 2, 30000); } });
        ws.on('error', (e) => log('ARI: ' + e.message));
      };
      ligar();
      return () => { parado = true; ws && ws.close(); };
    },
  };
}

// "2026-12-21T12:00:01.500-0300" -> Date
function quando(t, agora) {
  if (!t) return agora();
  const d = new Date(String(t).replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return isNaN(d) ? agora() : d;
}

// Acompanha os canais de cada ligação (TP_LIGACAO). Quando o último canal some, fecha na base com
// ligacao_central(id, atendeu, fim, gravação). Vale também quando o WebRTC cai: o Asterisk destrói o canal.
function criarRastreador({ base, existe, agora = () => new Date(), espera = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {}, raiz = '/gravacoes' }) {
  const vivas = new Map(); // id -> { canais:Set, atendeu:Date|null, arquivo }

  async function fechar(id, atendeu, fim, arquivo) {
    const gravacao = atendeu && arquivo && existe(arquivo) ? arquivo : null;
    for (let i = 0; i < 5; i++) {
      try {
        await base.ligacaoCentral(id, atendeu ? atendeu.toISOString() : null, fim ? fim.toISOString() : null, gravacao);
        return;
      } catch (e) {
        log(`fechar ${id}: ${e.message} (tentativa ${i + 1})`);
        if (/não encontrada|Só ligações da central/.test(e.message)) return;
        await espera(1000 * 2 ** i);
      }
    }
  }

  async function evento(e) {
    const c = e.channel;
    if (!c || !c.id) return;
    const id = String(c.channelvars?.TP_LIGACAO || '').toLowerCase();
    if (!UUID.test(id)) return;
    const t = quando(e.timestamp, agora);
    let v = vivas.get(id);
    if (!v) { v = { canais: new Set(), atendeu: null, arquivo: c.channelvars?.TP_ARQUIVO || null }; vivas.set(id, v); }
    if (!v.arquivo && c.channelvars?.TP_ARQUIVO) v.arquivo = c.channelvars.TP_ARQUIVO;
    if (c.state === 'Up' && !v.atendeu) v.atendeu = t;
    if (e.type === 'ChannelDestroyed') {
      v.canais.delete(c.id);
      if (v.canais.size === 0) {
        vivas.delete(id);
        await fechar(id, v.atendeu, t, v.arquivo);
      }
    } else {
      v.canais.add(c.id);
    }
  }

  // ligações que ficaram abertas sem canal vivo (ponte fora do ar no fim, programa fechou antes de discar)
  async function varrer(central) {
    const limite = new Date(agora().getTime() - 5 * 60 * 1000);
    const abertas = await base.abertas(limite);
    if (!abertas.length) return;
    const vivosNaCentral = new Set(await central.canaisVivos());
    for (const l of abertas) {
      if (vivosNaCentral.has(l.id)) continue;
      const v = vivas.get(l.id);
      if (v) { vivas.delete(l.id); await fechar(l.id, v.atendeu, null, v.arquivo); continue; } // o ChannelDestroyed se perdeu
      const ym = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).format(new Date(l.inicio)).replace('-', '/');
      // sem saber o atendimento, fecha como não atendida; a gravação, se houver, continua ligada
      const arquivo = `${raiz}/${ym}/${l.id}.ogg`;
      await base.ligacaoCentral(l.id, null, null, existe(arquivo) ? arquivo : null).catch((e) => log(`varrer ${l.id}: ${e.message}`));
    }
  }

  return { evento, varrer, vivas };
}

module.exports = { criarCentral, criarRastreador, RAMAL_OK, UUID };
