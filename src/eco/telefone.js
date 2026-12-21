'use strict';
/* Telefone do Ecossistema: liga pela central da TP (JsSIP por WSS).
   Telefone.ligar(numero, { cliente, contato }) -> Promise<{ id, protocolo }>; eventos 'tocando', 'atendeu', 'fim', 'entrada', 'estado'.
   O "motor" fala SIP; nos testes, window.TelefoneMotor troca o JsSIP por um falso. */
(() => {
  const SEM_MIC = 'Sem microfone. Confira o fone e a permissão do Windows.';
  const so = n => String(n || '').replace(/\D/g, '');
  /* número para a central: +55 + DDD + número (sem 0 da operadora, sem 55 repetido) */
  const e164 = n => { let d = so(n).replace(/^0+/, ''); if (d.length >= 12 && d.startsWith('55')) d = d.slice(2); return d.length === 10 || d.length === 11 ? '+55' + d : null; };

  /* motor de verdade: JsSIP, um registro por login, áudio do outro lado num <audio> escondido */
  function motorJsSIP() {
    let ua = null, aoEst = () => {}, aoEnt = () => {}, som = null;
    const audio = () => { if (!som) { som = document.createElement('audio'); som.autoplay = true; som.hidden = true; document.body.append(som); } return som; };
    const ouvir = s => { const pc = s.connection; if (!pc) return; const pega = () => { const r = pc.getReceivers().map(x => x.track).filter(Boolean); if (r.length) audio().srcObject = new MediaStream(r); }; pc.addEventListener('track', pega); pega(); };
    const sessao = (s, h) => {
      let fim = false; const acabou = causa => { if (fim) return; fim = true; h.fim(causa); };
      s.on('progress', () => h.tocando && h.tocando());
      s.on('confirmed', () => h.atendeu && h.atendeu());
      /* internet caiu no meio: o áudio para (ICE "failed", ou "disconnected" por 8 s) e a ligação fecha como queda */
      let ice = null; const vigia = () => { const pc = s.connection; if (!pc || pc._tpVigia) return; pc._tpVigia = 1; pc.addEventListener('iceconnectionstatechange', () => { const st = pc.iceConnectionState; clearTimeout(ice); if (st === 'failed') { acabou('queda'); try { s.terminate(); } catch {} } else if (st === 'disconnected') ice = setTimeout(() => { acabou('queda'); try { s.terminate(); } catch {} }, 8000); }); };
      s.on('peerconnection', () => { ouvir(s); vigia(); }); if (s.connection) { ouvir(s); vigia(); }
      s.on('ended', e => acabou(e.originator === 'local' ? 'local' : e.cause === JsSIP.C.causes.RTP_TIMEOUT || e.cause === JsSIP.C.causes.CONNECTION_ERROR || e.cause === JsSIP.C.causes.REQUEST_TIMEOUT ? 'queda' : 'normal'));
      s.on('failed', e => acabou(e.originator === 'local' ? 'local' : e.cause === JsSIP.C.causes.CONNECTION_ERROR || e.cause === JsSIP.C.causes.REQUEST_TIMEOUT ? 'queda' : e.cause === JsSIP.C.causes.BUSY ? 'ocupado' : 'normal'));
      return { desligar() { try { s.terminate(); } catch { acabou('local'); } }, mudar(b) { b ? s.mute({ audio: true }) : s.unmute({ audio: true }); }, tecla(d) { try { s.sendDTMF(d); } catch {} }, atender() { s.answer({ mediaConstraints: { audio: true, video: false } }); } };
    };
    return {
      async microfone() { try { const m = await navigator.mediaDevices.getUserMedia({ audio: true }); m.getTracks().forEach(t => t.stop()); return true; } catch { return false; } },
      conectar(c, g) {
        return new Promise(ok => {
          if (ua) { try { ua.removeAllListeners(); ua.stop(); } catch {} }
          const host = new URL(c.wss.replace(/^wss:/, 'https:')).hostname;
          ua = new JsSIP.UA({ sockets: [new JsSIP.WebSocketInterface(c.wss)], uri: 'sip:' + c.ramal + '@' + host, password: c.senha, register: true, session_timers: false, user_agent: 'Ecossistema TP' });
          /* cada evento leva a geração do UA: eventos de um UA antigo são ignorados pelo Telefone */
          ua.on('registered', () => { aoEst('pronto', g); ok(true); });
          ua.on('registrationFailed', e => { const r = e.response && e.response.status_code; aoEst(r === 401 || r === 403 ? 'recusado' : 'fora', g); ok(false); });
          ua.on('unregistered', () => aoEst('fora', g));
          ua.on('disconnected', () => aoEst('fora', g));
          ua.on('connected', () => aoEst('voltou', g));
          ua.on('newRTCSession', e => { if (e.originator !== 'remote') return; const s = e.session, r = e.request, h = { fim() {} }; aoEnt({ de: (s.remote_identity && s.remote_identity.uri && s.remote_identity.uri.user) || '', id: r.getHeader('X-Ligacao') || '', protocolo: r.getHeader('X-Protocolo') || '', chamada: r.getHeader('X-Chamada') || '', ligar: hh => Object.assign(h, hh), sessao: sessao(s, { tocando() { h.tocando && h.tocando(); }, atendeu() { h.atendeu && h.atendeu(); }, fim(c) { h.fim(c); } }) }); });
          ua.start();
        });
      },
      chamar(num, cab, h) { const s = ua.call('sip:' + num + '@' + ua.configuration.uri.host, { extraHeaders: Object.entries(cab).map(([k, v]) => k + ': ' + v), mediaConstraints: { audio: true, video: false }, rtcOfferConstraints: { offerToReceiveAudio: true } }); return sessao(s, h); },
      aoEstado(f) { aoEst = f; }, aoEntrada(f) { aoEnt = f; },
      parar() { if (ua) try { ua.stop(); } catch {} ua = null; if (som) som.srcObject = null; }
    };
  }

  const ouv = {}, emitir = (t, d) => (ouv[t] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } });
  let motor = null, ativo = false, desligado = false, atual = null, cred = null, tenta = 0, timer = null, conectado = false, geracao = 0;
  /* a conexão caiu: pede a credencial de novo (3 s, 10 s, 30 s, depois de minuto em minuto). 403 = desligado em Acessos */
  const renovar = () => {
    if (timer || !ativo) return; const ms = [3e3, 1e4, 3e4, 6e4][Math.min(tenta++, 3)];
    timer = setTimeout(async () => {
      timer = null; if (!ativo) return;
      let r; try { r = await tpSys.telCredencial(); } catch { r = null; }
      if (!ativo) return; if (r && r.desligado) return T.desligar();
      if (r && r.dados && atual) return renovar(); /* não troca o UA no meio da ligação */
      if (r && r.dados) { cred = r.dados; motor.conectar(cred, ++geracao); } else renovar();
    }, ms);
  };
  const T = {
    SEM_MIC, e164,
    on(t, f) { (ouv[t] = ouv[t] || []).push(f); return T; },
    get ativo() { return ativo && !desligado; },
    get atual() { return atual; },
    /* depois do login: pede o ramal à ponte; sem ponte configurada, o telefone fica escondido */
    async iniciar() {
      atual = null;
      let r; try { r = await tpSys.telCredencial(); } catch { r = null; }
      if (!r || r.erro) { ativo = false; if (r && r.desligado) { desligado = true; emitir('estado', 'desligado'); } return false; }
      if (!r.dados) { ativo = false; return false; }
      motor = motor || window.TelefoneMotor || motorJsSIP(); cred = r.dados; desligado = false; ativo = true;
      /* SIP 401/403 = senha velha (outro login, central reiniciada): pede credencial nova. Só o 403 da ponte é "desligado" */
      motor.aoEstado((e, g) => { if (g !== geracao) return; if (e === 'pronto') { clearTimeout(timer); timer = null; tenta = 0; conectado = true; } if (e === 'fora' || e === 'recusado') { conectado = false; renovar(); } emitir('estado', e === 'recusado' ? 'fora' : e); });
      motor.aoEntrada(x => T.chegou(x));
      emitir('estado', 'pronto'); motor.conectar(cred, ++geracao);
      return true;
    },
    /* desligado em Acessos (ou a ponte recusou o ramal): encerra a ligação e para o telefone */
    desligar() { desligado = true; ativo = false; if (atual && atual.s) try { atual.s.desligar(); } catch {} T.parar(); emitir('estado', 'desligado'); },
    parar() { geracao++; conectado = false; clearTimeout(timer); timer = null; tenta = 0; if (motor) try { motor.parar(); } catch {} cred = null; },
    sair() { ativo = false; desligado = false; if (atual && atual.s) try { atual.s.desligar(); } catch {} T.parar(); atual = null; },
    async ligar(numero, o = {}) {
      if (!T.ativo) throw new Error('O telefone não está ligado.');
      if (atual) throw new Error('Termine a ligação atual antes.');
      if (!navigator.onLine) throw new Error('Sem internet. Confira a conexão e tente de novo.');
      if (!conectado) throw new Error('O telefone está conectando à central. Tente de novo em alguns segundos.');
      const num = e164(numero); if (!num) throw new Error('Confira o número: falta o DDD ou sobram números.');
      if (!(await motor.microfone())) throw new Error(SEM_MIC);
      const r = await tpSys.ligacaoIniciar(num, o.cliente || null, o.contato || null);
      if (!r || r.erro || !r.dados) throw new Error((r && r.erro) || 'A ligação não começou. Tente de novo.');
      const L = atual = { id: r.dados.id, protocolo: r.dados.protocolo, numero: num, nome: o.nome || '', cliente: o.cliente || null, dir: 'saida', ini: Date.now(), atendeu: 0, estado: 'discando', mudo: false };
      try {
        L.s = motor.chamar(num, { 'X-Ligacao': L.id }, {
          tocando() { if (L.estado === 'discando') { L.estado = 'tocando'; emitir('tocando', L); } },
          atendeu() { L.atendeu = Date.now(); L.estado = 'falando'; emitir('atendeu', L); },
          fim(causa) { if (L.estado === 'fim') return; clearTimeout(L.espera); L.estado = 'fim'; L.causa = causa; L.duracao = L.atendeu ? Math.round((Date.now() - L.atendeu) / 1000) : 0; if (atual === L) atual = null; emitir('fim', L); }
        });
      } catch (e) { clearTimeout(L.espera); if (atual === L) atual = null; throw e; }
      /* sem resposta da central em 45 s: desiste (nada de ligação "discando" para sempre) */
      L.espera = setTimeout(() => { if (L.estado !== 'discando') return; try { L.s.desligar(); } catch {} if (L.estado !== 'fim') { L.estado = 'fim'; L.causa = 'queda'; L.duracao = 0; if (atual === L) atual = null; emitir('fim', L); } }, 45000);
      return { id: L.id, protocolo: L.protocolo };
    },
    /* ligação chegando: a central manda X-Ligacao, X-Protocolo e X-Chamada */
    chegou(x) {
      if (atual) { try { x.sessao.desligar(); } catch {} return; }
      const L = atual = { id: x.id, protocolo: x.protocolo, numero: x.de, nome: '', dir: 'entrada', ini: Date.now(), atendeu: 0, estado: 'chegando', mudo: false, s: x.sessao };
      x.ligar({ atendeu() { L.atendeu = Date.now(); L.estado = 'falando'; emitir('atendeu', L); }, fim(causa) { if (L.estado === 'fim') return; L.estado = 'fim'; L.causa = causa; L.duracao = L.atendeu ? Math.round((Date.now() - L.atendeu) / 1000) : 0; if (atual === L) atual = null; emitir('fim', L); } });
      emitir('entrada', L);
    },
    atender() { if (atual && atual.dir === 'entrada' && atual.estado === 'chegando') atual.s.atender(); },
    mudo() { if (!atual || !atual.s) return false; atual.mudo = !atual.mudo; atual.s.mudar(atual.mudo); return atual.mudo; },
    tecla(d) { if (atual && atual.s && /^[0-9*#]$/.test(d)) atual.s.tecla(d); },
    encerrar() { if (atual && atual.s) atual.s.desligar(); }
  };
  window.Telefone = T;
})();
