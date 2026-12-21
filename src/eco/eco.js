'use strict';
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const { esc, ic, ET, ORDEM, TRI, TRIN, grau, no, mai, valor, valorTx, din, OPERADORAS, dia0, hora, quando, dias, ha, aberto, atrasado } = TP;
const prim = n => mai(TP.prim(n)), MA = v => esc(mai(v));
const FOTOS = ['tom', 'gab', 'eric', 'rafael', 'lucas', 'sofia', 'fernanda', 'gustavo', 'thaisa', 'laura'];
const fotos = {}, IMG = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+\/=]+$/, foto = p => p && p.foto && IMG.test(p.foto) ? `<img class="foto anel" src="${p.foto}" alt="">` : p && fotos[p.id] ? `<img class="foto anel" src="${fotos[p.id]}" alt="">` : p && FOTOS.includes(p.membro) ? `<img class="foto" src="img/${p.membro}.png" alt="">` : `<span class="ini" aria-hidden="true">${esc(p && p.nome ? p.nome.trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase() : '?')}</span>`;
const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);

const PAPEL = { consultor: ['Consultor', 'person'], gestor: ['Gestor', 'user'], sdr: ['SDR', 'phone'], adm: ['Administração', 'task'], select: ['TP Select', 'heart'] };
const MOTIVOS = [['Preço', 'money'], ['Ficou onde está', 'home'], ['Sem resposta', 'phone'], ['Carência', 'clock'], ['Rede', 'hosp'], ['Outro', 'note']];
const OPC = [['portabilidade', 'Portabilidade', 'swap', 'Tempo de plano atual'], ['rede', 'Rede que não abre mão', 'hosp', 'Hospitais, médicos e laboratórios'], ['copart', 'Aceita coparticipação', 'money', 'Sim, não ou só parcial'], ['teto', 'Teto de investimento', 'up', 'Até quanto por mês'], ['concorrente', 'Concorrente na disputa', 'flag', 'Corretora ou operadora'], ['horario', 'Melhor horário', 'clock', 'Quando atende'], ['inicio', 'Data para começar', 'cal', 'Vigência desejada']];
/* o que o SDR descobre e passa para o consultor negociar. Tudo opcional */
const PASSA = [['idades', 'Idades', 'cal', 'Ex.: 34, 31, 5'], ['dependentes', 'Dependentes', 'user', 'Ex.: esposa e 2 filhos'], ['adicional', 'Informações adicionais', 'note', 'Hospital que faz questão, tratamento em andamento, melhor horário para ligar']];
const CAMPOS = [['vidas', 'Vidas', 'user'], ['plano_hoje', 'Plano de hoje', 'shield'], ['custo_hoje', 'Custo de hoje', 'money'], ['reajuste', 'Mês do reajuste', 'up'], ['decisor', 'Quem decide', 'person'], ['incomodo', 'O que incomoda', 'sad']];
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const S = { eu: null, config: true, tela: 'inicio', aba: 'fazer', nv: '', hz: 'notas', ch: { ab: false, l: [], id: null, com: null, m: null }, lista: [], antigos: [], equipe: [], docs: {}, adm: { aba: 'pedidos', l: [], f: 'todos', sel: null, notas: {}, h: null, q: '', r: null, cl: null, aj: null }, carregou: false, semRd: false, et: 'todos', quem: '', q: '', sel: null, hist: {}, modo: '', avisos: { total: 0, alerta: 0 }, mes: 0, acessos: null, sdrs: [], pg: { aba: 'pagar', q: null, falha: '', sel: '', arq: {} }, vd: {}, vr: {}, gan: null };
const podeLista = () => !!S.eu && (S.eu.master || !['adm', 'select'].includes(S.eu.papel));
const vejoTudo = () => S.eu && (S.eu.master || ['gestor', 'adm', 'select'].includes(S.eu.papel));
const distribuo = () => S.eu && (S.eu.master || S.eu.papel === 'gestor');
/* gestora dos SDRs: continua vendendo e, além disso, acompanha e distribui os clientes que vieram deles */
const lider = () => !!(S.eu && S.eu.lider_sdr && !distribuo()), deSdr = c => !!(c.sdr_id || c.sdr_pessoa);
const mexo = c => souAdm() || distribuo() || (!dono(c) || dono(c).id === S.eu.id);
/* quem o SDR e a gestora podem escolher: quem vende, sem ela mesma */
const atende = p => distribuo() || (p.id !== S.eu.id && !['tom', 'gab'].includes(p.membro));
const envio = c => distribuo() || (S.eu.papel === 'sdr' && !dono(c)) || (lider() && deSdr(c));
const vendo = () => S.eu && (S.eu.master || ['consultor', 'gestor'].includes(S.eu.papel));
const mandoEmail = () => !!S.eu, souAdm = () => S.eu && (S.eu.master || ['adm', 'select'].includes(S.eu.papel));
const dono = c => c.cliente.consultor;
const achar = id => S.lista.find(c => c.cliente_id === id) || S.antigos.find(c => c.cliente_id === id);

/* ---------- datas ---------- */
function util(dias, h = 10) { const d = new Date(); do { d.setDate(d.getDate() + 1); if (d.getDay() % 6) dias--; } while (dias > 0 || !(d.getDay() % 6)); d.setHours(h, 0, 0, 0); return d; }
const paraCampo = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const QUANDO = () => [['Hoje, em 2 horas', new Date(Math.ceil((Date.now() + 72e5) / 9e5) * 9e5)], ['Amanhã útil, 10:00', util(1)], ['Em 3 dias úteis', util(3)], ['Em 1 semana', util(5)], ['Em 15 dias', util(11)], ['Em 45 dias', util(32)]];
const PARADO = 7, hoje = iso => iso && dia0(new Date(iso)) === dia0(new Date()), parado = c => aberto(c) && !c.retorno_em && dias(c.mudou_em) >= PARADO;
const retorno = c => { const h = c.retorno_em && dia0(new Date(c.retorno_em)) === dia0(new Date()); return c.etapa === 'ganho' ? ['', 'trophy', 'Carteira'] : c.etapa === 'declinado' ? ['', 'x', c.motivo || 'Declinado'] : atrasado(c) ? ['atras', 'alert', h ? 'Era ' + hora(new Date(c.retorno_em)) : 'Atrasado'] : h ? ['hoje', 'clock', quando(c.retorno_em)] : c.retorno_em ? ['', 'cal', quando(c.retorno_em)] : parado(c) ? ['par', 'pausa', dias(c.mudou_em) + ' dias parado'] : null; };
const chip = (c, curto) => { const x = retorno(c); if (!x) return ''; let [k, i, t] = x; if (curto) t = k === 'hoje' ? hora(new Date(c.retorno_em)) : k === 'par' ? dias(c.mudou_em) + ' dias' : t.split(',')[0]; return `<span class="ret ${k}">${ic(i, 16)}${esc(t)}</span>`; };

/* ---------- avisos ---------- */
function avisar(txt, o = {}) {
  const e = document.createElement('div'); e.className = 'av' + (o.mal ? ' mal' : ''); e.innerHTML = ic(o.mal ? 'alert' : o.i || 'check') + `<span>${esc(txt)}</span>`;
  const some = () => { if (!e.isConnected) return; e.classList.add('sai'); setTimeout(() => e.remove(), 220); };
  if (o.acao) { const b = document.createElement('button'); b.textContent = o.rot; b.onclick = () => { some(); o.acao(); }; e.append(b); }
  const cx = $('#avisos'); while (cx.children.length > 2) cx.firstChild.remove(); cx.append(e); setTimeout(some, o.acao || o.mal ? 7000 : 3800);
}
let ocupado = false;
async function fazer(p, ok) {
  if (ocupado) return false; ocupado = true;
  try { const r = await p(); if (r && r.erro) { avisar(r.erro, { mal: true }); return false; } if (ok) avisar(ok.t, ok); return r || true; }
  catch (e) { avisar('Não deu certo. Confira a internet e tente de novo.', { mal: true }); return false; }
  finally { ocupado = false; }
}

/* ---------- entrar ---------- */
function telaEntrar() {
  document.body.classList.add('fora'); $('#menu').hidden = true; fecharLado(true);
  $('#palco').innerHTML = `<div class="entrar"><div><img src="img/logo.png" alt="TP Consultoria"><h1>Ecossistema TP</h1><p>Nossa missão é cuidar de vidas.</p></div>
  <form class="vidro" id="fEntrar"><h2>Entrar</h2><label class="campo"><span>E-mail da TP</span><input class="in" name="email" type="email" autocomplete="username" required></label>
  <label class="campo"><span>Senha</span><input class="in" name="senha" type="password" autocomplete="current-password" required></label><p class="erro" role="alert" hidden></p>
  <button class="b p">Entrar</button><button type="button" class="b s" id="esq">Esqueci a senha</button></form></div>`;
  const f = $('#fEntrar'), er = $('.erro', f); f.email.focus();
  f.onsubmit = async e => { e.preventDefault(); const b = $('.p', f); b.disabled = true; b.textContent = 'Entrando'; er.hidden = true; let r; try { r = await tpSys.entrar(f.email.value, f.senha.value); } catch { r = { erro: 'Não deu certo. Tente de novo.' }; } if (r.erro) { er.textContent = r.erro; er.hidden = false; b.disabled = false; b.textContent = 'Entrar'; return; } S.eu = r.perfil; comecar(); };
  $('#esq').onclick = async () => { if (!f.email.value) { er.textContent = 'Escreva o seu e-mail primeiro.'; er.hidden = false; f.email.focus(); return; } const r = await tpSys.esqueci(f.email.value); avisar(r && r.erro ? r.erro : 'Enviamos um link para o seu e-mail.', { mal: !!(r && r.erro), i: 'mail' }); };
}

/* ---------- menu ---------- */
function menu() {
  const m = $('#menu'); m.hidden = false; document.body.classList.remove('fora');
  const it = [['inicio', 'Início', 'home', 'cs'], ['rd', 'RD', 'rd', 'rd'], ['adm', 'ADM', 'inbox', 'ad'], ['email', 'E-mails', 'mail', 'em'], ['pag', 'Pagar', 'money', 'pg'], ['ganhos', 'Ganhos', 'trophy', 'pg']].filter(x => x[0] === 'adm' ? souAdm() : x[0] === 'ganhos' ? !!S.gan && !S.eu.master : x[0] !== 'pag' || (S.eu && S.eu.master));
  const pv = pagVencendo(), n = { pag: pv.length, rd: meusAtrasados().length + boletosMeus().length, adm: meusPedidos().length, email: S.avisos.total }, mal = { pag: pv.some(x => x.faltam <= 0), rd: n.rd > 0, adm: meusPedidos().some(venceu), email: S.avisos.alerta > 0 };
  m.innerHTML = `<img class="marca" src="img/marca.png" alt="TP">` + it.map(([k, l, i, c]) => `<button data-ir="${k}" ${S.tela === k ? 'aria-current="page"' : ''}><span class="ap ${c}">${ic(i, 20)}</span>${l}${n[k] ? `<span class="n ${mal[k] ? 'mal' : ''}" aria-label="${n[k]} pedem atenção">${n[k] > 99 ? '99+' : n[k]}</span>` : ''}</button>`).join('') +
    (S.eu && S.config ? `<button id="mChat" aria-pressed="${S.ch.ab}"><span class="ap ch">${ic('chat', 20)}</span>Chat${naoLi() ? `<span class="n mal" aria-label="${naoLi()} mensagens novas">${naoLi()}</span>` : ''}</button>` : '') +
    (S.eu ? `<button class="eu" id="eu" aria-haspopup="true">${foto(S.eu)}<span>${esc(prim(S.eu.nome))}</span></button>` : '');
  $$('#menu .eu .foto,#menu .eu .ini').forEach(f => Object.assign(f.style, { width: '38px', height: '38px' }));
}
function conta() {
  const v = $('.conta'); if (v) { v.remove(); return; }
  const d = document.createElement('div'); d.className = 'conta';
  d.innerHTML = `<p style="padding:4px 10px 10px"><b style="font-weight:600">${esc(S.eu.nome)}</b><br><span class="mute">${S.eu.master ? 'Master' : (PAPEL[S.eu.papel] || [''])[0]}</span></p><button id="cReg">${ic('phone')}Registrar ligação</button><button id="cSenha">${ic('key')}Trocar a senha</button><button id="cSair">${ic('door')}Sair</button>`;
  $('#menu').append(d); $('#cSair').onclick = () => tpSys.sair(); $('#cSenha').onclick = () => { d.remove(); trocarSenha(); }; $('#cReg').onclick = () => { d.remove(); telRegistrar(null); };
}
const meusAtrasados = () => S.lista.filter(c => atrasado(c) && (!lider() || (dono(c) && dono(c).id === S.eu.id)) && (!vejoTudo() || S.eu.master || S.eu.papel === 'gestor'));
function abreCart(id) { const c = achar(id); Object.assign(S, { aba: !c || aberto(c) ? 'clientes' : c.etapa === 'declinado' ? 'declinados' : 'carteira', sel: id, gav: true, modo: '', q: '', quem: '' }); return ir('rd'); }
async function ir(t) { const r = await tpEco.ir(t); if (r === 'recado') avisar('Leia o recado antes de sair.', { mal: true }); }
function mostrarTela(t) {
  fecharPop(); S.tela = t; chat(); document.body.dataset.tela = t; menu();
  if (t === 'inicio') painel(); else if (t === 'rd') telaRd(); else if (t === 'adm') telaAdm(); else if (t === 'pag') { telaPag(); carregarPag().then(() => { if (S.tela === 'pag' && !digitando()) telaPag(); }); } else if (t === 'ganhos') { telaGanhos(); lerGanhos().then(() => { if (S.tela === 'ganhos') telaGanhos(); }); } else $('#palco').innerHTML = '';
}

/* ---------- Início ---------- */
/* cada abertura do programa usa uma cena e uma saudação; a próxima abertura usa outra */
const CENAS = ['orbita', 'pulso', 'horizonte', 'ondas', 'marca', 'feixe'];
const SAUDA = [(b, n) => `${b}, ${n}`, (b, n) => `Que bom te ver, ${n}`, (b, n) => `${b}, ${n}.\nVamos juntos?`, (b, n) => `Oi, ${n}.\nPor onde começamos?`, (b, n) => `${n}, é bom ter você aqui`, (b, n) => `${b}, ${n}`];
function sortearCena() {
  const k = 'tp-cena-' + (S.eu ? S.eu.id : ''), ini = S.eu ? Math.max(0, FOTOS.indexOf(S.eu.membro)) : 0; let n;
  try { n = localStorage.getItem(k); n = n == null ? ini : +n + 1; localStorage.setItem(k, n); } catch { n = ini + new Date().getDate(); }
  S.cena = (n || 0) % CENAS.length;
}
function arte(k) {
  if (k === 'orbita') { const l = FOTOS.filter(f => !S.eu || f !== S.eu.membro).slice(0, 7); return `<span class="roda">${l.map((f, i) => `<i style="--a:${i * 360 / l.length}deg"><img src="img/${f}.png" alt=""></i>`).join('')}</span>`; }
  if (k === 'pulso') return '<svg viewBox="0 0 340 270" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M0 135h44l9-30 13 62 14-92 15 88 9-28H214l9-26 13 56 14-84 15 80 9-26h60"/><path class="vivo" pathLength="100" d="M0 135h44l9-30 13 62 14-92 15 88 9-28H214l9-26 13 56 14-84 15 80 9-26h60"/></svg>';
  if (k === 'horizonte') return '<i class="sol"></i><i class="terra"></i>';
  if (k === 'ondas') return '<i></i><i></i><i></i>';
  if (k === 'marca') return '<i class="sim"></i>';
  return '<i class="giro"></i><i class="giro b"></i>';
}
function resumo() {
  const ab = S.lista.filter(aberto), at = ab.filter(atrasado).length, hj = ab.filter(c => !atrasado(c) && c.retorno_em && dia0(new Date(c.retorno_em)) === dia0(new Date())).length, di = distribuo() ? ab.filter(c => !dono(c)).length : 0;
  const pe = souAdm() ? meusPedidos() : [], pa = pe.filter(venceu).length;
  const pg = pagVencendo(), pgt = pg.length && PAG.din(pg.reduce((a, x) => a + x.total, 0));
  const fr = [pg.length && (pg[0].faltam < 0 ? `pagamento atrasado, ${pgt}` : pg[0].faltam ? `pagamento de ${pgt} ${pg[0].faltam === 1 ? 'amanhã' : 'em ' + pg[0].faltam + ' dias'}` : `hoje é dia de pagar ${pgt}`), pe.length && plural(pe.length, 'pedido na ADM', 'pedidos na ADM') + (pa ? ` (${plural(pa, 'atrasado', 'atrasados')})` : ''), di && plural(di, 'cliente espera', 'clientes esperam') + ' um consultor', at && plural(at, 'retorno atrasado', 'retornos atrasados'), hj && plural(hj, 'retorno', 'retornos') + ' para hoje'].filter(Boolean);
  return S.carregou ? fr.length ? fr.join('; ').replace(/; ([^;]*)$/, ' e $1').replace(/; /g, ', ').replace(/^./, z => z.toUpperCase()) + '.' : 'Tudo em dia por aqui.' : S.semRd ? 'O RD ainda está sendo ligado na base.' : 'Carregando os seus clientes.';
}
function painel() {
  if (S.cena == null) sortearCena();
  const h = new Date().getHours(), bom = h < 5 || h > 17 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde', quem = S.eu ? S.eu.id : '-', k = CENAS[S.cena];
  if (!$('.painel') || $('.painel').dataset.q !== quem) {
    const eu = S.eu, em = mandoEmail(), um = eu && FOTOS.includes(eu.membro), rosto = um ? `<img src="img/${eu.membro}.png" alt="">` : '';
    $('#palco').innerHTML = `<div class="painel ${S.viu ? '' : 'chega'}" data-q="${quem}">
  <header class="capa" data-cena="${k}"><div class="luzes" aria-hidden="true"></div>
   <div class="voce"><div class="retrato"><div class="arte" aria-hidden="true">${arte(k)}</div>${eu ? um ? `<span class="rosto">${rosto}</span>` : `<span class="rosto ini">${esc(eu.nome.trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase())}</span>` : '<span class="rosto ini"></span>'}</div><div><h1 id="sau"></h1><p id="res"></p></div></div>
   <p class="lema cl">Nossa missão é<br>cuidar de vidas.</p></header>
  <div class="progs"><button class="prog rd" data-ir="rd"><span class="tt"><span class="cl">RD</span><span class="sub">Da primeira ligação à carteira</span></span>
   <span class="rio"><ol><span class="gota" aria-hidden="true"><i></i><i></i><i></i></span>${TRI.map((e, i) => `<li data-e="${e}"><span class="no">${ic(ET[e].i, 26)}</span><span>${TRIN[i]}</span><b class="cl" data-n="${e}"></b></li>`).join('')}</ol></span>
   <span class="ir">${ic('rd')}Abrir o RD</span></button>
  ${em ? `<button class="prog em" data-ir="email"><span class="tt"><span class="cl">E-mails</span><span class="sub">Prontos para o Outlook, com os dados do cartão e a sua foto</span></span>
   <span class="envs" aria-hidden="true">${[0, 1, 2].map(i => `<span class="env"><span class="t"><img src="img/logo.png" alt=""><i></i><i></i></span><span class="c">${i === 1 ? `<span class="as">${rosto || '<u></u>'}<span><i></i><i></i></span></span>` : ''}<i></i><i></i><i></i><i class="bo"></i></span></span>`).join('')}</span>
   <span class="ir">${ic('mail')}<span id="irEm"></span></span></button>` : ''}</div></div>`;
    S.viu = true;
  }
  $('#sau').textContent = S.eu ? SAUDA[S.cena](bom, prim(S.eu.nome)) : bom; $('#res').textContent = resumo();
  const ab = S.lista.filter(aberto); TRI.forEach((e, i) => { $(`.rio [data-n=${e}]`).textContent = S.carregou ? ab.filter(c => no(c.etapa) === i).length : ''; });
  if ($('#irEm')) $('#irEm').textContent = S.avisos.total ? 'Abrir, ' + plural(S.avisos.total, 'novidade', 'novidades') : 'Abrir o E-mails';
}
/* o programa cresce a partir do próprio bloco */
const LARG = 72, calmo = matchMedia('(prefers-reduced-motion:reduce)');
function abrirDoPainel(b) {
  const t = b.dataset.ir; if (calmo.matches) return ir(t);
  const r = b.getBoundingClientRect(), x = document.createElement('div'); x.className = 'salto'; const cor = getComputedStyle(b).backgroundImage;
  Object.assign(x.style, { left: LARG + 'px', top: 0, width: innerWidth - LARG + 'px', height: innerHeight + 'px', background: cor }); document.body.append(x);
  const de = `translate(${r.left - LARG}px,${r.top}px) scale(${r.width / (innerWidth - LARG)},${r.height / innerHeight})`;
  x.animate([{ transform: de }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' }).finished.then(async () => { await ir(t); x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'both' }).finished.then(() => x.remove()); });
}

/* ---------- RD ---------- */
async function lerFotos() { const r = await tpSys.sdrFotos().catch(() => null); if (!r || !r.dados) return; for (const k in fotos) delete fotos[k]; r.dados.forEach(x => { if (IMG.test(x.foto || '')) fotos[x.id] = x.foto; }); }
/* recorta no quadrado, com o rosto no alto, e reduz: a base guarda só a miniatura */
async function miniatura(f) { const b = await createImageBitmap(f), l = Math.min(b.width, b.height), c = document.createElement('canvas'); c.width = c.height = 160; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, (b.width - l) / 2, Math.max(0, (b.height - l) * .3), l, l, 0, 0, 160, 160); return c.toDataURL('image/webp', .86); }
async function carregar() {
  const r = await tpSys.rdLista();
  if (r.sem_rd) { S.semRd = true; S.carregou = false; } else if (r.erro) { if (!S.carregou) S.falha = r.erro; } else { S.semRd = false; S.falha = null; S.carregou = true; S.lista = r.dados.map(c => ({ ...c, dados: c.dados || {} })); conferirAtrasos(); }
  if (S.carregou) { const a = await tpSys.clientesLista(); if (a && a.dados) { const t = new Set(S.lista.map(c => c.cliente_id)); S.antigos = a.dados.filter(x => !t.has(x.id)).map(x => ({ cliente_id: x.id, etapa: null, dados: {}, cliente: x })); } }
  if (S.sel && !achar(S.sel)) S.sel = null;
  if (souAdm()) await carregarFila(); if (S.eu.master) await carregarPag(); else if (vendo() || S.eu.papel === 'sdr') await lerGanhos(); if (S.carregou) { const v = await tpSys.vendasLista().catch(() => null); if (v && v.dados) { S.vr = v.dados.regras || {}; S.vd = Object.fromEntries(v.dados.l.map(x => [x.id, x])); } } if (S.carregou) { const q = await tpSys.sdrLista(); if (q && q.dados) { const j = x => x.map(p => p.id).join(); if (!S.fotosEm || Date.now() - S.fotosEm > 36e5 || j(q.dados) !== j(S.sdrs)) { S.fotosEm = Date.now(); await lerFotos(); } S.sdrs = q.dados; } }
  menu();
}
let relogio; function recarregar() { clearTimeout(relogio); relogio = setTimeout(async () => { await carregar(); atualizar(); }, 250); }
const QUADROS = ['clientes', 'carteira', 'declinados'];
function atualizar() { if (S.tela === 'inicio') painel(); else if (S.tela === 'ganhos') telaGanhos(); else if (S.tela === 'adm') { if (!digitando()) telaAdm(); } else if (S.tela === 'pag') { if (!digitando() && $('#lado').hidden) telaPag(); } else if (S.tela === 'rd') { cabeca(); abasRd(); if (S.aba === 'fazer' && $('#rol')) { rol(true); if (!editando()) ficha(); } else if (QUADROS.includes(S.aba) && $('#quadro')) { quadro(); if ($('#ficha') && !editando()) ficha(); } else if (S.aba !== 'acessos') telaRd(); } }
const digitando = () => { const a = document.activeElement; return !!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('#palco')); };
const editando = () => { const a = document.activeElement; return !!(a && a.closest && a.closest('#ficha') && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || !!S.modo; };
const filtrados = (l = S.lista) => { const q = S.q.trim().toLowerCase(), d = q.replace(/\D/g, ''); return l.filter(c => (!S.quem || (S.quem === '-' ? !dono(c) : dono(c) && dono(c).id === S.quem)) && (!q || [c.cliente.nome, c.cliente.codigo, c.cliente.contato, c.cliente.email].some(v => (v || '').toLowerCase().includes(q)) || (d.length > 2 && (c.cliente.cnpj || '').replace(/\D/g, '').includes(d)))); };

/* ---------- as quatro vistas do RD: o que fazer, quem chegou, todos os cartões, números ---------- */
const naoMeu = c => S.quem && (S.quem === '-' ? !!dono(c) : !dono(c) || dono(c).id !== S.quem);
/* só o que pede uma ação agora; o resto fica no espaço Clientes */
function fazeres() {
  const a = S.lista.filter(c => aberto(c) && !naoMeu(c) && !(lider() && (dono(c) ? dono(c).id !== S.eu.id : deSdr(c)))), usado = new Set(), g = (k, t, i, f, txt) => { const l = a.filter(c => !usado.has(c) && f(c)); l.forEach(c => usado.add(c)); return { k, t, i, txt, l }; }, sdr = S.eu.papel === 'sdr', pr = (x, y) => Date.parse(x.retorno_em) - Date.parse(y.retorno_em);
  const l = [g('atras', 'Atrasados', 'alert', atrasado, c => 'Retornar. Era ' + quando(c.retorno_em).toLowerCase()), g('hoje', 'Hoje', 'clock', c => hoje(c.retorno_em), c => 'Retornar às ' + hora(new Date(c.retorno_em))),
    g('dist', 'Escolher o consultor', 'share', c => distribuo() && !dono(c) && !c.sdr_id, () => 'Escolher quem atende'), g('novo', 'Clientes novos', 'userplus', c => ['leads', 'sdr'].includes(c.etapa), c => 'Ligar para o cliente. Chegou ' + (dias(c.entrou_em) ? ha(dias(c.entrou_em)) : 'hoje')),
    g('lig', 'Ligar agora', 'phone', c => c.etapa === 'ligacao', c => 'Ligar para o cliente. Aqui ' + ha(dias(c.etapa_em))), g('fech', 'Follow-up', 'undo', c => c.etapa === 'followup' && !c.retorno_em, c => 'Retomar a conversa. Parado ' + ha(dias(c.etapa_em))), g('par', 'Parados', 'pausa', parado, c => ET[c.etapa].f + '. Sem novidade ' + ha(dias(c.mudou_em)))];
  l[0].l.sort(pr); l[1].l.sort(pr); l[6].l.sort((x, y) => Date.parse(x.mudou_em) - Date.parse(y.mudou_em)); return l.filter(x => x.l.length);
}
function abasRd() {
  const l = [['fazer', 'A cumprir', 'task', 0], ['clientes', 'Funil', 'cards', 0], ...(souAdm() || vendo() ? [['carteira', 'Carteira', 'trophy', 0]] : []), ...(S.eu.papel === 'sdr' || lider() || distribuo() ? [['enviados', S.eu.papel === 'sdr' ? 'Enviados' : 'SDRs', 'share', 0]] : []), ['declinados', 'Declinados', 'x', 0], ['analitico', 'Analítico', 'chart', 0], ...(Telefone.ativo ? [...(podeLista() ? [['listas', 'Listas', 'list', 0]] : []), ['ligacoes', 'Ligações', 'phone', 0]] : [])].concat(S.eu.master ? [['acessos', 'Acessos', 'lock', 0]] : []);
  const e = $('#abas'); if (e) e.innerHTML = l.map(([k, t, i, n]) => `<button role="tab" data-aba="${k}" aria-selected="${S.aba === k}">${ic(i, 18)}${t}${n ? `<span class="ct">${n}</span>` : ''}</button>`).join('');
}
function telaRd() {
  $('#palco').innerHTML = `<div class="tela"><header class="cab"><div id="cab"></div><div class="fim"><div class="abas" role="tablist" id="abas"></div><button class="b p" id="novo">${ic('userplus')}Cadastrar cliente</button></div></header><div id="corpo" style="display:contents"></div></div>`;
  abasRd(); cabeca();
  const k = $('#corpo');
  if (S.semRd || S.falha || !S.carregou) { k.innerHTML = `<div class="vazio"><span class="ic">${ic(S.semRd ? 'lock' : S.falha ? 'alert' : 'clock', 34)}</span><h2>${S.semRd ? 'Falta atualizar a base' : S.falha ? 'O RD não carregou' : 'Carregando os clientes'}</h2><p>${S.semRd ? 'O administrador precisa rodar os arquivos 07 a 10 no Supabase. O E-mails continua funcionando.' : esc(S.falha || '')}</p>${S.carregou || (!S.semRd && !S.falha) ? '' : '<button class="b" id="denovo">Tentar de novo</button>'}</div>`; return; }
  if ((S.aba === 'listas' && !(Telefone.ativo && podeLista())) || (S.aba === 'ligacoes' && !Telefone.ativo)) { S.aba = 'fazer'; return telaRd(); }
  if (S.aba === 'listas') return telaListas(k); if (S.aba === 'ligacoes') return telaPainel(k);
  if (S.aba === 'analitico') return analitico(k); if (S.aba === 'acessos') return acessos(k); if (S.aba === 'enviados') return S.eu.papel === 'sdr' ? enviados(k) : quadroSdr(k);
  if (QUADROS.includes(S.aba)) {
    k.innerHTML = `<div class="barra"><label class="busca">${ic('search', 19)}<input class="in" id="q" type="search" placeholder="Buscar nome, código ou CNPJ" aria-label="Buscar" value="${esc(S.q)}"></label><div class="gente" id="gente" role="group" aria-label="Filtrar por pessoa"></div></div><div class="palcoq"><div id="quadro" class="quadro"></div><aside class="gaveta" id="gav" aria-label="Cartão do cliente" hidden><button class="b s fx" id="fecha" aria-label="Fechar o cartão">${ic('x')}</button><div class="ficha" id="ficha"></div></aside></div>`;
    gente(); quadro(); $('#q').oninput = e => { S.q = e.target.value; cabeca(); quadro(); }; if (S.sel && S.gav) gaveta(S.sel); return;
  }
  S.gav = false; k.innerHTML = `<div class="duas"><section class="vidro lista"><div class="gente" id="gente" role="group" aria-label="Filtrar por pessoa"></div><div class="rol" id="rol"></div></section><aside class="ficha" id="ficha" aria-label="Cartão do cliente"></aside></div>`;
  gente(); const ids = daAba().map(c => c.cliente_id); if (!ids.includes(S.sel) && !S.fixo) S.sel = ids[0] || null; S.fixo = false; rol(); ficha();
}
/* o SDR acompanha: só a etapa e com quem está */
async function enviados(k) {
  if (!S.env) k.innerHTML = vazio('clock', 'Carregando'); const r = await tpSys.sdrAcompanha().catch(() => null); if (S.tela !== 'rd' || S.aba !== 'enviados' || !$('#corpo')) return;
  if (r && r.dados) S.env = r.dados; const l = S.env || [];
  $('#corpo').innerHTML = !r || r.erro ? vazio('alert', 'Não carregou', esc((r && r.erro) || 'Confira a internet.')) : l.length ? `<section class="vidro bl todo envd"><ul>${l.map(c => { const e = ET[c.fase] || ET.negociacao, cedo = ['leads', 'sdr', 'retorno', 'ligacao'].includes(c.fase); return `<li data-e="${c.fase}"><span class="ic">${ic(e.i, 22)}</span><span><strong>${MA(c.nome)}</strong><small>${esc(c.codigo)}, enviado em ${new Date(c.enviado).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</small></span><b>${cedo ? 'Primeiro contato' : e.n}</b><span class="com">${foto(c.consultor)}${esc(prim(c.consultor.nome))}</span></li>`; }).join('')}</ul></section>` : vazio('share', 'Nenhum cliente enviado', 'Quando você escolher o consultor, o andamento aparece aqui.');
}
/* quantos clientes de cada SDR foram para cada consultor */
function quadroSdr(k) {
  const l = S.lista.filter(deSdr), de = c => c.sdr_pessoa || '-', cs = new Map(); l.forEach(c => { const d = dono(c); if (d) cs.set(d.id, d); }); S.equipe.filter(p => p.papel === 'consultor').forEach(p => cs.has(p.id) || cs.set(p.id, p));
  const ls = S.sdrs.filter(p => p.ativo || l.some(c => de(c) === p.id)).concat(l.some(c => de(c) === '-') ? [{ id: '-', nome: 'SDR sem cadastro em Pagar' }] : []), con = [...cs.values()].sort((a, b) => a.nome.localeCompare(b.nome)), n = f => l.filter(f).length, cel = (v, f = '') => `<td class="${v ? f : 'zero'}">${v}</td>`;
  k.innerHTML = ls.length ? `<section class="vidro bl todo tsdr"><h2>Para quem foram os clientes</h2><div class="rola"><table><thead><tr><th scope="col">SDR</th><th scope="col">Com o SDR</th>${con.map(p => `<th scope="col"><span class="com">${foto(p)}${esc(prim(p.nome))}</span></th>`).join('')}<th scope="col">Na Carteira</th></tr></thead><tbody>${ls.map(p => `<tr><th scope="row"><span class="com">${foto(p)}${esc(p.nome)}</span></th>${cel(n(c => de(c) === p.id && !dono(c) && aberto(c)))}${con.map(q => cel(n(c => de(c) === p.id && dono(c) && dono(c).id === q.id))).join('')}${cel(n(c => de(c) === p.id && c.etapa === 'ganho'))}</tr>`).join('')}</tbody><tfoot><tr><th scope="row">Total</th>${cel(n(c => !dono(c) && aberto(c)))}${con.map(q => cel(n(c => dono(c) && dono(c).id === q.id))).join('')}${cel(n(c => c.etapa === 'ganho'))}</tr></tfoot></table></div></section>` : vazio('share', 'Nenhum SDR cadastrado', 'O Master inclui em Pagar, Regras.');
}
const daAba = () => fazeres().flatMap(g => g.l);
function cabeca() {
  const e = $('#cab'); if (!e) return; const a = filtrados().filter(aberto), cart = carteira(), n = S.aba === 'fazer' ? daAba().length : 0, soma = l => din(l.reduce((t, c) => t + valor(c), 0));
  const t = { fazer: 'A cumprir', clientes: 'Funil', carteira: 'Carteira', declinados: 'Declinados', enviados: S.eu.papel === 'sdr' ? 'Enviados' : 'SDRs', analitico: 'Analítico', listas: 'Listas', ligacoes: 'Ligações', acessos: 'Acessos' }[S.aba];
  const p = !S.carregou ? '' : S.aba === 'fazer' ? n ? plural(n, 'cliente pede', 'clientes pedem') + (vejoTudo() ? ' uma ação' : ' uma ação sua') : 'Nada pendente' : S.aba === 'clientes' ? `${plural(a.length, 'cliente', 'clientes')}, ${soma(a)} por mês` : S.aba === 'carteira' ? `${plural(cart.length, 'cliente', 'clientes')}, ${soma(cart)} por mês` : S.aba === 'declinados' ? `${plural(filtrados().filter(c => c.etapa === 'declinado').length, 'cliente', 'clientes')}, ${soma(filtrados().filter(c => c.etapa === 'declinado'))} por mês` : '';
  e.innerHTML = `<h1>${t}</h1>${p ? `<p>${p}</p>` : ''}`;
}
const carteira = () => filtrados().filter(c => c.etapa === 'ganho').concat(filtrados(S.antigos));
function gente() {
  const g = $('#gente'); if (!g) return; if (!vejoTudo() && !(lider() && QUADROS.includes(S.aba))) { g.hidden = true; return; }
  const ps = new Map(); S.lista.concat(S.aba === 'carteira' ? S.antigos : []).forEach(c => { const d = dono(c); if (d) ps.set(d.id, d); }); if (ps.size < 2 && !S.quem) { g.hidden = true; return; } g.hidden = false;
  g.innerHTML = `<button data-q="" aria-pressed="${!S.quem}" style="padding-left:13px">Todos</button>` + [...ps.values()].sort((a, b2) => a.nome.localeCompare(b2.nome)).map(p => `<button data-q="${esc(p.id)}" aria-pressed="${S.quem === p.id}">${foto(p)}${esc(prim(p.nome))}</button>`).join('');
}
const linha = (c, t, k) => `<button class="lin" data-id="${c.cliente_id}" data-e="${c.etapa}" data-k="${k}" aria-pressed="${c.cliente_id === S.sel}"><span class="ic" title="${ET[c.etapa].n}">${ic(ET[c.etapa].i, 22)}</span><span><strong>${MA(c.cliente.nome)}</strong><small>${esc(t)}</small></span>${dono(c) ? `<span class="quem" title="${esc(dono(c).nome)}">${foto(dono(c))}</span>` : '<span class="quem"></span>'}</button>`;
function rol(mover) {
  const r = $('#rol'); if (!r) return; const antes = new Map();
  if (mover && !calmo.matches) $$('.lin', r).forEach(e => antes.set(e.dataset.id, e.getBoundingClientRect().top));
  const foco = document.activeElement && document.activeElement.dataset && r.contains(document.activeElement) ? document.activeElement.dataset.id : null, y = r.scrollTop, gs = fazeres();
  r.innerHTML =
    gs.map(g => `<section class="gr ${g.k}"><h2><span class="sel">${ic(g.i, 17)}${g.t}</span><b>${g.l.length}</b></h2>${g.l.slice(0, 60).map(c => linha(c, g.txt(c), g.k)).join('')}</section>`).join('') || vazio('check', S.lista.length ? 'Tudo em dia' : 'Comece pelo primeiro cliente', S.lista.length ? 'Os outros clientes estão no Funil.' : 'Use Cadastrar cliente.');
  r.scrollTop = y; if (foco) { const e = r.querySelector(`[data-id="${foco}"]`); if (e) e.focus({ preventScroll: true }); }
  if (antes.size) $$('.lin', r).forEach(e => { const a = antes.get(e.dataset.id), d = a == null ? 0 : a - e.getBoundingClientRect().top; if (d && Math.abs(d) < 900) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.77,0,.175,1)' }); });
}
const vazio = (i, t, p = '') => `<div class="vazio"><span class="ic">${ic(i, 34)}</span><h2>${t}</h2>${p ? `<p>${p}</p>` : ''}</div>`;

/* ---------- espaço Clientes: todos os cartões em miniatura ---------- */
const nDocs = c => { const d = c.cliente.docs; return (d && d[0] && d[0].count) || 0; };
const semLigar = c => ['leads', 'sdr', 'ligacao', 'curto', 'longo'].includes(c.etapa);
const mini = c => { const v = valor(c), ab = aberto(c); return `<div class="mini" role="button" tabindex="0" data-id="${c.cliente_id}" data-e="${c.etapa || 'ganho'}" aria-pressed="${c.cliente_id === S.sel && !!S.gav}" ${ab && (vendo() || souAdm() || semLigar(c)) ? 'draggable="true"' : ''}><span class="to"><span class="lg"></span><span class="cod">${esc(c.cliente.codigo)}</span>${ab ? `<button class="rel ${atrasado(c) ? 'atras' : hoje(c.retorno_em) ? 'hoje' : c.retorno_em ? 'tem' : ''}" data-rel="${c.cliente_id}" aria-label="${c.retorno_em ? 'Remarcar o retorno' : 'Marcar um retorno'}" title="${c.retorno_em ? 'Retorno: ' + quando(c.retorno_em) : 'Marcar um retorno'}">${ic('clock', 17)}</button>` : ''}</span><strong>${MA(c.cliente.nome)}</strong><small>${MA(c.cliente.contato || 'Sem contato')}</small>${v ? `<b class="vl">${din(v)}</b>` : ''}<span class="pe">${dono(c) ? foto(dono(c)) : `<span class="ini" title="Sem consultor">${ic('person', 14)}</span>`}${sdrDe(c) ? `<span class="sdrm" title="Veio pelo SDR ${esc(sdrDe(c).nome)}">${foto(sdrDe(c))}</span>` : ''}${c.etapa && c.etapa !== 'ganho' ? chip(c, 1) : ''}${nDocs(c) ? `<span class="dc" title="${plural(nDocs(c), 'documento', 'documentos')}">${ic('clip', 15)}${nDocs(c)}</span>` : ''}</span></div>`; };
const COLS = ['novos', 'ligacao', 'curto', 'longo', 'followup', 'negociacao', 'documentacao', 'emissao', 'implantacao'], daCol = (c, k) => k === 'novos' ? (S.nv ? c.etapa === S.nv : ['leads', 'sdr'].includes(c.etapa)) : c.etapa === k;
function quadro() {
  const q = $('#quadro'); if (!q) return; const f = filtrados(), y = q.scrollTop, x0 = q.scrollLeft, cols = {}, soma = l => din(l.reduce((t, c) => t + valor(c), 0)); $$('.col .cs2', q).forEach(x => cols[x.parentNode.dataset.col] = x.scrollTop); q.className = S.aba === 'clientes' ? 'quadro' : 'quadro grade';
  if (S.aba !== 'clientes') { const tp = S.aba === 'carteira', l = tp ? carteira().sort((a, b) => a.cliente.nome.localeCompare(b.cliente.nome)) : f.filter(c => c.etapa === 'declinado').sort((a, b) => Date.parse(b.fechado_em) - Date.parse(a.fechado_em)); q.innerHTML = l.slice(0, 600).map(mini).join('') || vazio(S.q ? 'search' : 'user', S.q ? 'Nenhum cliente com essa busca' : tp ? 'Nenhum cliente na carteira ainda' : 'Ninguém declinou'); q.scrollTop = y; return; }
  const ab = f.filter(aberto), ord = (a, b) => (atrasado(b) - atrasado(a)) || (Date.parse(a.retorno_em) || 9e15) - (Date.parse(b.retorno_em) || 9e15) || Date.parse(a.etapa_em) - Date.parse(b.etapa_em);
  q.innerHTML = COLS.filter(k => S.eu.papel !== 'sdr' || S.eu.master || grau(k) < 3 && k !== 'followup' || ab.some(c => daCol(c, k))).map(k => {
    const l = ab.filter(c => daCol(c, k)).sort(ord), nv = k === 'novos', e = nv ? S.nv || 'leads' : k, t = `${ic(nv && !S.nv ? 'userplus' : ET[e].i, 18)}<span>${nv ? S.nv ? ET[S.nv].n : 'Novos' : ET[k].n}</span>`;
    return `<section class="col" data-col="${k}"><h2 data-e="${e}">${nv ? `<button data-nv="1" aria-haspopup="menu" title="Escolher Leads ou SDR">${t}${ic('baixo', 17)}</button>` : `<span class="li1" ${ET[k].s ? `title="Retornos em ${ET[k].s}"` : ''}>${t}</span>`}<em>${soma(l)}<b>${l.length}</b></em></h2><div class="cs2">${l.map(mini).join('')}</div></section>`; }).join('');
  for (const k in cols) { const x = q.querySelector(`[data-col=${k}] .cs2`); if (x) x.scrollTop = cols[k]; } q.scrollLeft = x0;
}
/* ---------- menus que abrem no lugar do clique: Novos e o relógio do cartão ---------- */
function fecharPop() { const p = $('#pop'); if (p) { const d = p._de; p.remove(); if (d && d.isConnected && p.contains(document.activeElement)) d.focus(); } }
function abrirPop(html, de, f) {
  fecharPop(); const p = document.createElement('div'); p.id = 'pop'; p._de = de; p.innerHTML = html; document.body.append(p);
  const r = de.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight, x = Math.max(LARG + 8, Math.min(r.right - w, innerWidth - w - 12)), cima = r.bottom + 8 + h > innerHeight && r.top - 8 - h > 0; p.style.left = x + 'px'; p.style.top = (cima ? r.top - 8 - h : Math.max(8, Math.min(r.bottom + 8, innerHeight - h - 8))) + 'px'; p.style.transformOrigin = `${r.left + r.width / 2 - x}px ${cima ? 'bottom' : 'top'}`;
  p.onclick = e => { e.stopPropagation(); const b = e.target.closest('button'); if (b) f(b, p); }; const b = $('button', p); b && b.focus({ preventScroll: true });
}
function menuNovos(de) {
  const n = k => filtrados().filter(c => k ? c.etapa === k : ['leads', 'sdr'].includes(c.etapa)).length;
  abrirPop(`<div class="mn" role="menu">${[['', 'Todos os novos', 'userplus'], ['leads', 'Leads', 'inbox'], ['sdr', 'SDR', 'userplus']].map(([k, t, i]) => `<button role="menuitemradio" aria-checked="${S.nv === k}" data-k="${k}">${ic(i, 18)}${t}<b>${n(k)}</b></button>`).join('')}</div>`, de, b => { S.nv = b.dataset.k; fecharPop(); quadro(); });
}
/* marcar ou remarcar em um clique. "para" vem quando o cartão foi arrastado para Retorno */
function popRetorno(id, de, para) {
  const c = achar(id); if (!c) return; const ops = QUANDO().filter(([, d]) => !para || (para === 'longo') === (Math.round((dia0(d) - dia0(new Date())) / 864e5) > 30));
  abrirPop(`<div class="pr"><h3>${c.retorno_em ? 'Remarcar retorno' : 'Marcar retorno'}</h3><p>${MA(c.cliente.nome)}${c.retorno_em ? '<br>Hoje está: ' + esc(quando(c.retorno_em)) : ''}</p>${ops.map(([t, d]) => `<button data-em="${d.toISOString()}">${ic('cal', 17)}${t}</button>`).join('')}<label>Outra data<input class="in" type="datetime-local" min="${paraCampo(new Date())}" value="${paraCampo(para === 'longo' ? util(32) : util(1))}"></label><button class="ok" data-em="campo">${ic('check', 17)}Marcar nesta data</button>${c.retorno_em && !para ? `<div class="dois2"><button data-f="1">${ic('check', 17)}Já retornei</button><button data-t="1">${ic('x', 17)}Tirar</button></div>` : ''}</div>`, de, async (b, p) => {
    let r; if (b.dataset.em) { const d = new Date(b.dataset.em === 'campo' ? $('input', p).value : b.dataset.em); if (isNaN(d) || d < new Date()) return avisar('Escolha um dia e uma hora no futuro.', { mal: true }); const q = quando(d.toISOString()); fecharPop(); r = para && grau(c.etapa) >= 3 ? await fazer(() => tpSys.rdFase(id, 'retorno', d.toISOString()), { t: 'Retorno marcado: ' + q.toLowerCase() + '.', i: 'cal' }) : await fazer(() => tpSys.rdRetorno(id, d.toISOString(), (c.retorno_em ? 'Retorno remarcado: ' : 'Retorno marcado: ') + q.toLowerCase()), { t: 'Retorno marcado: ' + q.toLowerCase() + '.', i: 'cal' }); }
    else { fecharPop(); r = await fazer(() => tpSys.rdRetorno(id, null, b.dataset.f ? 'Retorno feito' : null), { t: b.dataset.f ? 'Retorno feito.' : 'Retorno tirado.', i: 'check' }); }
    if (r) { await carregar(); atualizar(); if ($('#ficha') && S.sel === id) ficha(); } });
}
function gaveta(id) { S.sel = id; S.gav = true; S.modo = ''; const g = $('#gav'); if (!g) return; g.hidden = false; $$('.mini').forEach(m => m.setAttribute('aria-pressed', m.dataset.id === id)); ficha(); }
function fecharGav() { S.gav = false; const g = $('#gav'); if (g) g.hidden = true; $$('.mini').forEach(m => m.setAttribute('aria-pressed', false)); }

/* ---------- cartão ---------- */
function ficha() {
  const f = $('#ficha'); if (!f) return; const c = achar(S.sel);
  if (!c) { f.dataset.id = ''; f.innerHTML = QUADROS.includes(S.aba) ? '' : `<div class="vidro vazio"><span class="ic">${ic('cards', 34)}</span><h2>Escolha um cliente</h2></div>`; if (QUADROS.includes(S.aba)) fecharGav(); return; }
  if (f.dataset.id !== c.cliente_id || !$('.cartao', f)) { f.innerHTML = '<div></div><div id="resto" style="display:contents"></div>'; f.scrollTop = 0; f.dataset.id = c.cliente_id; S.modo = ''; }
  TP.cartao(f.firstElementChild, c); trilha(c);
  resto(c); historico(c.cliente_id); documentos(c.cliente_id); telHistorico(c.cliente_id);
}
/* a trilha do cartão é o controle: clicar numa etapa leva o cartão para ela */
const faseDe = e => ['curto', 'longo'].includes(e) ? 'retorno' : e;
/* a venda volta da Carteira só enquanto o boleto não foi comprovado; depois, só o Master, e nunca depois de paga */
const posso = c => souAdm() || (vendo() && !!dono(c) && dono(c).id === S.eu.id);
const volta = c => { const v = S.vd[c.cliente_id]; return !v || (!v.fechada && (!v.boleto || S.eu.master)); };
const possoIr = (c, e) => { if (e === 'novos') e = 'leads'; const g = grau(e); return !!c.etapa && mexo(c) && c.etapa !== 'declinado' && c.etapa !== e && (e === 'ganho' ? c.etapa === 'implantacao' && !!dono(c) && posso(c) : c.etapa === 'ganho' ? e === 'implantacao' && posso(c) && volta(c) : g < 3 || (!!dono(c) && (vendo() || (souAdm() && grau(c.etapa) > 3)))); };
function trilha(c) { $$('#ficha .trilho [data-no]').forEach((x, i) => { const e = x.dataset.no, v = no(c.etapa) !== i && possoIr(c, e); x.classList.toggle('clica', v); v ? x.setAttribute('role', 'button') : x.removeAttribute('role'); x.tabIndex = v ? 0 : -1; x.setAttribute('aria-label', (v ? 'Levar para ' : '') + TRIN[i]); if (v) x.title = 'Levar para ' + TRIN[i]; }); }
/* depois da Negociação a ordem importa: pular pede motivo */
const puladas = (c, e) => ['documentacao', 'emissao', 'implantacao'].filter(x => grau(x) > grau(c.etapa) && grau(x) < grau(e));
async function levar(c, e, de) {
  if (e === 'novos') e = S.nv || (c.sdr_id ? 'sdr' : 'leads');
  if (!possoIr(c, e)) return avisar(!dono(c) && grau(e) > 2 ? 'Escolha o consultor antes.' : e === 'ganho' ? c.etapa === 'implantacao' ? 'Só o consultor do cliente ou a Administração concluem a venda.' : 'Para a Carteira, o cliente precisa passar pela Implantação.' : c.etapa === 'ganho' ? (e === 'implantacao' ? 'O boleto já foi comprovado. Só o Master desfaz.' : 'Da Carteira, o cliente só volta para a Implantação.') : 'Só o Comercial leva o cartão para esta etapa.', { mal: true });
  if (['curto', 'longo'].includes(e)) return popRetorno(c.cliente_id, de || $(`.mini[data-id="${c.cliente_id}"]`) || $('#ficha'), e);
  if (e === 'ganho') return formVenda(c);
  if (puladas(c, e).length) { S.sel = c.cliente_id; if (QUADROS.includes(S.aba) && !S.gav) gaveta(c.cliente_id); S.modo = 'pular:' + e; S.pm = ''; S.pmd = ''; ficha(); return topo(); }
  return mudar(c, e);
}
const topo = () => $('#ficha') && $('#ficha').scrollTo({ top: 0, behavior: calmo.matches ? 'auto' : 'smooth' });
async function mudar(c, e, m, d) {
  const id = c.cliente_id, era = c.etapa, dt = c.retorno_em, nome = mai(c.cliente.nome), volta = !puladas({ etapa: e }, era).length && !(era === 'ganho'); S.modo = '';
  const desf = async () => { const x = achar(id), f = faseDe(era); if (x && await fazer(() => f === 'retorno' && !(Date.parse(dt) > Date.now()) ? tpSys.rdFase(id, 'ligacao') : tpSys.rdFase(id, f, dt && Date.parse(dt) > Date.now() ? dt : null), { t: 'Desfeito.', i: 'undo' })) { await carregar(); atualizar(); } };
  const r = await fazer(() => tpSys.rdFase(id, faseDe(e), null, m, d), { t: nome + (e === 'ganho' ? ' entrou na Carteira.' : ' foi para ' + ET[e].n + (e === 'implantacao' ? '. A ADM recebeu o pedido.' : '.')), i: ET[e].i, ...(volta ? { rot: 'Desfazer', acao: desf } : {}) });
  if (r) await carregar(); atualizar(); ficha(); return r;
}
function passo(c) {
  const b = (a, t, i, k = '') => `<button class="b ${k}" data-a="${a}">${ic(i, 19)}${t}</button>`, dec = b('declinar', 'Declinar', 'x', 's'), tile = (a, t, p, i, k) => `<button class="tile ${k}" data-a="${a}">${ic(i, 22)}<span>${t}<small>${p}</small></span></button>`;
  if (S.modo === 'declinar') return ['Por que declinou?', 'O motivo aparece no Analítico.', MOTIVOS.map(([m, i]) => b('motivo:' + m, m, i)).join('') + b('voltar', 'Voltar', 'left', 's')];
  if (S.modo === 'trocar') {
    const q = S.equipe.filter(p => ['consultor', 'gestor'].includes(p.papel) && atende(p)), n = id => S.lista.filter(x => dono(x) && dono(x).id === id && (lider() ? deSdr(x) : aberto(x))).length;
    return [dono(c) ? 'Passar para quem?' : 'Quem vai atender?', dono(c) ? 'O histórico vai junto.' : '', '', `<div class="eqs">${q.map(p => `<button data-a="dar:${esc(p.id)}" ${dono(c) && dono(c).id === p.id ? 'disabled' : ''}>${foto(p)}<span>${esc(prim(p.nome))}<small>${S.eu.papel === 'sdr' ? 'Consultor' : plural(n(p.id), 'cliente', 'clientes') + (lider() ? ' de SDR' : '')}</small></span></button>`).join('') || '<p>Nenhum consultor com acesso ainda.</p>'}</div><div class="bt">${S.modo ? b('voltar', 'Voltar', 'left', 's') : dec}</div>`];
  }
  if (S.modo === 'devolver') return ['Por que está devolvendo?', 'O cliente volta para o SDR, que escolhe outro consultor.', '', `<div class="passos">${DEVOLVE.map(([m, i]) => `<button data-a="dm:${m}" aria-pressed="${S.pm === m}">${ic(i, 18)}${m}</button>`).join('')}</div><input class="in" id="pmd" maxlength="150" style="margin-top:10px" placeholder="Conte em poucas palavras (opcional)" aria-label="Detalhe do motivo" value="${esc(S.pmd)}"><div class="bt">${b('devolver2', 'Devolver ao SDR', 'undo', 'p')}${b('voltar', 'Voltar', 'left', 's')}</div>`];
  if (S.modo === 'reativar') return ['Com qual SDR?', 'O bônus passa a ser só de quem reativar.', '', `<div class="eqs">${S.sdrs.filter(p => p.ativo).map(p => `<button data-a="rea:${esc(p.id)}">${foto(p)}<span>${esc(prim(p.nome))}</span></button>`).join('')}</div><div class="bt">${b('voltar', 'Voltar', 'left', 's')}</div>`];
  if (c.etapa && !mexo(c)) return c.etapa === 'declinado' ? ['Cliente declinado', 'Ele pode voltar com outro SDR.', b('reativar', 'Reativar com outro SDR', 'undo', 'p')] : [ET[c.etapa].n, 'Você acompanha. Quem atende é ' + prim(dono(c).nome) + '.', c.etapa === 'ganho' ? '' : b('trocar', 'Trocar consultor', 'swap')];
  if (S.modo.startsWith('quando')) return ['Retornar quando?', '', '', `<div class="quando">${QUANDO().map(([t, d]) => `<button class="b" data-a="em:${d.toISOString()}">${ic('cal', 18)}${t}</button>`).join('')}<input class="in" type="datetime-local" id="emq" min="${paraCampo(new Date())}" value="${paraCampo(S.modo.includes('longo') ? util(32) : util(1))}" aria-label="Outra data"><button class="b p" data-a="emq">Marcar</button>${b('voltar', 'Voltar', 'left', 's')}</div>`];
  if (S.modo.startsWith('pular:')) { const e = S.modo.slice(6); return ['Por que pular ' + esc(puladas(c, e).map(x => ET[x].n).join(', ').replace(/, ([^,]*)$/, ' e $1')) + '?', 'O motivo fica no histórico.', '', `<div class="passos">${TP.PULOS.map(([m, i]) => `<button data-a="pm:${m}" aria-pressed="${S.pm === m}">${ic(i, 18)}${m}</button>`).join('')}</div><input class="in" id="pmd" maxlength="300" style="margin-top:10px" placeholder="Conte em poucas palavras" aria-label="Detalhe do motivo" value="${esc(S.pmd)}"><div class="bt">${b('pular2', 'Levar para ' + ET[e].n, 'check', 'p')}${b('voltar', 'Voltar', 'left', 's')}</div>`]; }
  if (!c.etapa) return null;
  const mail = m => b('email:' + m, 'Escrever ' + TP.passo(m).n, 'mail');
  if (c.etapa === 'ganho') return ['Cliente da Carteira', '', mail('repasse') + (possoIr(c, 'implantacao') ? b('et:implantacao', 'Voltar para Implantação', 'undo', 's') : '')];
  if (c.etapa === 'declinado') return ['Reabrir este cliente?', 'Ele volta com o mesmo código e o histórico.', b('reabrir', 'Reabrir', 'undo', 'p') + (envio(c) && S.eu.papel !== 'sdr' && deSdr(c) ? b('reativar', 'Reativar com outro SDR', 'userplus') : '')];
  if (semLigar(c)) return ['Como foi a ligação?', '', '', `<div class="tiles">${dono(c) && vendo() ? tile('et:negociacao', 'Falei com ele', 'Vai para Negociação', 'check', 've') : envio(c) ? tile('trocar', S.eu.papel === 'sdr' ? 'Enviar ao consultor' : 'Escolher consultor', 'Quem vai atender', 'share', 've') : tile('et:ligacao', 'Vou ligar', 'Vai para Ligação', 'phone', 've')}${tile('nao', 'Não atendeu', 'Tentar amanhã, 10:00', 'phone', 'am')}${tile('quando:Retorno marcado', 'Retorno curto', 'Até 30 dias', 'clock', 'ro')}${tile('quando:Retorno a longo prazo', 'Retorno longo', 'Mais de 30 dias', 'cal', 'vi')}</div><div class="bt">${mail('primeiro')}${dec}</div>`];
  const g = grau(c.etapa), px = { followup: 'negociacao', negociacao: 'documentacao', documentacao: 'emissao', emissao: 'implantacao', implantacao: 'ganho' }[c.etapa], pode = possoIr(c, px);
  return [ET[c.etapa].f, c.etapa === 'implantacao' ? pode ? 'Implantou? Conclua a venda para ela contar.' : 'O consultor do cliente ou a Administração concluem.' : !pode ? 'O Comercial cuida desta etapa.' : '', (pode ? b('et:' + px, c.etapa === 'followup' ? 'Voltou a responder' : px === 'ganho' ? 'Concluir venda' : 'Levar para ' + ET[px].n, ET[px].i, 'p') : '') + (c.etapa === 'negociacao' && pode ? b('et:followup', 'Parou de responder', 'undo') : '') + mail(TP.sug(c)) + (vendo() || (g === 6 && souAdm()) ? dec : '')];
}
/* retorno é opcional: marcar, dar como feito ou tirar */
const blocoRet = c => !aberto(c) || S.modo || !mexo(c) ? '' : c.retorno_em ? `<div class="reto ${atrasado(c) ? 'atras' : hoje(c.retorno_em) ? 'hoje' : ''}">${ic(atrasado(c) ? 'alert' : 'cal')}<span>Retorno<b>${quando(c.retorno_em)}</b></span><button data-a="feito">${ic('check', 17)}Feito</button><button data-a="quando:Retorno remarcado">Remarcar</button><button data-a="tirar" aria-label="Tirar o retorno" title="Tirar o retorno">${ic('x', 17)}</button></div>` : semLigar(c) ? '' : `<button class="reto vaz" data-a="quando:Retorno marcado">${ic('cal')}<span>Marcar um retorno</span></button>`;
const blocoCon = c => { const t = (c.cliente.telefone || '').replace(/\D/g, ''); return `<div class="cont">${t && t.length >= 10 && Telefone.ativo ? `<button class="tligar" data-a="ligar">${ic('phone', 18)}Ligar</button>` : ''}${t ? `<button data-a="copia:telefone">${ic('phone', 18)}${esc(c.cliente.telefone)}</button>${t.length >= 10 ? `<button data-a="zap">${ic('chat', 18)}WhatsApp</button>` : ''}` : ''}${c.cliente.email ? `<button data-a="copia:email">${ic('mail', 18)}<span>${esc(c.cliente.email)}</span></button>` : ''}<button data-a="registrar">${ic('note', 18)}Registrar ligação</button></div>`; };
const camposPassa = d => `<div class="dois">${PASSA.slice(0, 2).map(([k, l, , ph]) => campo(k, l, d[k], `maxlength="200" placeholder="${ph}"`)).join('')}</div><label class="campo"><span>${PASSA[2][1]}</span><textarea class="in" name="adicional" maxlength="1500" rows="3" placeholder="${PASSA[2][3]}">${esc(d.adicional)}</textarea></label>`;
const blocoPassa = c => {
  if (!c.etapa || !mexo(c)) return ''; const d = c.dados, tem = PASSA.filter(([k]) => d[k]);
  if (S.modo === 'passa') return `<section class="vidro bl"><h2>Informações para o consultor</h2><p class="aj">Preencha só o que souber.</p><form id="fPassa" class="emmai" novalidate>${camposPassa(d)}<div class="bt"><button class="b p">${ic('check', 18)}Salvar</button><button type="button" class="b s" data-a="voltar">Voltar</button></div></form></section>`;
  if (S.modo) return ''; if (!tem.length) return aberto(c) ? `<button class="reto vaz" data-a="passa">${ic('user')}<span>Passar idades, dependentes e informações</span></button>` : '';
  return `<section class="vidro bl passa"><header><h2>Informações para o consultor</h2><button class="b s" data-a="passa">${ic('pen', 18)}Editar</button></header><dl class="dados">${tem.map(([k, l, i]) => `<div class="${k}"><i>${ic(i)}</i><div style="display:block"><dt>${l}</dt><dd>${MA(d[k])}</dd></div></div>`).join('')}</dl></section>`;
};
/* de qual SDR o cliente veio: vale para a bonificação. Depois de escolhido, só o gestor ou o Master troca */
const sdrDe = c => c.sdr_pessoa && S.sdrs.find(p => p.id === c.sdr_pessoa), ops = (v, vz) => `<option value="">${vz}</option>` + S.sdrs.filter(p => p.ativo || p.id === v).map(p => `<option value="${esc(p.id)}" ${p.id === v ? 'selected' : ''}>${esc(p.nome)}</option>`).join('');
const blocoSdr = c => { if (!c.etapa || S.modo || !S.sdrs.length) return ''; const p = sdrDe(c), muda = c.etapa === 'ganho' ? S.eu.master && !(S.vd[c.cliente_id] || {}).fechada : p ? distribuo() || lider() : mexo(c) && (aberto(c) || distribuo()); if (!p && !muda) return ''; return `<div class="reto sdrq">${p ? foto(p) : ic('userplus')}<span>${p ? 'Veio pelo SDR' : 'Veio por um SDR?'}${p && !muda ? `<b>${MA(p.nome)}</b>` : ''}</span>${muda ? `<select class="in" id="qualSdr" aria-label="SDR que trouxe o cliente">${ops(c.sdr_pessoa, p ? 'Tirar o SDR' : 'Escolher')}</select>` : ''}</div>`; };
/* o mesmo quadro de arquivos no RD e na Administração */
const quadroDocs = () => `<section class="vidro bl solta" id="dz"><header><h2>Documentos</h2><button class="b s" id="baixaT" hidden>${ic('desce', 18)}Baixar tudo</button><label class="b s">${ic('plus', 18)}Adicionar<input type="file" id="arq" multiple hidden accept="${EXT.map(x => '.' + x).join(',')}"></label></header><ul class="docs" id="docs"></ul></section>`;
const DEVOLVE = [['Estou sem agenda', 'cal'], ['Estou de férias', 'clock'], ['Fora do meu atendimento', 'share'], ['Cliente repetido', 'cards'], ['Outro', 'note']];
/* 2 dias úteis para devolver. A base confere de novo, com os feriados */
const podeDevolver = c => { if (!c.sdr_id || c.sdr_id === S.eu.id || !dono(c) || dono(c).id !== S.eu.id || !aberto(c) || grau(c.etapa) > 3 || !c.dist_em) return false; return PAG.uteis(PAG.dataSP(c.dist_em), PAG.dataSP(Date.now()), []) <= 3; };
function resto(c) {
  const ps = passo(c), [t, aj, bt, ex] = ps || [], d = c.dados, pr = d.proposta || {}, ops = d.opcoes && d.opcoes.length ? d.opcoes : pr.op || pr.pl ? [pr] : [], esta = o => o.op === pr.op && (o.pl || '') === (pr.pl || ''), vis = CAMPOS.map(([k, l, i]) => `<div><i>${ic(i)}</i><div style="display:block"><dt>${l}</dt><dd class="${c.dados[k] ? '' : 'nd'}">${c.dados[k] ? MA(c.dados[k]) : 'A perguntar'}</dd></div></div>`).join('');
  const op = OPC.filter(([k]) => c.dados.opc && c.dados.opc[k] != null), re = $('#resto');
  re.innerHTML = blocoVenda(c) + (ps ? `<section class="vidro bl"><h2>${t}</h2>${aj ? `<p class="aj">${aj}</p>` : ''}${bt ? `<div class="bt">${bt}</div>` : ''}${ex || ''}</section>` : '') + blocoRet(c) + blocoSdr(c) + blocoPassa(c) + blocoCon(c) +
    (ops.length ? `<section class="vidro bl"><h2>${ops.length > 1 ? 'Qual opção o cliente prefere?' : 'Plano proposto'}</h2><div class="ops">${ops.map((o, i) => `<button data-a="prop:${i}" aria-pressed="${esta(o)}" ${ops.length > 1 && vendo() && aberto(c) && mexo(c) ? '' : 'disabled'}>${ic(esta(o) ? 'check' : 'shield')}<span>${MA([o.op, o.pl].filter(Boolean).join(', ') || 'A definir')}<small>${esc([o.ac, o.co].filter(Boolean).join(', '))}</small></span><b>${o.vl ? 'R$ ' + esc(o.vl) : ''}</b></button>`).join('')}</div></section>` : '') +
    (mexo(c) ? quadroDocs() : '') +
    (c.etapa ? `<section class="vidro bl"><header><h2>O que pesa na negociação</h2>${mexo(c) ? `<button class="b s" data-a="editar">${ic('pen', 18)}Editar</button>` : ''}</header><dl class="dados">${vis}</dl>${op.length ? `<div class="opcs">${op.map(([k, l, i]) => `<p>${ic(i)}<span><b>${l}</b>${c.dados.opc[k] ? ': ' + MA(c.dados.opc[k]) : ''}</span></p>`).join('')}</div>` : ''}</section>` : '') + `
    <section class="vidro bl"><header><h2>Anotações</h2><button class="b s" data-a="vida">${ic('hist', 18)}Vida do cliente</button></header><form class="nota" id="fNota"><input class="in mai" name="t" maxlength="1000" placeholder="Escrever uma anotação" aria-label="Escrever uma anotação"><button class="b" aria-label="Salvar anotação">${ic('plus')}</button></form><div class="hz" role="tablist">${[['notas', 'Anotações'], ['tudo', 'Histórico']].map(([x, n]) => `<button role="tab" data-a="hz:${x}" aria-selected="${S.hz === x}">${n}</button>`).join('')}</div><ul class="tligs" id="tligs"></ul><ul class="hist" id="hist"></ul></section>` +
    (podeDevolver(c) && !S.modo ? `<div class="bt" style="margin:0 4px"><button class="b s" data-a="devolver">${ic('undo', 18)}Devolver ao SDR</button></div>` : '') +
    ((distribuo() && aberto(c) && dono(c)) || S.eu.master ? `<div class="bt" style="margin:0 4px">${distribuo() && aberto(c) && dono(c) ? `<button class="b s" data-a="trocar">${ic('swap', 18)}Trocar consultor</button>` : ''}${S.eu.master && c.etapa && c.etapa !== 'ganho' ? `<button class="b s" data-a="excluir">${ic('trash', 18)}Excluir cliente</button>` : ''}</div>` : '');
  desenharHist(c.cliente_id); desenharDocs(c.cliente_id); telDesenharHist(c.cliente_id); if ($('#arq')) $('#arq').onchange = ev => { enviarDocs(c.cliente_id, [...ev.target.files]); ev.target.value = ''; };
  const qs = $('#qualSdr'); if (qs) qs.onchange = async () => { const p = S.sdrs.find(z => z.id === qs.value); if (await fazer(() => tpSys.rdSdr(c.cliente_id, qs.value || null), { t: p ? 'Cliente ligado ao SDR ' + p.nome + '.' : 'SDR retirado do cliente.', i: 'userplus' })) { await carregar(); atualizar(); } ficha(); };
  const ab = $('#arqB'); if (ab) ab.onchange = () => { enviarBoleto(c, ab.files[0]); ab.value = ''; }; const fp = $('#fPassa'); if (fp) { fp.idades.focus(); fp.onsubmit = async ev => { ev.preventDefault(); const v = Object.fromEntries(PASSA.map(([k]) => [k, fp[k].value.trim()])); if (await fazer(() => tpSys.rdSalvar(c.cliente_id, v), { t: 'Informações salvas no cliente.' })) { S.modo = ''; await carregar(); atualizar(); ficha(); } }; }
  $('#fNota').onsubmit = async ev => { ev.preventDefault(); const i = ev.target.t, v = i.value.trim(); if (!v) return; if (await fazer(() => tpSys.nota(c.cliente_id, v))) { i.value = ''; historico(c.cliente_id, true); } };
}
const iconeEv = x => ({ envio: 'mail', ligacao: 'phone', nota: 'note', pulo: 'skip', cadastro: 'userplus', tarefa: 'task', documento: 'clip' }[x.tipo]) || (/^Declinou/.test(x.descricao) ? 'x' : /^Entregue/.test(x.descricao) ? 'share' : /assinado/.test(x.descricao) ? 'trophy' : 'rd');
const ANTIGAS = /^Etapa: /;
const ehNota = x => ['nota', 'ligacao'].includes(x.tipo);
const linhaEv = x => `<li><i>${ic(iconeEv(x), 18)}</i><div><p>${x.tipo === 'envio' ? 'E-MAIL: ' : ''}${MA(x.descricao)}</p><small>${x.autor ? esc(prim(x.autor.nome)) + ', ' : ''}${quando(x.created_at).toLowerCase()}</small></div></li>`;
function desenharHist(id) { const u = $('#hist'), l = S.hist[id]; if (!u) return; u.innerHTML = !l ? '<li class="mute">Carregando</li>' : l.filter(x => !ANTIGAS.test(x.descricao) && (S.hz === 'tudo' || ehNota(x))).slice(0, 40).map(linhaEv).join('') || `<li class="mute">${S.hz === 'tudo' ? 'Nada ainda.' : 'Nenhuma anotação ainda.'}</li>`; }
async function historico(id) { const r = await tpSys.rdEventos(id); if (r && r.dados) { S.hist[id] = r.dados; if (S.sel === id) desenharHist(id); } }
/* a vida inteira do cliente na TP, mês a mês, com busca e filtro */
async function vida(id, nome) {
  const F = [['tudo', 'Tudo', 'hist', () => true], ['notas', 'Anotações', 'note', ehNota], ['etapa', 'Etapas', 'rd', x => ['etapa', 'pulo', 'cadastro'].includes(x.tipo)], ['envio', 'E-mails', 'mail', x => x.tipo === 'envio'], ['documento', 'Documentos', 'clip', x => x.tipo === 'documento']]; let f = 'tudo', l = null;
  const el = abrirLado(`<div class="vida" role="dialog" aria-label="Vida do cliente"><header><div><h2>Vida do cliente</h2><p>${MA(nome)}</p></div><button class="b s" data-fecha aria-label="Fechar">${ic('x')}</button></header><label class="busca gr">${ic('search', 20)}<input class="in" id="vq" type="search" placeholder="Buscar nas anotações e no histórico" aria-label="Buscar"></label><div class="marcar" id="vf"></div><div class="vl2" id="vl"><p class="mute">Carregando</p></div></div>`); $('#vq', el).focus();
  const des = () => { const a = $('#vl', el); if (!a) return; $('#vf', el).innerHTML = F.map(([k, n, i, g]) => `<button type="button" data-vf="${k}" aria-pressed="${f === k}">${ic(i, 17)}${n}${l ? ' ' + l.filter(g).length : ''}</button>`).join(''); if (!l) return; const q = mai($('#vq', el).value.trim()); let mes = ''; a.innerHTML = l.filter(F.find(x => x[0] === f)[3]).filter(x => !q || mai(x.descricao + ' ' + (x.autor ? x.autor.nome : '')).includes(q)).map(x => { const m = new Date(x.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', month: 'long', year: 'numeric' }), h = m !== mes ? `${mes ? '</ul>' : ''}<h3>${mai(m)}</h3><ul class="hist">` : ''; mes = m; return h + linhaEv(x); }).join('') + (mes ? '</ul>' : '') || '<p class="mute">Nada encontrado.</p>'; };
  el.onclick = e => { const b = e.target.closest('[data-vf]'); if (b) { f = b.dataset.vf; des(); } }; $('#vq', el).oninput = des; des();
  const r = await tpSys.rdEventos(id, true); l = r && r.dados ? r.dados.filter(x => !ANTIGAS.test(x.descricao)) : []; des();
}

/* ---------- documentos do cliente ---------- */
const EXT = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'heic', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt', 'zip', 'rar', 'odt', 'ods'], peso = n => n > 1048575 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
async function documentos(id) { const r = await tpSys.docLista(id); S.docs[id] = r && r.dados ? r.dados : { erro: (r && r.erro) || 'Não carregou.' }; if (idAberto() === id) desenharDocs(id); }
const idAberto = () => S.tela === 'adm' ? S.adm.cl && S.adm.cl.cliente.id : S.sel;
function desenharDocs(id) {
  const u = $('#docs'), l = S.docs[id], bt = $('#baixaT'); if (!u) return; if (bt) bt.hidden = !(l && l.length); if (l && l.erro) { u.innerHTML = `<li class="mute">${esc(l.erro)}</li>`; return; }
  u.innerHTML = (S.enviando || []).filter(x => x.id === id).map(x => `<li class="indo"><i>${ic('up', 18)}</i><span><b>${esc(x.nome)}</b><small>Enviando</small></span></li>`).join('') + (!l ? '<li class="mute">Carregando</li>' : l.map(d => `<li><button data-doc="${d.id}"><i class="${/^image/.test(d.tipo) ? 'img' : /pdf/.test(d.tipo) ? 'pdf' : /sheet|excel|csv/.test(d.tipo) ? 'xls' : ''}">${ic(/^image/.test(d.tipo) ? 'foto' : 'doc', 18)}</i><span><b>${esc(d.nome)}</b><small>${peso(d.tamanho)}, ${d.quem ? esc(prim(d.quem.nome)) + ', ' : ''}${quando(d.criado_em).toLowerCase()}</small></span></button><button class="tr bx" data-db="${d.id}" aria-label="Baixar ${esc(d.nome)}" title="Baixar">${ic('desce', 18)}</button>${d.enviado_por === S.eu.id || vejoTudo() ? `<button class="tr" data-dx="${d.id}" aria-label="Apagar ${esc(d.nome)}" title="Apagar">${ic('trash', 17)}</button>` : ''}</li>`).join('') || (S.enviando && S.enviando.length ? '' : `<li class="solte">${ic('clip', 20)}Arraste os arquivos para cá ou use Adicionar</li>`));
}
/* baixar cai na pasta Downloads; "Mostrar" abre a pasta com o arquivo marcado */
async function baixar(b, f, t) { if (b.disabled) return; b.disabled = true; b.classList.add('indo'); let r; try { r = await f(); } catch { r = { erro: 'Não baixou. Confira a internet.' }; } b.disabled = false; b.classList.remove('indo'); if (!r || r.erro) return avisar((r && r.erro) || 'Não baixou. Tente de novo.', { mal: true }); avisar(t + ' na pasta Downloads: ' + r.dados.nome, { i: 'desce', rot: 'Mostrar', acao: () => tpEco.mostrar(r.dados.k) }); }
const aceitos = fs => { if (fs.length > 30) avisar('Entram 30 arquivos por vez. Envie o resto depois.', { mal: true }); return fs.slice(0, 30).filter(f => { const x = (/\.([^.]+)$/.exec(f.name) || [0, ''])[1].toLowerCase(); if (!EXT.includes(x)) { avisar(f.name + ': este tipo de arquivo não entra.', { mal: true }); return false; } if (f.size > 20971520) { avisar(f.name + ' passa de 20 MB.', { mal: true }); return false; } return true; }); };
async function enviarDocs(id, fs) {
  const bons = aceitos(fs); if (!bons.length) return;
  S.enviando = (S.enviando || []).concat(bons.map(f => ({ id, nome: f.name, f }))); desenharDocs(id); let n = 0;
  for (const f of bons) { let r; try { r = await tpSys.docEnviar(id, f.name, new Uint8Array(await f.arrayBuffer())); } catch { r = { erro: 'não foi enviado. Confira a internet.' }; } S.enviando = S.enviando.filter(x => x.f !== f); if (r && r.erro) avisar(f.name + ': ' + r.erro, { mal: true }); else n++; await documentos(id); }
  if (n) { avisar(plural(n, 'documento guardado', 'documentos guardados') + '.', { i: 'clip' }); if (S.tela === 'rd') { historico(id); carregar().then(() => { abasRd(); quadro(); }); } }
}

async function agir(a) {
  const c = achar(S.sel); if (!c) return; const id = c.cliente_id, [k, v, ...x] = a.split(':');
  const feito = async (p, t, o = {}) => { S.modo = ''; const r = await fazer(p, { t, ...o }); if (r) { await carregar(); atualizar(); ficha(); } else ficha(); return r; };
  if (k === 'voltar') { S.modo = ''; return resto(c); }
  if (k === 'declinar' || k === 'trocar' || k === 'reativar' || k === 'devolver') { S.pm = S.pmd = ''; S.modo = k; resto(c); topo(); return; }
  if (k === 'passa') { S.modo = 'passa'; resto(c); const z = $('#fPassa'); return z && z.scrollIntoView({ block: 'center', behavior: calmo.matches ? 'auto' : 'smooth' }); }
  if (k === 'et') return levar(c, v);
  if (k === 'vida') return vida(id, c.cliente.nome);
  if (k === 'novovence') return mudarVence(c);
  if (k === 'verbol') return fazer(() => tpEco.abrirDoc(S.vd[id].doc));
  if (k === 'hz') { S.hz = v; $$('.hz button').forEach(z => z.setAttribute('aria-selected', z.dataset.a === a)); return desenharHist(id); }
  if (k === 'feito') return feito(() => tpSys.rdRetorno(id, null, 'Retorno feito'), 'Retorno feito.', { i: 'check' });
  if (k === 'tirar') return feito(() => tpSys.rdRetorno(id, null), 'Retorno tirado.', { i: 'cal' });
  if (k === 'copia') { await tpEco.copiar(c.cliente[v]); return avisar('Copiado.'); }
  if (k === 'zap') return tpEco.zap(c.cliente.telefone);
  if (k === 'ligar') return telLigar(c.cliente.telefone, c);
  if (k === 'registrar') return telRegistrar(c);
  if (k === 'dm') { S.pm = v; S.pmd = $('#pmd').value; resto(c); if (v === 'Outro') $('#pmd').focus(); return; }
  if (k === 'devolver2') { const m = S.pm, dt = $('#pmd').value.trim(); if (!m) return avisar('Escolha o motivo.', { mal: true }); if (m === 'Outro' && !dt) { $('#pmd').focus(); return avisar('Conte o motivo em poucas palavras.', { mal: true }); } return feito(() => tpSys.rdDevolver(id, m === 'Outro' ? dt : m + (dt ? ': ' + dt : '')), 'Devolvido ao SDR.', { i: 'undo' }); }
  if (k === 'rea') { const p = S.sdrs.find(q => q.id === v); return feito(() => tpSys.rdReativar(id, v), 'Cliente de volta com ' + prim(p.nome) + '.', { i: 'undo' }); }
  if (k === 'pm') { S.pm = v; S.pmd = $('#pmd').value; resto(c); if (v === 'Outro') $('#pmd').focus(); return; }
  if (k === 'pular2') { const e = S.modo.slice(6), m = S.pm, dt = $('#pmd').value.trim(); if (!m) return avisar('Escolha o motivo.', { mal: true }); if (m === 'Outro' && !dt) { $('#pmd').focus(); return avisar('Conte o motivo em poucas palavras.', { mal: true }); } return mudar(c, e, m, dt); }
  if (k === 'prop') { const o = (c.dados.opcoes || [])[v]; return o && feito(() => tpSys.rdSalvar(id, { proposta: o, valor: '' }), 'Os próximos e-mails saem com ' + (o.pl || o.op) + '.', { i: 'shield' }); }
  if (k === 'quando') { S.modo = 'quando:' + [v, ...x].join(':'); return resto(c); }
  if (k === 'em' || k === 'emq') { const d = k === 'em' ? new Date([v, ...x].join(':')) : new Date($('#emq').value), tx = S.modo.slice(7); if (isNaN(d)) return avisar('Escolha o dia e a hora.', { mal: true }); return feito(() => tpSys.rdRetorno(id, d.toISOString(), tx + ': ' + quando(d.toISOString()).toLowerCase()), 'Retorno marcado: ' + quando(d.toISOString()).toLowerCase() + '.', { i: 'cal' }); }
  if (k === 'nao') { const d = util(1); return feito(() => tpSys.rdRetorno(id, d.toISOString(), 'Ligação: não atendeu', 'ligacao'), 'Retorno marcado: ' + quando(d.toISOString()).toLowerCase() + '.', { i: 'cal', rot: 'Trocar', acao: () => { S.sel = id; S.modo = 'quando:Retorno remarcado'; atualizar(); ficha(); resto(achar(id)); } }); }
  if (k === 'dar') { const p = S.equipe.find(q => q.id === v); return feito(() => tpSys.rdDistribuir(id, v), prim(p.nome) + ' recebeu ' + mai(c.cliente.nome) + '.', { i: 'share' }); }
  if (k === 'venda') return formVenda(c); if (k === 'corrige') return formVenda(c, 1); if (k === 'cancelou') { S.modo = 'cancelou'; resto(c); return topo(); }
  if (k === 'motivo' && S.modo === 'cancelou') return feito(() => tpSys.vendaCancelar(id, v), 'Cancelamento registrado. O Tom decide o desconto.', { i: 'x' });
  if (k === 'motivo') return feito(() => tpSys.rdDeclinar(id, v), 'Declinado: ' + v.toLowerCase() + '.', { i: 'x', rot: 'Reabrir', acao: () => feito(() => tpSys.rdReabrir(id), 'Reaberto.', { i: 'undo' }) });
  if (k === 'reabrir') return feito(() => tpSys.rdReabrir(id), 'Reaberto.', { i: 'undo' });
  if (k === 'editar') return formulario(c);
  if (k === 'excluir') return confirmar('Excluir ' + mai(c.cliente.nome) + '?', 'O cliente, as atividades e os envios somem de vez. Não dá para desfazer.', 'Excluir de vez', () => feito(() => tpSys.rdExcluir(id), 'Cliente excluído.', { i: 'trash' }));
  if (k === 'email') { const r = await tpEco.abrirEmail({ id, modelo: v }); if (r !== 'ok' && r !== 'trocou') avisar('O e-mail não abriu. Tente de novo.', { mal: true }); return; }
}

/* ---------- painel lateral ---------- */
let focoAntes = null;
function abrirLado(html) { const l = $('#lado'); focoAntes = document.activeElement; l.className = ''; l.innerHTML = '<div class="fundo"></div>' + html; l.hidden = false; $('.fundo', l).onclick = () => fecharLado(); $$('[data-fecha]', l).forEach(b => b.onclick = () => fecharLado()); const i = $('input:not([type=hidden]),select,.b', l); i && i.focus(); return l; }
function fecharLado(ja) { const l = $('#lado'); if (l.hidden) return; const fim = () => { l.hidden = true; l.innerHTML = ''; l.className = ''; if (focoAntes && focoAntes.isConnected) focoAntes.focus(); }; if (ja || calmo.matches) return fim(); l.classList.add('sai'); setTimeout(fim, 240); }
function confirmar(t, p, sim, f) { const l = abrirLado(`<div class="cx" role="alertdialog" aria-label="${esc(t)}"><h2>${esc(t)}</h2><p>${esc(p)}</p><div class="pe"><button class="b" data-fecha>Cancelar</button><button class="b r" id="sim">${esc(sim)}</button></div></div>`); $('#sim', l).onclick = () => { fecharLado(); f(); }; }
function trocarSenha() { const l = abrirLado(`<form><h2>Trocar a senha</h2><label class="campo"><span>Senha nova</span><input class="in" name="a" type="password" minlength="8" required autocomplete="new-password"></label><label class="campo"><span>Repita a senha</span><input class="in" name="b" type="password" required autocomplete="new-password"></label><p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Trocar</button></div></form>`), f = $('form', l); f.onsubmit = async e => { e.preventDefault(); if (f.a.value !== f.b.value) { $('.erro', f).textContent = 'As senhas não são iguais.'; return; } if (await fazer(() => tpSys.trocarSenha(f.a.value), { t: 'Senha trocada.' })) fecharLado(); }; }
const campo = (n, l, v, at = '') => `<label class="campo"><span>${l}</span><input class="in" name="${n}" value="${esc(v)}" ${at}></label>`, ONDE = [['negociacao', 'Negociação', 'chat'], ['leads', 'Leads', 'inbox'], ['sdr', 'SDR', 'userplus']];
/* na tela tudo aparece em maiúsculas; guardado fica como nome próprio, para o e-mail do cliente sair certo */
const nomeProprio = (v, sempre) => { const b = v === v.toLowerCase(), a = v === v.toUpperCase(); return v && (b || (a && sempre)) ? v.toLocaleLowerCase('pt-BR').replace(/(^|[\s'-])(\p{L})/gu, (z, x, y) => x + y.toLocaleUpperCase('pt-BR')).replace(/ (D[aeo]s?|E) /g, z => z.toLowerCase()) : v; };
function formulario(c) {
  const d = c ? c.dados : {}, k = c ? c.cliente : {}, op = new Set(Object.keys(d.opc || {})), gest = !c && (distribuo() || lider() || S.eu.papel === 'sdr'), onde = vendo() ? ONDE : ONDE.slice(1); let fase = S.eu.papel === 'sdr' && !S.eu.master ? 'sdr' : onde[0][0];
  const l = abrirLado(`<form novalidate class="emmai"><h2>${c ? 'Editar cliente' : 'Cadastrar cliente'}</h2>
   <div class="marcar" role="group" aria-label="Tipo"><button type="button" data-tipo="pj" aria-pressed="${d.tipo !== 'pf'}">${ic('hosp', 18)}Empresa</button><button type="button" data-tipo="pf" aria-pressed="${d.tipo === 'pf'}">${ic('person', 18)}Pessoa ou família</button></div>
   ${c ? '' : `<h3>Onde o cliente entra</h3><div class="marcar" role="group" aria-label="Onde o cliente entra">${onde.map(([x, n, i]) => `<button type="button" data-fase="${x}" aria-pressed="${fase === x}">${ic(i, 18)}${n}</button>`).join('')}</div>`}
   ${campo('nome', 'Nome da empresa', k.nome, 'maxlength="160" required')}<div class="dois">${campo('contato', 'Nome do proprietário', k.contato)}${campo('cnpj', 'CNPJ', k.cnpj)}${campo('telefone', 'Telefone principal da empresa', k.telefone, 'inputmode="tel"')}${campo('email', 'E-mail principal da empresa', k.email, 'type="email"')}</div>
   ${gest ? `<label class="campo"><span>Quem vai atender</span><select class="in" name="consultor_id"><option value="">${lider() ? 'Eu mesma' : S.eu.papel === 'sdr' ? 'Enviar depois' : 'Decidir depois'}</option>${S.equipe.filter(p => ['consultor', 'gestor'].includes(p.papel) && atende(p)).map(p => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>` : ''}
   <div class="dois"><label class="campo"><span>Como chegou</span><select class="in" name="origem"><option value="">A perguntar</option>${TP.ORIGENS.map(o => `<option ${d.origem === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>${campo('indicador', 'Quem indicou', d.indicador)}</div>
   ${!c && S.sdrs.length && S.eu.papel !== 'sdr' ? `<label class="campo"><span>SDR que trouxe (opcional)</span><select class="in" name="sdr">${ops('', 'Não veio de SDR')}</select></label>` : ''}
   <h3>Informações para o consultor (opcional)</h3>${camposPassa(d)}
   ${c ? '' : `<div class="solta cxa" id="dzF"><header><h3>Arquivos do cliente (opcional)</h3><label class="b s">${ic('plus', 18)}Adicionar<input type="file" id="arqF" multiple hidden accept="${EXT.map(x => '.' + x).join(',')}"></label></header><ul class="docs" id="docsF"></ul></div>`}
   <h3>O que pesa na negociação</h3><div class="dois">${campo('valor', 'Investimento mensal', c ? valorTx(c) : '', 'inputmode="decimal" placeholder="R$"')}${campo('vidas', 'Vidas', d.vidas, 'inputmode="numeric"')}<label class="campo"><span>Plano de hoje</span><input class="in" name="plano_hoje" list="ops" value="${esc(d.plano_hoje)}"><datalist id="ops">${['Sem plano', ...OPERADORAS].map(o => `<option value="${o}">`).join('')}</datalist></label>${campo('custo_hoje', 'Custo de hoje', d.custo_hoje, 'placeholder="R$"')}<label class="campo"><span>Mês do reajuste</span><select class="in" name="reajuste"><option value="">A perguntar</option>${[...MESES, 'Não se aplica'].map(m => `<option ${d.reajuste === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>${campo('decisor', 'Quem decide', d.decisor)}${campo('incomodo', 'O que incomoda', d.incomodo)}</div>
   <h3>Opcionais de negociação</h3><div class="marcar">${OPC.map(([o, n, i]) => `<button type="button" data-opc="${o}" aria-pressed="${op.has(o)}">${ic(i, 18)}${n}</button>`).join('')}</div><div id="opx" style="display:grid;gap:12px"></div>
   <p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">${c ? 'Salvar' : 'Cadastrar'}</button></div></form>`), f = $('form', l);
  let tipo = d.tipo === 'pf' ? 'pf' : 'pj'; const val = { ...(d.opc || {}) };
  const rot = () => { const pf = tipo === 'pf', t = { nome: pf ? 'Nome do titular' : 'Nome da empresa', contato: pf ? 'Nome de quem responde' : 'Nome do proprietário', cnpj: pf ? 'CPF' : 'CNPJ', telefone: pf ? 'Telefone principal' : 'Telefone principal da empresa', email: pf ? 'E-mail principal' : 'E-mail principal da empresa' }; f.nome.dataset.r = pf ? 'nome' : 'empresa'; f.cnpj.dataset.r = pf ? 'cpf' : 'cnpj'; for (const n in t) $(`[name=${n}]`, f).previousElementSibling.textContent = t[n]; }; rot();
  const arqs = [], desA = () => { const u = $('#docsF', f); if (u) u.innerHTML = arqs.map((a, i) => `<li><button type="button" tabindex="-1"><i>${ic(/^image/.test(a.type) ? 'foto' : 'doc', 18)}</i><span><b>${esc(a.name)}</b><small>${peso(a.size)}</small></span></button><button type="button" class="tr" data-af="${i}" aria-label="Tirar ${esc(a.name)}" title="Tirar">${ic('x', 17)}</button></li>`).join('') || `<li class="solte">${ic('clip', 20)}Arraste os arquivos para cá ou use Adicionar</li>`; };
  if (c && c.etapa === 'ganho') for (const n of ['valor', 'custo_hoje']) { f[n].readOnly = true; f[n].title = 'Depois da Carteira, só o Master muda, em Corrigir venda.'; f[n].style.opacity = .6; }
  if (c && Telefone.ativo) { f.telefone.closest('.campo').insertAdjacentHTML('beforeend', `<button type="button" class="b s tcampo" id="tCampo">${ic('phone', 17)}Ligar</button>`); $('#tCampo', f).onclick = () => telLigar(f.telefone.value, c); }
  f._por = l => { arqs.push(...aceitos(l)); desA(); }; desA(); if ($('#arqF', f)) $('#arqF', f).onchange = e => { f._por([...e.target.files]); e.target.value = ''; };
  const opx = foco => { $('#opx', f).innerHTML = OPC.filter(([o]) => op.has(o)).map(([o, n, , ph]) => `<label class="campo"><span>${n}</span><input class="in" data-ov="${o}" maxlength="300" placeholder="${ph}" value="${esc(val[o])}"></label>`).join(''); const e = foco && $(`[data-ov=${foco}]`, f); e && e.focus(); }; opx();
  f.onclick = e => { const af = e.target.closest('[data-af]'); if (af) { arqs.splice(+af.dataset.af, 1); return desA(); } const a = e.target.closest('[data-tipo]'), b = e.target.closest('[data-opc]'), w = e.target.closest('[data-fase]'); if (w) { fase = w.dataset.fase; $$('[data-fase]', f).forEach(x => x.setAttribute('aria-pressed', x === w)); } if (a) { tipo = a.dataset.tipo; rot(); $$('[data-tipo]', f).forEach(x => x.setAttribute('aria-pressed', x === a)); } if (b) { const o = b.dataset.opc; op.has(o) ? op.delete(o) : op.add(o); b.setAttribute('aria-pressed', op.has(o)); opx(op.has(o) && o); } };
  f.oninput = e => { if (e.target.dataset.ov) val[e.target.dataset.ov] = e.target.value; };
  f.onsubmit = async e => {
    e.preventDefault(); const er = $('.erro', f), p = { tipo }, bt = $('.pe .p', f); new FormData(f).forEach((v, n) => { p[n] = String(v).trim(); }); p.opc = Object.fromEntries([...op].map(o => [o, (val[o] || '').trim()]));
    p.nome = nomeProprio(p.nome); p.contato = nomeProprio(p.contato, 1); if (!c) p.fase = fase;
    if (!c && gest && !lider() && fase === 'negociacao' && !p.consultor_id) { er.textContent = 'Para entrar em Negociação, escolha quem vai atender.'; f.consultor_id.focus(); return; }
    if (!p.nome) { er.textContent = 'Preencha o nome.'; f.nome.focus(); return; } const ruim = CAMPO.confere(f); if (ruim) { er.textContent = ruim.m; ruim.e.focus(); return; }
    bt.disabled = true; let r; try { r = c ? await tpSys.rdSalvar(c.cliente_id, p) : await tpSys.rdCadastrar(p); } catch { r = { erro: 'Não deu certo. Tente de novo.' }; } bt.disabled = false;
    if (r.erro) { er.textContent = r.erro; er.scrollIntoView({ block: 'nearest' }); return; }
    if (!c && r.dados && p.sdr) { const q = await tpSys.rdSdr(r.dados.cliente_id, p.sdr); if (q && q.erro) avisar(q.erro, { mal: true }); }
    fecharLado(); await carregar(); if (!c && r.dados) { S.sel = r.dados.cliente_id; S.quem = ''; S.q = ''; S.fixo = true; const n = achar(S.sel); S.aba = 'clientes'; S.nv = ''; S.gav = true; avisar(r.dados.existe ? 'Este cliente já estava no RD.' : 'Cadastrado com o código ' + r.dados.codigo + (n ? ', em ' + ET[n.etapa].n : '') + '.', { i: 'userplus' }); telaRd(); if (arqs.length) enviarDocs(S.sel, arqs); } else { avisar('Salvo.'); S.modo = ''; atualizar(); ficha(); }
  };
}

/* ---------- analítico ---------- */
function analitico(k) {
  const h = new Date(), ini = new Date(h.getFullYear(), h.getMonth() - S.mes, 1), fim = new Date(h.getFullYear(), h.getMonth() - S.mes + 1, 1), noMes = x => x && new Date(x) >= ini && new Date(x) < fim;
  /* quem esteve com um consultor em algum momento do mês */
  const base = S.lista.filter(c => dono(c) && c.recebido_em && new Date(c.recebido_em) < fim && (!c.fechado_em || new Date(c.fechado_em) >= ini)), v = S.quem && S.quem !== '-' ? base.filter(c => dono(c).id === S.quem) : base;
  const conta = l => { const g = l.filter(c => c.etapa === 'ganho' && noMes(c.fechado_em)), d = l.filter(c => c.etapa === 'declinado' && noMes(c.fechado_em)); return { t: l.length, g: g.length, d: d.length, a: l.length - g.length - d.length, v: g.reduce((s, c) => s + (parseInt(c.dados.vidas, 10) || 0), 0), x: l.filter(atrasado).length, dl: d }; };
  const T = conta(v), ate = n => v.filter(c => c.fase_max >= n).length, gente = new Map(); base.forEach(c => { const p = dono(c); if (!gente.has(p.id)) gente.set(p.id, { p, l: [] }); gente.get(p.id).l.push(c); });
  const nm = S.quem && gente.get(S.quem) ? prim(gente.get(S.quem).p.nome) : vejoTudo() ? 'A equipe' : 'Você', mes = ini.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', month: 'long', year: 'numeric' });
  const fun = [['Recebidos', 'userplus', T.t, 'leads'], ['Negociação', 'chat', ate(3), 'negociacao'], ['Documentação', 'clip', ate(4), 'documentacao'], ['Implantação', 'door', ate(6), 'implantacao'], ['Carteira', 'trophy', T.g, 'ganho']], mot = Object.entries(T.dl.reduce((o, c) => (o[c.motivo] = (o[c.motivo] || 0) + 1, o), {})).sort((a, b) => b[1] - a[1]), icm = m => (MOTIVOS.find(x => x[0] === m) || [0, 'note'])[1];
  const pul = Object.entries(v.reduce((o, c) => { Object.values(c.pulos || {}).filter(x => !['Antes do RD', 'Não informado'].includes(x.motivo) && noMes(x.em)).forEach(x => { const m = TP.PULOS.some(p => p[0] === x.motivo) ? x.motivo : 'Outro'; o[m] = (o[m] || 0) + 1; }); return o; }, {})).sort((a, b) => b[1] - a[1]), icp = m => (TP.PULOS.find(x => x[0] === m) || [0, 'alert'])[1];
  const num = (i, n) => `<span class="q">${ic(i, 18)}<span class="cl">${n}</span></span>`;
  k.innerHTML = `<div class="cab" style="gap:10px 18px"><h2 style="font-size:25px">${T.t ? `${esc(nm)} fechou ${plural(T.g, 'contrato', 'contratos')}${T.v ? ' e ganhou ' + plural(T.v, 'vida', 'vidas') : ''}` : 'Nenhum cliente neste mês'}</h2><div class="fim mes"><button class="b s" data-mes="1" aria-label="Mês anterior" ${S.mes > 10 ? 'disabled' : ''}>${ic('left')}</button><b style="font-weight:600">${mes}</b><button class="b s" data-mes="-1" aria-label="Próximo mês" style="transform:scaleX(-1)" ${S.mes ? '' : 'disabled'}>${ic('left')}</button></div></div>
  ${vejoTudo() ? `<div class="gente" role="group" aria-label="Ver por pessoa"><button data-q="" aria-pressed="${!S.quem}" style="padding-left:13px">Equipe toda</button>${[...gente.values()].map(({ p }) => `<button data-q="${esc(p.id)}" aria-pressed="${S.quem === p.id}">${foto(p)}${esc(prim(p.nome))}</button>`).join('')}</div>` : ''}
  <div class="corre"><section class="vidro bl"><h2>Até onde os clientes chegam</h2><ul class="fun" style="margin-top:14px">${fun.map(([n, i, q, e], x) => `<li data-e="${e}"><span class="n">${ic(i)}${n}</span><span class="tr"><i style="width:${T.t ? q / T.t * 100 : 0}%;animation-delay:${x * 60}ms"></i></span><span class="cl">${q}</span></li>`).join('')}</ul></section>
  <section class="vidro bl"><h2>Por que não fecharam</h2><ul class="mot" style="margin-top:14px">${mot.map(([m, n]) => `<li><span class="n">${ic(icm(m))}${esc(m)}</span><span class="tr"><i style="width:${n / mot[0][1] * 100}%"></i></span><b>${n}</b></li>`).join('') || '<li class="mute" style="display:block">Ninguém declinou neste mês.</li>'}</ul></section>
  ${pul.length ? `<section class="vidro bl todo"><h2>Por que etapas foram puladas</h2><ul class="mot" style="margin-top:14px">${pul.map(([m, n]) => `<li><span class="n">${ic(icp(m))}${esc(m)}</span><span class="tr"><i style="width:${n / pul[0][1] * 100}%"></i></span><b>${n}</b></li>`).join('')}</ul></section>` : ''}
  ${gente.size ? `<section class="vidro bl todo"><h2>${vejoTudo() ? 'Cada consultor' : 'Os seus números'}</h2><table style="margin-top:10px"><thead><tr>${['Consultor', 'Atendidos', 'Em andamento', 'Carteira', 'Declinados', 'Vidas ganhas', 'Atrasados agora'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${[...gente.values()].map(({ p, l }) => ({ p, ...conta(l) })).sort((a, b) => b.v - a.v || b.g - a.g).map(r => `<tr><th scope="row"><span class="quem">${foto(r.p)}${MA(r.p.nome)}</span></th><td>${num('userplus', r.t)}</td><td>${num('rd', r.a)}</td><td>${num('trophy', r.g)}</td><td>${num('x', r.d)}</td><td>${num('heart', r.v)}</td><td>${num('alert', r.x)}</td></tr>`).join('')}</tbody></table></section>` : ''}</div>`;
}

/* ---------- Painel da Administração ---------- */
const URG = { urgente: ['Urgente', 'alert'], hoje: ['Para hoje', 'clock'], normal: ['Normal', 'cal'] };
const venceu = t => !t.pausada_em && t.prazo && Date.parse(t.prazo) < Date.now();
/* a fila traz tudo o que é da ADM; quem é do TP Select vê primeiro o que é dele */
const meusPedidos = () => S.adm.l;
const peso2 = t => t.pausada_em ? 4 : venceu(t) ? 0 : t.urgencia === 'urgente' ? 1 : hoje(t.prazo) ? 2 : 3;
const ordPed = (a, b) => peso2(a) - peso2(b) || (Date.parse(a.prazo) || 9e15) - (Date.parse(b.prazo) || 9e15) || Date.parse(a.criada_em) - Date.parse(b.criada_em);
async function carregarFila() { const r = await tpSys.fila(); if (r && r.dados) { S.adm.l = r.dados.sort(ordPed); S.adm.falha = null; } else if (r) S.adm.falha = r.erro; }
function falta(t) {
  if (t.pausada_em) return ['par', 'pausa', 'Pausado']; if (!t.prazo) return ['', 'cal', 'Sem prazo'];
  const m = Math.round((Date.parse(t.prazo) - Date.now()) / 6e4), a = Math.abs(m), f = a < 60 ? a + ' min' : a < 1440 ? Math.round(a / 60) + ' h' : plural(Math.round(a / 1440), 'dia', 'dias');
  return m < 0 ? ['atras', 'alert', 'Atrasado ' + f] : t.urgencia === 'urgente' ? ['urg', 'clock', 'Faltam ' + f] : hoje(t.prazo) ? ['hoje', 'clock', 'Hoje, até ' + hora(new Date(t.prazo))] : ['', 'cal', quando(t.prazo)];
}
const etq = t => { const [k, i, x] = falta(t); return `<span class="ret ${k}">${ic(i, 16)}${x}</span>`; };
const deQuem = t => t.criador ? t.criador.nome : t.origem && t.origem.autor ? t.origem.autor.nome : '';
const FIL = { todos: ['Em aberto', 'inbox', () => true], atras: ['Atrasados', 'alert', venceu], urg: ['Urgentes', 'up', t => t.urgencia === 'urgente' && !t.pausada_em], hoje: ['Vencem hoje', 'clock', t => hoje(t.prazo) && !venceu(t) && !t.pausada_em], and: ['Em andamento', 'play', t => t.status === 'andamento' && !t.pausada_em], par: ['Pausados', 'pausa', t => !!t.pausada_em] };
function telaAdm() {
  const A = S.adm, ab = [['pedidos', 'Pedidos', 'inbox'], ['consultas', 'Consultas', 'search'], ['historico', 'Histórico', 'hist'], ['ajustes', 'Ajustes', 'gear']];
  $('#palco').innerHTML = `<div class="tela adm"><header class="cab"><div><h1>Administração</h1><p id="admres"></p></div><div class="fim"><div class="abas" role="tablist">${ab.map(([k, t, i]) => `<button role="tab" data-ad="${k}" aria-selected="${A.aba === k}">${ic(i, 18)}${t}</button>`).join('')}</div></div></header><div id="corpo" style="display:contents"></div></div>`;
  topoAdm(); const k = $('#corpo');
  if (A.aba === 'consultas') return consultas(k); if (A.aba === 'historico') return resolvidos(k); if (A.aba === 'ajustes') return ajustes(k);
  if (A.falha && !A.l.length) { k.innerHTML = vazio('alert', 'Os pedidos não carregaram', esc(A.falha)); return; }
  if (!A.l.length) { k.innerHTML = vazio('check', 'Nenhum pedido pendente', 'O que o Comercial pedir e os clientes que chegam na Implantação aparecem aqui.'); return; }
  const px = A.l.find(t => !t.pausada_em && t.status === 'pendente') || A.l.find(t => !t.pausada_em) || A.l[0], l = A.l.filter(FIL[A.f][2]);
  if (!l.some(t => t.id === A.sel)) A.sel = l[0] ? l[0].id : null;
  k.innerHTML = `<div class="agora"><button class="prox ${falta(px)[0] || 'ok'}" data-ped="${px.id}"><span class="cl">${px.status === 'pendente' ? 'Próximo pedido' : 'Em andamento'}</span><strong>${MA(px.titulo)}</strong><span class="li">${etq(px)}${deQuem(px) ? `<span>${ic('person', 16)}Pedido por ${esc(prim(deQuem(px)))}</span>` : ''}</span></button><div class="conts" role="group" aria-label="Filtrar pedidos">${Object.entries(FIL).map(([x, [t, i, f]]) => { const n = A.l.filter(f).length; return `<button data-fl="${x}" class="k-${x}" aria-pressed="${A.f === x}" ${n ? '' : 'data-zero'}>${ic(i, 20)}<b class="cl">${n}</b><span>${t}</span></button>`; }).join('')}</div></div>
  <div class="duas"><section class="vidro lista"><div class="rol" id="peds">${l.map(t => `<button class="lin ped" data-ped="${t.id}" data-k="${falta(t)[0]}" aria-pressed="${t.id === A.sel}"><span class="ic">${ic(t.tipo === 'tp_select' ? 'heart' : /^(Contrato assinado|Implantação)/.test(t.titulo) ? 'trophy' : 'task', 22)}</span><span><strong>${MA(t.titulo)}</strong><small>${esc([t.cliente && !t.titulo.includes(t.cliente.nome) && t.cliente.nome, deQuem(t) && 'por ' + prim(deQuem(t)), t.status === 'andamento' && t.quem_iniciou && 'com ' + prim(t.quem_iniciou.nome)].filter(Boolean).join(', '))}</small></span>${etq(t)}</button>`).join('') || vazio('check', 'Nada em ' + FIL[A.f][0].toLowerCase())}</div></section><aside class="ficha" id="pedido" aria-label="Pedido"></aside></div>`;
  pedido();
}
function topoAdm() { const A = S.adm, e = $('#admres'); if (!e) return; const a = A.l.filter(venceu).length, n = A.l.filter(t => t.status === 'pendente').length; e.textContent = A.l.length ? [n ? plural(n, 'pedido espera', 'pedidos esperam') + ' alguém começar' : 'Todos os pedidos já começaram', a && plural(a, 'está atrasado', 'estão atrasados')].filter(Boolean).join(', ') : 'Tudo em dia'; }
function pedido() {
  const A = S.adm, t = A.l.find(x => x.id === A.sel), p = $('#pedido'); if (!p) return; if (!t) { p.innerHTML = ''; return; }
  const b = (a, r, i, k = '') => `<button class="b ${k}" data-pa="${a}">${ic(i, 18)}${r}</button>`, c = t.cliente;
  p.innerHTML = `<section class="vidro bl"><div class="li">${etq(t)}<span class="mute">Aberto ${quando(t.criada_em).toLowerCase()}${deQuem(t) ? ' por ' + esc(prim(deQuem(t))) : ''}</span></div><h2 class="gr2">${MA(t.titulo)}</h2>${t.texto ? `<p class="tx">${esc(t.texto)}</p>` : ''}
   ${A.fim === t.id ? `<form id="fFim"><label class="campo"><span>Resposta para quem pediu (opcional)</span><textarea class="in" name="r" maxlength="4000" rows="3"></textarea></label><div class="bt"><button class="b p">${ic('check', 18)}Concluir pedido</button><button type="button" class="b s" data-pa="nfim">Voltar</button></div></form>` : `<div class="bt">${t.status === 'pendente' ? b('comecar', 'Começar', 'play', 'p') + b('fim', 'Concluir', 'check') : b('fim', 'Concluir', 'check', 'p')}${t.pausada_em ? b('retomar', 'Retomar', 'play') : b('pausar', 'Pausar o prazo', 'pausa')}</div>`}
   <h3 class="rot2">Urgência</h3><div class="marcar urgs">${Object.entries(URG).map(([k, [n, i]]) => `<button data-pa="urg:${k}" class="u-${k}" aria-pressed="${(t.urgencia || 'normal') === k}">${ic(i, 17)}${n}</button>`).join('')}</div></section>
  ${c ? `<section class="vidro bl"><header><h2>${MA(c.nome)}</h2><span class="mute">${esc(c.codigo)}</span></header><p class="aj">${MA([c.contato, [c.operadora, c.plano].filter(Boolean).join(' ')].filter(Boolean).join(', '))}</p><div class="bt">${b('cliente', 'Ver cliente e documentos', 'clip')}${b('mail', 'Escrever e-mail', 'mail')}</div></section>` : ''}
  <section class="vidro bl"><h2>Andamento</h2><form class="nota" id="fAnd"><input class="in" name="t" maxlength="2000" placeholder="Escrever para quem pediu" aria-label="Escrever no pedido"><button class="b" aria-label="Enviar">${ic('plus')}</button></form><ul class="hist" id="ands"></ul></section>`;
  const des = () => { const u = $('#ands'), l = A.notas[t.id]; if (u) u.innerHTML = !l ? '<li class="mute">Carregando</li>' : l.slice().reverse().map(n => `<li><i>${ic('chat', 18)}</i><div><p>${esc(n.texto)}</p><small>${n.quem ? esc(prim(n.quem.nome)) + ', ' : ''}${quando(n.criada_em).toLowerCase()}</small></div></li>`).join('') || '<li class="mute">Nenhuma mensagem ainda.</li>'; };
  const ler = async () => { const r = await tpSys.notas(t.id); if (r && r.dados) { A.notas[t.id] = r.dados; if (A.sel === t.id) des(); } }; des(); if (!A.notas[t.id]) ler();
  $('#fAnd').onsubmit = async e => { e.preventDefault(); const i = e.target.t, v = i.value.trim(); if (v && await fazer(() => tpSys.addNota(t.id, v))) { i.value = ''; ler(); } };
  const f = $('#fFim'); if (f) { f.r.focus(); f.onsubmit = e => { e.preventDefault(); A.fim = null; mexer(() => tpSys.concluirTarefa(t.id, f.r.value.trim()), 'Pedido concluído.', 'check'); }; }
}
async function mexer(f, t, i) { const r = await fazer(f, { t, i }); if (r) { S.adm.h = null; await carregarFila(); menu(); } telaAdm(); }
function cliqueAdm(b) {
  const A = S.adm; let x;
  if ((x = b('[data-ad]'))) { A.aba = x.dataset.ad; A.cl = null; telaAdm(); return true; }
  if ((x = b('[data-fl]'))) { A.f = x.dataset.fl; A.sel = null; telaAdm(); return true; }
  if ((x = b('[data-ped]'))) { const id = x.dataset.ped; A.fim = null; if (A.f !== 'todos' && !A.l.filter(FIL[A.f][2]).some(t => t.id === id)) { A.f = 'todos'; A.sel = id; telaAdm(); } else { A.sel = id; $$('#peds .lin').forEach(l => l.setAttribute('aria-pressed', l.dataset.ped === id)); pedido(); } const l = $('#peds [aria-pressed=true]'); l && l.scrollIntoView({ block: 'nearest' }); return true; }
  if (b('#volta')) { A.cl = null; telaAdm(); return true; }
  if ((x = b('[data-lg]'))) { const on = x.getAttribute('aria-pressed') !== 'true'; tpEco.setStartup(on).then(r => x.setAttribute('aria-pressed', !!r)); return true; }
  if (b('[data-vida]')) { vida(A.cl.cliente.id, A.cl.cliente.nome); return true; }
  if ((x = b('[data-mail]'))) { tpEco.abrirEmail({ id: A.cl.cliente.id, modelo: null }); return true; }
  if (!(x = b('[data-pa]'))) return false; const t = A.l.find(z => z.id === A.sel), [k, v] = x.dataset.pa.split(':'); if (!t) return true;
  if (k === 'comecar') mexer(() => tpSys.iniciarTarefa(t.id), 'Pedido com você. Quem pediu foi avisado.', 'play');
  if (k === 'fim') { const c = t.cliente && /^(Contrato assinado|Implantação)/.test(t.titulo) && achar(t.cliente.id); if (c && c.etapa === 'implantacao') { formVenda(c); return true; } A.fim = t.id; pedido(); } if (k === 'nfim') { A.fim = null; pedido(); }
  if (k === 'pausar') mexer(() => tpSys.pausarDemanda(t.id), 'Prazo pausado.', 'pausa'); if (k === 'retomar') mexer(() => tpSys.retomarDemanda(t.id), 'O prazo voltou a contar.', 'play');
  if (k === 'urg' && v !== (t.urgencia || 'normal')) mexer(() => tpSys.mudarUrgencia(t.id, v), 'Urgência mudada. O prazo foi refeito.', 'clock');
  if (k === 'cliente') { A.aba = 'consultas'; abrirConsulta(t.cliente.id); } if (k === 'mail') tpEco.abrirEmail({ id: t.cliente.id, modelo: /^(Contrato assinado|Implantação)/.test(t.titulo) ? 'repasse' : null });
  return true;
}
/* consultas: qualquer cliente, com documentos, vidas, pedidos e histórico */
function consultas(k) {
  const A = S.adm; if (A.cl) return fichaAdm(k);
  k.innerHTML = `<label class="busca gr">${ic('search', 21)}<input class="in" id="cq" type="search" placeholder="Nome, código, CNPJ ou e-mail do cliente" aria-label="Buscar cliente" value="${esc(A.q)}"></label><div class="palcoq"><div class="quadro grade" id="achei"></div></div>`;
  const todos = () => S.lista.concat(S.antigos), i = $('#cq'), des = () => { S.q = A.q; const l = filtrados0(todos(), A.q).sort((a, b) => a.cliente.nome.localeCompare(b.cliente.nome)); $('#achei').innerHTML = l.slice(0, 200).map(mini).join('') || vazio('search', A.q ? 'Nenhum cliente com essa busca' : 'Nenhum cliente ainda'); S.q = ''; };
  i.oninput = () => { A.q = i.value; des(); }; des(); i.focus();
}
const filtrados0 = (l, q) => { const a = S.q, b = S.quem; S.q = q; S.quem = ''; const r = filtrados(l); S.q = a; S.quem = b; return r; };
async function abrirConsulta(id) { const r = await tpSys.cliente(id); if (!r || r.erro) return avisar((r && r.erro) || 'O cliente não abriu.', { mal: true }); const x = r.dados, c = achar(id) || { cliente_id: id, etapa: null, dados: {}, cliente: x.cliente }; S.adm.cl = { ...x, cliente: { ...x.cliente, id }, c }; S.adm.aba = 'consultas'; telaAdm(); documentos(id); }
function fichaAdm(k) {
  const x = S.adm.cl, v = x.vidas || [], at = v.filter(b => b.ativo !== false), hs = [...(x.eventos || []).map(e => ({ ...e, q: e.created_at })), ...(x.envios || []).map(e => ({ tipo: 'envio', descricao: e.assunto || e.modelo, autor: e.autor, created_at: e.created_at, q: e.created_at }))].filter(e => !ANTIGAS.test(e.descricao) && !(e.tipo === 'envio' && e.id && e.modelo === undefined)).sort((a, b) => Date.parse(b.q) - Date.parse(a.q));
  k.innerHTML = `<div class="cols3"><div class="ficha"><button class="b s" id="volta" style="align-self:flex-start">${ic('left')}Todos os clientes</button><div id="cc"></div>${blocoCon({ cliente: x.cliente }).replace(/data-a="/g, 'data-cp="')}<div class="bt" style="margin:0"><button class="b p" data-mail="1">${ic('mail', 18)}Escrever e-mail</button></div></div>
  <div class="ficha">${quadroDocs()}
  <section class="vidro bl"><h2>${v.length ? plural(at.length, 'vida ativa', 'vidas ativas') : 'Vidas'}</h2>${at.length ? `<ul class="vds">${at.slice(0, 200).map(b => `<li>${ic('person', 17)}<span>${MA(b.nome)}</span><small>${esc(b.parentesco || b.vinculo || '')}</small></li>`).join('')}</ul>` : '<p class="aj">As vidas entram pelo e-mail de Implantação.</p>'}</section>
  ${(x.tarefas || []).length ? `<section class="vidro bl"><h2>Pedidos</h2><ul class="hist">${x.tarefas.slice(0, 40).map(t => `<li><i>${ic(t.status === 'feita' ? 'check' : 'task', 18)}</i><div><p>${esc(t.titulo)}</p><small>${t.status === 'feita' ? 'Concluído ' + quando(t.concluida_em).toLowerCase() : t.status === 'andamento' ? 'Em andamento' : 'Pendente'}</small></div></li>`).join('')}</ul></section>` : ''}</div>
  <div class="ficha"><section class="vidro bl"><header><h2>Histórico</h2><button class="b s" data-vida="1">${ic('hist', 18)}Vida do cliente</button></header><ul class="hist" style="margin-top:10px">${hs.slice(0, 150).map(e => `<li><i>${ic(iconeEv(e), 18)}</i><div><p>${e.tipo === 'envio' ? 'E-MAIL: ' : ''}${MA(e.descricao)}</p><small>${e.autor ? esc(prim(e.autor.nome)) + ', ' : ''}${quando(e.created_at).toLowerCase()}</small></div></li>`).join('') || '<li class="mute">Nada ainda.</li>'}</ul></section></div></div>`;
  TP.cartao($('#cc'), x.c); desenharDocs(x.cliente.id); $('#arq').onchange = e => { enviarDocs(x.cliente.id, [...e.target.files]); e.target.value = ''; };
}
async function resolvidos(k) {
  const A = S.adm; k.innerHTML = `<label class="busca gr">${ic('search', 21)}<input class="in" id="hq" type="search" placeholder="Buscar nos pedidos concluídos" aria-label="Buscar no histórico"></label><section class="vidro lista" style="flex:1"><div class="rol" id="res"><p class="mute">Carregando</p></div></section>`;
  const des = () => { const q = ($('#hq') ? $('#hq').value : '').toLowerCase(), l = (A.h || []).filter(t => !q || [t.titulo, t.texto, t.resposta, t.cliente && t.cliente.nome, t.cliente && t.cliente.codigo, deQuem(t)].some(v => (v || '').toLowerCase().includes(q))); let dia = ''; if ($('#res')) $('#res').innerHTML = l.map(t => { const d = new Date(t.concluida_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' }), h = d !== dia ? `<h2 class="dia">${hoje(t.concluida_em) ? 'Hoje' : d.replace(/^./, z => z.toUpperCase())}</h2>` : ''; dia = d; return h + `<details class="fe"><summary><span class="ic">${ic(t.tipo === 'tp_select' ? 'heart' : 'check', 20)}</span><span><strong>${MA(t.titulo)}</strong><small>${esc([t.cliente && t.cliente.nome, deQuem(t) && 'pedido por ' + prim(deQuem(t))].filter(Boolean).join(', '))}</small></span><span class="mute">${t.quem_concluiu ? esc(prim(t.quem_concluiu.nome)) + ', ' : ''}${hora(new Date(t.concluida_em))}</span></summary><div>${t.texto ? `<p class="tx">${esc(t.texto)}</p>` : ''}<p class="tx"><b>Resposta:</b> ${esc(t.resposta || 'concluído sem mensagem')}</p></div></details>`; }).join('') || vazio('hist', q ? 'Nada com essa busca' : 'Nenhum pedido concluído nos últimos 30 dias'); };
  $('#hq').oninput = des; if (A.h) des(); const r = await tpSys.fila(true); if (r && r.dados) { A.h = r.dados; des(); } else if (!A.h && $('#res')) $('#res').innerHTML = vazio('alert', 'O histórico não carregou', esc(r && r.erro));
}
async function ajustes(k) {
  const A = S.adm; k.innerHTML = vazio('gear', 'Carregando os ajustes'); const [r, ini, fl] = await Promise.all([tpSys.ajustes(), tpEco.getStartup(), tpSys.feriadosLista().catch(() => null)]); if (S.tela !== 'adm' || A.aba !== 'ajustes' || !$('#corpo')) return;
  if (!r || r.erro || !r.dados) { $('#corpo').innerHTML = vazio('alert', 'Os ajustes não carregaram', esc((r && r.erro) || 'Falta rodar o arquivo 09 no Supabase.')); return; } const a = A.aj = { ...r.dados, feriados: r.dados.feriados || [], cal: (fl && fl.dados) || [] };
  $('#corpo').innerHTML = `<form class="corre aju" id="fAj"><section class="vidro bl"><h2>Prazo de cada urgência</h2><p class="aj">Contam só horas úteis, das 9:00 às 18:00. Pedidos já abertos mantêm o prazo que têm.</p><div class="prz"><label class="u-urgente">${ic('alert')}<span>Urgente<small>horas úteis para resolver</small></span><input class="in" name="u" type="number" min="1" max="9" required value="${a.urgente_horas}"></label><label class="u-hoje">${ic('clock')}<span>Para hoje<small>resolver no dia, até</small></span><input class="in" name="h" type="time" min="10:00" max="18:00" required value="${String(a.hoje_ate).slice(0, 5)}"></label><label class="u-normal">${ic('cal')}<span>Normal<small>dias úteis para resolver</small></span><input class="in" name="n" type="number" min="1" max="10" required value="${a.normal_dias}"></label></div></section>
  <section class="vidro bl"><h2>Próximos feriados</h2><p class="aj">Quem decide se a TP trabalha é o Tom. Na folga, o prazo não conta.</p><ul class="ferl" id="fers"></ul></section>
  <section class="vidro bl"><h2>Neste computador</h2><div class="marcar" style="margin-top:12px"><button type="button" data-lg="1" aria-pressed="${!!ini}">${ic('home', 18)}Abrir junto com o computador</button></div></section>
  <div class="todo bt" style="margin:0"><button class="b p">${ic('check', 18)}Salvar prazos</button><span class="mute" style="align-self:center">${a.mudou_em ? 'Mudado ' + quando(a.mudou_em).toLowerCase() + (a.quem ? ' por ' + esc(prim(a.quem.nome)) : '') : ''}</span></div></form>`; feriados();
  $('#fAj').onsubmit = async e => { e.preventDefault(); const f = e.target; if (await fazer(() => tpSys.ajustesSalvar({ urgente_horas: f.u.value, hoje_ate: f.h.value, normal_dias: f.n.value }), { t: 'Ajustes salvos. Valem para os próximos pedidos.', i: 'gear' })) telaAdm(); };
}
const feriados = () => { $('#fers').innerHTML = S.adm.aj.cal.slice(0, 8).map(f => `<li><b>${curto(f.dia)}</b><span>${esc(f.nome)}</span><small>${f.trabalha ? 'A TP trabalha' : 'Folga'}</small></li>`).join('') || '<li class="mute">Nenhum feriado próximo.</li>'; };

/* ---------- a venda: conclusão, 1º boleto e cancelamento ---------- */
const CANC = { sem: ['Não tinha plano', 'Sem custas'], aviso: ['Aviso prévio', 'O cliente paga o plano antigo por mais 2 meses'], advogado: ['Com advogado', 'Tem custas'] };
const diaBr = d => { const x = d.split('-'); return x[2] + '/' + x[1] + '/' + x[0]; }, boletoVenceu = v => !v.boleto && !v.cancelou && v.vence < hojeSP(), boletosMeus = () => Object.values(S.vd).filter(v => boletoVenceu(v) && v.consultor === S.eu.id);
function blocoVenda(c) {
  if (c.etapa !== 'ganho' || S.modo) return S.modo === 'cancelou' ? `<section class="vidro bl"><h2>Por que o cliente cancelou?</h2><p class="aj">O Tom decide se a comissão é descontada.</p><div class="marcar" style="margin-top:14px">${MOTIVOS.map(([m, i]) => `<button data-a="motivo:${m}">${ic(i, 18)}${m}</button>`).join('')}</div><div class="bt"><button class="b s" data-a="voltar">${ic('left', 18)}Voltar</button></div></section>` : '';
  const v = S.vd[c.cliente_id], b = (a, t, i, k = '') => `<button class="b ${k}" data-a="${a}">${ic(i, 18)}${t}</button>`; if (!v) return Date.parse(c.fechado_em) >= Date.parse('2026-12-16T00:00:00-03:00') && posso(c) ? `<section class="vidro bl"><h2>Falta registrar a venda</h2><p class="aj">Sem isso, ela não conta para a comissão.</p><div class="bt">${b('venda', 'Registrar venda', 'trophy', 'p')}</div></section>` : '';
  const k = v.custas, tomDec = souTom() && !v.boleto && !v.cancelou && PAG.entre(v.vence, hojeSP()) >= 30, mexe = posso(c) || tomDec, est = v.fechada ? ['ok', 'check', 'Comissão paga'] : v.boleto ? ['ok', 'check', 'Boleto pago'] : boletoVenceu(v) ? ['atras', 'alert', 'Boleto vencido'] : ['', 'clock', 'Esperando o boleto'];
  return `<section class="vidro bl vnd"><header><h2>Venda</h2><span class="ret ${est[0]}">${ic(est[1], 16)}${est[2]}</span></header><dl class="cta"><div><dt>Mensalidade</dt><dd>${PAG.din(+v.valor)}</dd></div><div><dt>1º boleto</dt><dd>${v.boleto ? 'Pago em ' + new Date(v.boleto).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : diaBr(v.vence)}</dd></div><div><dt>Custas</dt><dd>${+k.total ? PAG.din(+k.total) : 'Não teve'}</dd></div></dl>
   ${+k.total ? `<p class="aj">O cliente paga ${v.paga ? v.paga + '% das custas, ' + PAG.din(+k.cliente) : 'zero das custas'}.</p>` : ''}
   ${mexe && !v.boleto ? `<div class="bt"><label class="b p">${ic('clip', 18)}Anexar boleto pago<input type="file" id="arqB" hidden accept=".pdf,.png,.jpg,.jpeg,.webp"></label>${b('novovence', 'Mudar vencimento', 'cal', 's')}</div>` : ''}
   <div class="bt">${v.doc ? b('verbol', 'Ver comprovante', 'doc') : ''}${mexe && v.boleto && !v.fechada ? `<label class="b s">${ic('swap', 18)}Trocar arquivo<input type="file" id="arqB" hidden accept=".pdf,.png,.jpg,.jpeg,.webp"></label>` : ''}${S.eu.master && !v.fechada ? b('corrige', 'Corrigir venda', 'pen', 's') : ''}${mexe ? b('cancelou', 'Cliente cancelou', 'x', 's') : ''}</div>${tomDec ? `<p class="aj">O 1º boleto está sem pagar há ${PAG.entre(v.vence, hojeSP())} dias. Cancele a venda ou dê um novo vencimento.</p>` : ''}</section>`;
}
async function enviarBoleto(c, f) {
  if (!f) return; if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name)) return avisar('O comprovante precisa ser PDF, PNG, JPG ou WEBP.', { mal: true }); if (f.size > 20971520) return avisar('O arquivo passa de 20 MB.', { mal: true });
  const id = c.cliente_id, r = await fazer(async () => tpSys.vendaBoleto(id, f.name, new Uint8Array(await f.arrayBuffer())), { t: 'Boleto comprovado. A venda entra no próximo pagamento.', i: 'money' }); if (r) { await carregar(); atualizar(); ficha(); }
}
function mudarVence(c) {
  const v = S.vd[c.cliente_id], l = abrirLado(`<form novalidate><h2>Vencimento do 1º boleto</h2>${campo('vence', 'Novo vencimento', v.vence, 'type="date" required')}<p class="aj">A mudança fica no histórico do cliente.</p><p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Salvar</button></div></form>`), f = $('form', l);
  f.onsubmit = async e => { e.preventDefault(); const r = await tpSys.vendaVence(c.cliente_id, f.vence.value || null).catch(() => ({ erro: 'Não deu certo. Tente de novo.' })); if (r.erro) { $('.erro', f).textContent = r.erro; return; } fecharLado(); avisar('Vencimento mudado.'); await carregar(); atualizar(); ficha(); };
}
/* concluir (consultor, ADM ou Master) e corrigir (só o Master) usam o mesmo formulário */
function formVenda(c, corrige, v0) {
  const d = c.dados || {}, v = v0 || (corrige && S.vd[c.cliente_id]) || { valor: PAG.mensal(d), custo: PAG.reais(d.custo_hoje), cancel: '', paga: null, vence: '' }, g = corrige && S.pg.q ? S.pg.q.regras : S.vr, pode = corrige || S.eu.master || (dono(c) || {}).id === S.eu.id, quem = esc(prim((c.cliente.consultor || {}).nome || 'consultor')), br = n => +n ? (+n).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '', trava = pode ? '' : 'readonly style="opacity:.65"';
  const l = abrirLado(`<form novalidate><h2>${corrige ? 'Corrigir venda' : 'Concluir venda'}</h2><p class="aj">${MA(c.cliente.nome)}, venda de ${quem}</p><div class="dois">${campo('valor', 'Mensalidade (R$)', br(v.valor), `inputmode="decimal" ${trava}`)}${campo('vence', 'Vencimento do 1º boleto', v.vence, 'type="date"')}</div>${pode ? '' : '<p class="mute">A mensalidade quem muda é o consultor, no cartão.</p>'}
   <h3>O plano antigo</h3><div class="marcar vert">${Object.entries(CANC).map(([k, [n, t]]) => `<button type="button" data-vc="${k}"><span><b>${n}</b><small>${t}</small></span></button>`).join('')}</div>
   <div id="vAdv" hidden><div style="display:grid;gap:14px">${campo('custo', 'Mensalidade do plano que será cancelado (R$)', br(v.custo), `inputmode="decimal" data-r="dinheiro" ${trava}`)}<div><span class="rotg">Quanto das custas o cliente paga?</span><div class="marcar tres">${[[0, 'Nada'], [50, 'Metade'], [100, 'Tudo']].map(([n, t]) => `<button type="button" data-vp="${n}">${t}</button>`).join('')}</div></div></div></div><dl class="cta qt" id="vRes" hidden></dl>
   ${corrige ? campo('motivo', 'Motivo da correção', '', 'maxlength="200"') : `<p class="aj">O cliente vai para a Carteira. A comissão é liberada quando o 1º boleto for pago e comprovado.</p>`}<p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">${corrige ? 'Salvar correção' : 'Concluir venda'}</button></div></form>`), f = $('form', l);
  let k = v.cancel || '', pg = v.paga == null ? null : +v.paga; const ver = () => { $$('[data-vc]', f).forEach(b => b.setAttribute('aria-pressed', b.dataset.vc === k)); $$('[data-vp]', f).forEach(b => b.setAttribute('aria-pressed', +b.dataset.vp === pg)); $('#vAdv', f).hidden = k !== 'advogado'; const h = PAG.reais(f.custo.value), e = $('#vRes', f); e.hidden = k !== 'advogado' || !h || pg == null; if (!e.hidden) { const t = PAG.cent(+g.custas + h * +g.custas_taxa / 100), z = PAG.custas({ custas: { total: t, cliente: PAG.cent(t * pg / 100) } }, g); e.innerHTML = [['Custas', t], ['Cliente', z.cliente], ['TP', z.tp], [quem, -z.v]].map(([n, q]) => `<div><dt>${n}</dt><dd>${PAG.din(q || 0)}</dd></div>`).join(''); } $('.erro', f).textContent = ''; }; f.oninput = ver; ver();
  f.onclick = e => { const a = e.target.closest('[data-vc]'), b = e.target.closest('[data-vp]'); if (a) k = a.dataset.vc; if (b) pg = +b.dataset.vp; if (a || b) ver(); };
  f.onsubmit = async e => {
    e.preventDefault(); const er = (t, n) => { $('.erro', f).textContent = t; if (n) f[n].focus(); }, val = PAG.reais(f.valor.value), h = PAG.reais(f.custo.value), bt = $('.pe .p', f); if (!val) return er(pode ? 'Preencha a mensalidade.' : 'Falta a mensalidade. Peça para o consultor preencher no cartão.', 'valor'); if (!f.vence.value) return er('Preencha o vencimento do 1º boleto.', 'vence'); if (!k) return er('Diga como o plano antigo foi cancelado.'); if (k === 'advogado' && !h) return er('Preencha a mensalidade do plano que será cancelado.', 'custo'); if (k === 'advogado' && pg == null) return er('Escolha quanto das custas o cliente paga.'); if (corrige && !f.motivo.value.trim()) return er('Escreva o motivo da correção.', 'motivo');
    const q = { valor: val, custo: h || null, cancel: k, paga: k === 'advogado' ? pg : 0, vence: f.vence.value, ...(corrige ? { motivo: f.motivo.value.trim() } : {}) }; bt.disabled = true; const r = await tpSys[corrige ? 'vendaCorrigir' : 'vendaConcluir'](c.cliente_id, q).catch(() => ({ erro: 'Não deu certo. Tente de novo.' })); bt.disabled = false; if (r.erro) return er(r.erro);
    fecharLado(); avisar(corrige ? 'Venda corrigida.' : mai(c.cliente.nome) + ' entrou na Carteira. Agora é esperar o boleto.', { i: 'trophy' }); S.modo = ''; await carregar(); atualizar(); if (S.tela === 'rd') ficha(); if (S.tela === 'adm') telaAdm(); if (S.tela === 'pag') telaPag();
  };
}
/* ---------- os ganhos de quem vende: só os dele ---------- */
async function lerGanhos() { const r = await tpSys.meusGanhos().catch(() => null); if (r && !r.erro) S.gan = r.dados || null; }
function telaGanhos() {
  const G = S.gan; if (!G) { $('#palco').innerHTML = `<div class="tela">${vazio('clock', 'Carregando os seus ganhos')}</div>`; return; }
  if (G.sdr) return ganhosSdr(G);
  const p = G.pessoa, l = G.vendas.map(c => { const b = PAG.bonus(p, c, {}), k = PAG.custas(c, G.regras), pi = c.itens && c.itens.find(i => i.t === 'bonus'), pk = c.itens && c.itens.find(i => i.t === 'custas'), i = pi || { t: 'bonus', c: c.id, q: c.nome, em: PAG.dataSP(c.em), base: b.base, v: b.v, ...b.conta }; return { c, i: { ...i, em: PAG.dataSP(c.em) }, k: pk || { ...k, tipo: c.custas.tipo }, g: c.cancelou ? 'x' : c.pago_em ? 'pg' : c.boleto ? 'ok' : 'es' }; });
  const GR = [['es', 'Esperando o boleto', 'clock'], ['ok', 'No próximo pagamento', 'money'], ['pg', 'Já recebidas', 'check'], ['x', 'Canceladas', 'x']], soma = k => PAG.cent(l.filter(x => x.g === k).reduce((a, x) => a + x.i.v + (x.k.v || 0), 0));
  const rod = x => `<p class="gst">${x.g === 'es' ? `${ic(x.c.vence < hojeSP() ? 'alert' : 'cal', 17)}${x.c.vence < hojeSP() ? 'O boleto venceu em ' : 'O boleto vence em '}${diaBr(x.c.vence)}. Anexe o comprovante no cartão do cliente.<button class="b s" data-gan="${esc(x.c.id)}">Abrir cliente</button>` : x.g === 'ok' ? `${ic('check', 17)}Boleto comprovado em ${new Date(x.c.boleto).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : x.g === 'pg' ? `${ic('check', 17)}Paga em ${new Date(x.c.pago_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : `${ic('x', 17)}${x.c.estorno ? 'Comissão devolvida' : x.c.desconta == null ? 'O Tom ainda vai decidir' : x.c.desconta ? x.c.pago_em ? 'Será descontada no próximo pagamento' : 'Não será paga' : x.c.pago_em ? 'Já foi paga e não será descontada' : 'Será paga normalmente'}`}</p>`;
  $('#palco').innerHTML = `<div class="tela gan"><header class="cab"><div><h1>Meus ganhos</h1><p>Você recebe ${num3(p.pct)}% da mensalidade, uma vez por venda, depois de tirar ${num3(p.desconto)}% de NF. Só você e o Master veem esta página.</p></div></header>${l.length ? `<div class="gcs">${GR.slice(0, 3).map(([k, n, i]) => `<div class="vidro ${k}"><span>${ic(i, 18)}${n}</span><strong class="cl">${menos(soma(k))}</strong><small>${plural(l.filter(x => x.g === k).length, 'venda', 'vendas')}</small></div>`).join('')}</div><div class="corre gvs" style="display:block">${GR.map(([k, n]) => { const m = l.filter(x => x.g === k); return m.length ? `<h2 class="pgt">${n}</h2><div class="pgcs">${m.map(x => vendaPg(x.i, x.k, p, 'meu', rod(x))).join('')}</div>` : ''; }).join('')}</div>` : vazio('trophy', 'Nenhuma venda ainda', 'A venda aparece aqui quando o cliente sai da Implantação para a Carteira.')}</div>`;
}
/* o SDR vê o bônus de cada venda, sem a mensalidade do cliente */
function ganhosSdr(G) {
  const GR = [['es', 'Esperando o boleto', 'clock'], ['ok', 'No próximo pagamento', 'money'], ['pg', 'Já recebidas', 'check'], ['x', 'Canceladas', 'x']], l = G.vendas.map(v => ({ ...v, g: v.cancelou && (v.desconta || v.estorno) ? 'x' : v.pago_em ? 'pg' : v.boleto ? 'ok' : 'es' })), soma = k => PAG.cent(l.filter(x => x.g === k).reduce((a, x) => a + Number(x.v || 0), 0));
  const frase = v => v.g === 'es' ? 'O cliente ainda não pagou o primeiro boleto' : v.g === 'ok' ? 'Boleto pago em ' + new Date(v.boleto).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : v.g === 'pg' ? 'Você recebeu em ' + new Date(v.pago_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : v.estorno ? 'O cliente cancelou e o bônus foi devolvido' : 'O cliente cancelou';
  $('#palco').innerHTML = `<div class="tela gan"><header class="cab"><div><h1>Meus ganhos</h1><p>Uma vez por venda, depois que o cliente paga o primeiro boleto. Só você e o Master veem esta página.</p></div></header>${l.length ? `<div class="gcs">${GR.slice(0, 3).map(([k, n, i]) => `<div class="vidro ${k}"><span>${ic(i, 18)}${n}</span><strong class="cl">${menos(soma(k))}</strong><small>${plural(l.filter(x => x.g === k).length, 'venda', 'vendas')}</small></div>`).join('')}</div><div class="corre gvs" style="display:block">${GR.map(([k, n]) => { const m = l.filter(x => x.g === k); return m.length ? `<h2 class="pgt">${n}</h2><section class="vidro bl envd"><ul>${m.map(v => `<li><span class="ic">${ic('trophy', 22)}</span><span><strong>${MA(v.nome)}</strong><small>${frase(v)}</small></span><b class="cl">${menos(Number(v.v || 0))}</b></li>`).join('')}</ul></section>` : ''; }).join('')}</div>` : vazio('trophy', 'Nenhuma venda ainda', 'O bônus aparece aqui quando um cliente seu chega à Carteira.')}</div>`;
}
/* ---------- pagamentos: só Master. O Tom paga; o outro Master confere e ajusta as regras ---------- */
const NIV = { junior: 'Júnior', pleno: 'Pleno', senior: 'Sênior' }, hojeSP = () => PAG.dataSP(Date.now()), souTom = () => S.eu.membro === 'tom', decideFer = () => souTom() || !!S.eu.master;
const diaP = (s, o) => new Date(s + 'T12:00').toLocaleDateString('pt-BR', o || { day: 'numeric', month: 'long' }), curto = s => diaP(s, { day: '2-digit', month: '2-digit' });
const pagAbertos = () => S.pg.q ? PAG.abertos(S.pg.q, hojeSP()) : [], pagVencendo = () => S.eu && S.eu.master && S.pg.q ? pagAbertos().filter(x => x.total > 0 && x.faltam <= S.pg.q.regras.lembrar) : [];
async function carregarPag() { let r; try { r = await tpSys.pagQuadro(); } catch { r = { erro: 'Confira a internet.' }; } if (r && r.dados) { S.pg.q = r.dados; S.pg.falha = ''; } else S.pg.falha = (r && r.erro) || 'Não carregou.'; }
const vence = x => x.faltam < 0 ? ['atras', 'alert', x.faltam === -1 ? 'Venceu ontem' : `Venceu há ${-x.faltam} dias`] : !x.faltam ? ['hoje', 'clock', 'Pagar hoje'] : x.faltam === 1 ? ['hoje', 'clock', 'Pagar amanhã'] : ['', 'cal', `Faltam ${x.faltam} dias`];
const LIN = { fixo: ['Fixo', 'money'], vt: ['Vale-transporte', 'swap'], vr: ['Vale-refeição', 'heart'], bonus: ['Contrato', 'trophy'], extra: ['Ajuste', 'pen'], saldo: ['Ficou do pagamento anterior', 'undo'], leva: ['Passa para o próximo pagamento', 'skip'], estorno: ['Venda cancelada', 'undo'] };
const TIME = { vendas: 'Vendas', sdr: 'SDR' }, time = p => TIME[p.grupo] ? p.grupo : 'sdr', num3 = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 }), menos = v => (v < 0 ? '− ' : '') + PAG.din(Math.abs(v));
const linhaPg = (i, p) => { const [n, c] = LIN[i.t] || LIN.extra, t = i.t === 'bonus' ? MA(i.q) : i.t === 'fixo' ? (p && p.variavel === 'faixas' ? 'Ajuda de custo' : 'Fixo') : i.t === 'extra' ? esc(i.q) : i.t === 'estorno' ? MA(i.q) : n, d = i.t === 'bonus' ? [i.base ? PAG.din(i.base) + ' por mês' : 'Sem valor no cartão', i.quem && 'fechado por ' + prim(i.quem), i.em && 'em ' + curto(i.em)].filter(Boolean).join(', ') : i.t === 'vt' || i.t === 'vr' ? `${plural(i.n, 'dia útil', 'dias úteis')} de ${PAG.din(i.u)}` : i.t === 'fixo' ? i.q : i.t === 'estorno' ? 'O cliente cancelou. Volta a comissão já paga' : i.t === 'leva' ? 'Os descontos passaram do que havia a receber' : ''; return `<li class="${i.sem ? 'sem' : ''}">${ic(i.sem ? 'alert' : c, 18)}<span>${t}${d ? `<small>${esc(d)}</small>` : ''}</span>${i.sem ? `<button class="b s" data-pgc="${esc(i.c)}">Corrigir</button>` : `<b>${menos(i.v)}</b>`}</li>`; };
/* as custas em uma frase */
const fraseCustas = (k, p) => k.falta === 2 ? 'O cliente cancelou. O Tom decide se esta venda é paga' : k.falta ? 'Diga se teve e quem pagou' : !k.total ? (k.tipo === 'aviso' ? 'Não teve: cancelou por aviso prévio' : k.tipo === 'sem' ? 'Não teve: cliente sem plano anterior' : 'Não teve') : !k.resto ? `${PAG.din(k.total)}, o cliente paga tudo` : `${k.cliente ? `${PAG.din(k.total)}, o cliente paga ${PAG.din(k.cliente)}. Restam ${PAG.din(k.resto)}` : `${PAG.din(k.total)} pagos pela TP`}: ${PAG.din(k.tp)} da TP e ${PAG.din(-k.v)} de ${esc(prim(p.nome))}`;
/* uma venda com a conta aberta, na ordem em que se faz no papel */
const docDe = id => ((((S.pg.q || {}).contratos || []).find(z => z.id === id)) || {}).doc;
function vendaPg(i, k, p, vivo, rod) {
  const passo = (n, v, c = '') => `<div class="${c}"><dt>${n}</dt><dd>${v}</dd></div>`, tot = PAG.cent(i.v + (k ? k.v : 0));
  return `<article class="pgc${vivo && (i.sem || (k && k.falta)) ? ' pend' : ''}"><header><div><h4>${MA(i.q)}</h4><small>${p.alcance === 'proprias' && vivo !== 'meu' ? 'Boleto pago em ' : vivo === 'meu' ? 'Concluída em ' : 'Boleto pago em '}${curto(i.em)}${p.alcance !== 'proprias' && i.quem ? ' por ' + esc(prim(i.quem)) : ''}</small></div><b class="cl">${i.sem ? '' : menos(tot)}</b></header>
   ${i.sem ? `<div class="cst"><span>${ic('alert', 18)}<span><b>Sem valor no cartão</b><small>Sem ele não dá para calcular a comissão</small></span></span>${vivo ? `<button class="b" data-pgc="${esc(i.c)}">Corrigir no RD</button>` : ''}</div>` : i.liq == null ? '' : `<dl class="cta">${passo('Venda', PAG.din(i.base))}${passo(`${time(p) === 'vendas' ? 'NF' : 'IOF'}, ${num3(i.pd)}%`, '− ' + PAG.din(i.nf), 'm')}${passo('Sobra', PAG.din(i.liq), 'i')}${passo(`Comissão, ${num3(i.pct)}%`, PAG.din(i.v), 'f')}</dl>`}
   ${k ? `<div class="cst"><span>${ic(k.falta ? 'alert' : 'shield', 18)}<span><b>Custas do advogado</b><small>${fraseCustas(k, p)}</small></span></span>${k.v ? `<b>${menos(k.v)}</b>` : ''}${vivo === true ? k.falta === 2 ? `<button class="b" data-pgx2="${esc(i.c)}">Decidir</button>` : `<button class="b s" data-pgk="${esc(i.c)}">Corrigir</button>` : ''}</div>` : ''}${vivo === true && docDe(i.c) ? `<button class="b s vbol" data-pgb="${esc(docDe(i.c))}">${ic('doc', 18)}Ver boleto pago pelo cliente</button>` : ''}${rod || ''}</article>`;
}
/* a conta inteira de um pagamento: serve ao que está aberto e ao que já foi pago */
function contaPg(itens, p, vivo) {
  const com = itens.filter(i => i.t === 'bonus' && p.variavel === 'percentual' && (i.liq != null || i.sem)), solto = itens.filter(i => i.t !== 'custas' && !com.includes(i)), cst = i => itens.find(k => k.t === 'custas' && k.k === i.c), tv = com.reduce((a, i) => a + i.v + ((cst(i) || {}).v || 0), 0);
  return `<ul class="pgi">${solto.map(i => linhaPg(vivo ? i : { ...i, sem: 0 }, p)).join('')}${vivo && p.variavel === 'faixas' && !solto.some(i => i.t === 'bonus') ? `<li class="mute">${ic('trophy', 18)}<span>Nenhum contrato fechado neste período</span></li>` : ''}</ul>
  ${p.variavel === 'percentual' && (vivo || com.length) ? `<h3 class="pgt">${com.length ? plural(com.length, 'venda', 'vendas') : 'Nenhuma venda neste período'}${com.length ? `<b>${menos(PAG.cent(tv))}</b>` : ''}</h3><div class="pgcs">${com.map(i => vendaPg(i, cst(i), p, vivo)).join('')}</div>` : ''}`;
}
function telaPag() {
  const P = S.pg, ab = [['pagar', 'A pagar', 'money'], ['pagos', 'Pagos', 'check'], ['regras', 'Regras', 'gear']];
  $('#palco').innerHTML = `<div class="tela pag"><header class="cab"><div><h1>Pagamentos</h1><p id="pgres"></p></div><div class="fim"><div class="abas" role="tablist">${ab.map(([k, t, i]) => `<button role="tab" data-pg="${k}" aria-selected="${P.aba === k}">${ic(i, 18)}${t}</button>`).join('')}</div></div></header><div id="corpo" style="display:contents"></div></div>`;
  const k = $('#corpo'); if (!P.q) { k.innerHTML = vazio(P.falha ? 'alert' : 'clock', P.falha ? 'Os pagamentos não carregaram' : 'Carregando os pagamentos', esc(P.falha)); return; }
  $('#pgres').textContent = P.aba === 'regras' ? 'O que mudar aqui vale para o que ainda não foi pago' : `Pagamento nos dias ${P.q.regras.dias.join(', ').replace(/, (\d+)$/, ' e $1')}, ou no dia útil anterior`;
  (P.aba === 'pagos' ? pagPagos : P.aba === 'regras' ? pagRegras : pagPagar)(k);
}
const pagChave = x => x.pessoa.id + '|' + x.ini, pagFalta = x => ({ sem: x.itens.filter(i => i.sem).length, cus: x.itens.filter(i => i.falta).length });
function pagPagar(k) {
  const l = pagAbertos(), P = S.pg; if (!l.length) { const tem = P.q.pessoas.some(p => p.ativo); k.innerHTML = vazio(tem ? 'check' : 'userplus', tem ? 'Tudo pago' : 'Ninguém para pagar ainda', tem ? 'O próximo período aparece aqui assim que começar.' : 'Inclua as pessoas em Regras.'); return; }
  const rola = $$('[data-rola]').map(e => [e.dataset.rola, e.scrollTop]), gr = []; l.forEach(x => { const g = gr.find(z => z.v === x.vence); g ? g.l.push(x) : gr.push({ v: x.vence, l: [x] }); });
  const ordem = gr.flatMap(g => Object.keys(TIME).flatMap(t => g.l.filter(x => time(x.pessoa) === t))), x = ordem.find(z => pagChave(z) === P.sel) || ordem[0]; P.sel = pagChave(x);
  const soma = a => a.reduce((s, z) => s + z.total, 0), fora = [...new Set((P.q.contratos || []).filter(c => !c.vend && c.consultor && P.q.pessoas.some(p => time(p) === 'vendas' && p.ativo && PAG.dataSP(c.em) >= p.inicio)).map(c => prim(c.consultor)))];
  const agu = P.q.aguardando || [], linha = z => { const p = z.pessoa, f = pagFalta(z), n = z.itens.filter(i => i.t === 'bonus').length; return `<button class="pgr1${f.sem || f.cus ? ' pend' : ''}" data-pgs="${esc(pagChave(z))}" ${pagChave(z) === P.sel ? 'aria-current="true"' : ''}>${foto(p)}<span><b>${MA(p.nome)}</b><small>${f.sem ? plural(f.sem, 'contrato sem valor', 'contratos sem valor') : f.cus ? 'Venda cancelada: decidir' : n ? p.variavel === 'faixas' ? plural(n, 'contrato', 'contratos') : plural(n, 'venda', 'vendas') : p.variavel === 'nenhum' ? 'Só o fixo' : p.variavel === 'faixas' ? 'Nenhum contrato' : 'Nenhuma venda'}</small></span><strong>${PAG.din(z.total)}</strong></button>`; };
  k.innerHTML = `<div class="pgx"><nav class="vidro pgq" data-rola="q" aria-label="Pagamentos em aberto">${gr.map(g => { const [c, i, t] = vence(g.l[0]); return `<section class="pgd ${c}"><header><h2>${diaP(g.v, { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', '').replace(/^./, z => z.toUpperCase())}</h2><span class="ret ${c}">${ic(i, 16)}${t}</span><strong class="cl">${PAG.din(soma(g.l))}</strong></header>${Object.entries(TIME).map(([t2, n]) => { const m = g.l.filter(z => time(z.pessoa) === t2); return m.length ? `<h3>${n}<span>${PAG.din(soma(m))}</span></h3>${m.map(linha).join('')}` : ''; }).join('')}</section>`; }).join('')}${agu.length ? `<section class="pgd"><h3>Esperando o boleto do cliente<span>${agu.length}</span></h3>${agu.map(a => `<button class="pgr1 agu${!a.vence || a.vence < hojeSP() ? ' pend' : ''}" data-pgc="${esc(a.id)}">${ic(a.vence ? 'clock' : 'alert', 20)}<span><b>${MA(a.nome)}</b><small>${esc(prim(a.consultor))}, ${!a.vence ? 'falta registrar a venda' : a.vence < hojeSP() ? 'venceu em ' + curto(a.vence) : 'vence em ' + curto(a.vence)}</small></span></button>`).join('')}</section>` : ''}${fora.length ? `<p class="aj pgn">${ic('alert', 18)}<span>${esc(fora.join(', ').replace(/, ([^,]*)$/, ' e $1'))} ${fora.length > 1 ? 'fecharam contratos e não estão' : 'fechou contrato e não está'} em Regras com o e-mail de login.</span></p>` : ''}</nav>
  <section class="vidro pgv" aria-label="Pagamento de ${esc(x.pessoa.nome)}">${pagDetalhe(x)}</section></div>`;
  rola.forEach(([n, t]) => { const e = $(`[data-rola="${n}"]`); if (e) e.scrollTop = t; }); const a = $('#arqP'); if (a) a.onchange = () => { comprovante(a.files); };
}
function pagDetalhe(x) {
  const p = x.pessoa, f = pagFalta(x), a = S.pg.arq[pagChave(x)], aberto = x.fim >= hojeSP(), zero = !x.total, trava = f.sem || f.cus;
  return `<header>${foto(p)}<div><h2>${MA(p.nome)}</h2><small>${time(p) === 'vendas' ? 'Vendas' : p.variavel === 'faixas' ? 'SDR ' + NIV[p.nivel] : 'SDR'}, período de ${curto(x.de)} a ${curto(x.fim)}</small></div><button class="b s" data-pga="${esc(pagChave(x))}">${ic('pen', 18)}Ajustar</button></header>
   <div class="pgb" data-rola="${esc(S.pg.sel)}">${contaPg(x.itens, p, true)}</div>
   <footer><div class="pgtot"><span>Total${aberto && p.variavel !== 'nenhum' ? ' até agora' : ''}</span><strong class="cl">${PAG.din(x.total)}</strong></div>
   ${!souTom() ? `<p class="mute pgn">${ic('lock', 18)}Só o Tom confirma, com o comprovante anexado.</p>` : trava ? `<p class="pgn trv">${ic('alert', 18)}${f.sem ? 'Preencha o valor que falta para liberar o pagamento.' : 'Decida sobre a venda cancelada para liberar o pagamento.'}</p>` : zero ? `<p class="mute pgn">Nada a pagar neste período.</p><button class="b p" data-pgp="${esc(pagChave(x))}">${ic('check', 18)}Encerrar período</button>` :
    `<div class="solta comp${a ? ' tem' : ''}" id="dzP">${a ? `${ic('check', 20)}<span><b>${esc(a.name)}</b><small>${peso(a.size)}</small></span><button class="tr" data-pgx="${esc(pagChave(x))}" aria-label="Tirar o comprovante" title="Tirar">${ic('x', 17)}</button>` : `<label class="b s">${ic('clip', 20)}<span><b>Anexar comprovante</b><small>Escolha, arraste ou cole aqui</small></span><input type="file" id="arqP" accept=".pdf,.png,.jpg,.jpeg,.webp"></label>`}</div><button class="b p" data-pgp="${esc(pagChave(x))}" ${a ? '' : 'disabled'}>${ic('check', 18)}Confirmar pagamento</button>`}
   ${souTom() && !trava && aberto && p.variavel !== 'nenhum' ? '<p class="mute obs">O período ainda está aberto. O que fechar depois da confirmação entra no próximo pagamento.</p>' : ''}</footer>`;
}
function comprovante(fs) {
  const f = fs && fs[0]; if (!f || S.pg.mandando) return; if (!/\.(pdf|png|jpe?g|webp)$/i.test(f.name)) return avisar('O comprovante precisa ser PDF, PNG, JPG ou WEBP.', { mal: true }); if (!f.size) return avisar('O arquivo está vazio.', { mal: true }); if (f.size > 10485760) return avisar('O comprovante passa de 10 MB.', { mal: true });
  S.pg.arq[S.pg.sel] = f; telaPag(); const b = $('[data-pgp]'); if (b) b.focus({ preventScroll: true });
}
/* o cliente cancelou depois da venda: o Tom decide */
function pagDecidir(id) {
  const c = S.pg.q.contratos.find(z => z.id === id); if (!c) return; if (!souTom()) return avisar('Só o Tom decide o desconto.', { mal: true }); const sdr = c.sdr && S.pg.q.pessoas.find(p => p.id === c.sdr);
  const l = abrirLado(`<form novalidate><h2>${MA(c.nome)} cancelou</h2><p class="aj">Venda de ${esc(prim(c.consultor))}. Motivo: ${esc(c.motivo || 'não informado')}.</p><div class="marcar cusm"><button type="button" data-ds="1" aria-pressed="${c.desconta === true}">Descontar do consultor</button><button type="button" data-ds="0" aria-pressed="${c.desconta === false}">Não descontar</button></div><p class="aj" id="dsT"></p>${sdr ? `<div class="marcar"><button type="button" data-dss aria-pressed="${!!c.desconta_sdr}">${ic('userplus', 18)}Descontar também do SDR ${esc(prim(sdr.nome))}</button></div>` : ''}<p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Salvar</button></div></form>`), f = $('form', l);
  const pago = S.pg.q.pagamentos.some(x => x.pago_em && (x.itens || []).some(i => i.c === id)); let d = c.desconta, ds = !!c.desconta_sdr; const ver = () => { $$('[data-ds]', f).forEach(b => b.setAttribute('aria-pressed', d != null && (b.dataset.ds === '1') === d)); const x = $('[data-dss]', f); if (x) x.setAttribute('aria-pressed', ds); $('#dsT', f).textContent = d == null ? '' : d ? pago ? 'A comissão já paga volta como desconto no próximo pagamento.' : 'A comissão não será paga.' : pago ? 'A comissão já paga fica com ele.' : 'A comissão será paga normalmente.'; }; ver();
  f.onclick = e => { const b = e.target.closest('[data-ds]'); if (b) d = b.dataset.ds === '1'; if (e.target.closest('[data-dss]')) ds = !ds; ver(); };
  f.onsubmit = async e => { e.preventDefault(); if (d == null) { $('.erro', f).textContent = 'Escolha uma das opções.'; return; } const q = await tpSys.vendaDescontar(id, d, ds).catch(() => ({ erro: 'Não deu certo. Tente de novo.' })); if (q.erro) { $('.erro', f).textContent = q.erro; return; } fecharLado(); avisar('Decisão salva.'); await carregarPag(); menu(); telaPag(); };
}
function pagPagos(k) {
  const l = S.pg.q.pagamentos.filter(x => x.pago_em).sort((a, b) => Date.parse(b.pago_em) - Date.parse(a.pago_em)); if (!l.length) { k.innerHTML = vazio('check', 'Nenhum pagamento feito ainda'); return; } let mes = '';
  k.innerHTML = `<section class="vidro lista" style="flex:1"><div class="rol">${l.map(x => { const p = S.pg.q.pessoas.find(z => z.id === x.pessoa) || { nome: '' }, m = diaP(x.fim, { month: 'long', year: 'numeric' }), h = m !== mes ? `<h2 class="dia">${m.replace(/^./, z => z.toUpperCase())}, ${PAG.din(l.filter(z => diaP(z.fim, { month: 'long', year: 'numeric' }) === m).reduce((a, z) => a + +z.total, 0))}</h2>` : ''; mes = m; return h + `<details class="fe"><summary><span class="ic">${ic('check', 20)}</span><span><strong>${MA(p.nome)}</strong><small>${curto(x.ini)} a ${curto(x.fim)}, pago em ${new Date(x.pago_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}${x.quem ? ' por ' + esc(prim(x.quem)) : ''}</small></span><b class="cl" style="font-size:19px">${PAG.din(+x.total)}</b></summary><div class="pgb">${contaPg(x.itens, p)}<div class="bt">${x.comprovante ? `<button class="b" data-pgv="${esc(x.comprovante)}">${ic('doc', 18)}Ver comprovante</button>` : ''}${souTom() ? `<button class="b s" data-pgd="${esc(x.pessoa)}|${x.ini}">${ic('undo', 18)}Desfazer</button>` : ''}</div></div></details>`; }).join('')}</div></section>`;
}
const nCampo = (n, l, v, at = '') => campo(n, l, v == null ? '' : (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }), `inputmode="decimal" data-r="${/%/.test(l) ? 'pct' : 'dinheiro'}" ` + at), lerN = v => { const x = String(v).replace(/[^\d.,-]/g, ''); return parseFloat(x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x) || 0; };
/* feriados: o Tom decide quais contam como dia de trabalho */
function quadroFer(l) {
  const anos = [...new Set(l.map(f => f.dia.slice(0, 4)))]; if (!anos.includes(S.pg.ano)) S.pg.ano = anos.find(a => l.some(f => f.dia >= hojeSP() && f.dia.startsWith(a))) || anos[0]; const t = decideFer();
  return `<section class="vidro bl todo ferq"><header><div><h2>Feriados</h2><p class="aj">Trabalhou: conta no VT, no VR e no prazo da ADM. Pagamento que cai em feriado sai sempre no dia útil anterior.${t ? '' : ' Só o Tom e o Master mudam.'}</p></div><div class="marcar">${anos.map(a => `<button type="button" data-fano="${a}" aria-pressed="${a === S.pg.ano}">${a}</button>`).join('')}</div></header>
  <ul>${l.filter(f => f.dia.startsWith(S.pg.ano)).map(f => `<li class="${f.dia < hojeSP() ? 'foi' : ''}"><time datetime="${f.dia}"><b>${curto(f.dia)}</b><small>${diaP(f.dia, { weekday: 'long' })}</small></time><span>${esc(f.nome)}${f.facultativo ? '<small>Ponto facultativo</small>' : ''}</span><div class="duo" role="group" aria-label="${esc(f.nome)}"><button type="button" data-fer="${f.dia}" data-v="" aria-pressed="${!f.trabalha}" ${t ? '' : 'disabled'}>Folga</button><button type="button" data-fer="${f.dia}" data-v="1" aria-pressed="${!!f.trabalha}" ${t ? '' : 'disabled'}>Trabalha e recebe</button></div>${t && f.extra ? `<button type="button" class="b s" data-ferx="${f.dia}" aria-label="Apagar ${esc(f.nome)}" title="Apagar">${ic('trash', 17)}</button>` : '<i></i>'}</li>`).join('')}</ul>
  ${t ? `<form class="nota" id="fFer"><input class="in" type="date" name="d" required aria-label="Dia"><input class="in" name="n" maxlength="80" required placeholder="Nome do feriado" aria-label="Nome do feriado"><button class="b">${ic('plus', 18)}Incluir</button></form>` : ''}</section>`;
}
async function mudarFer(d, n, v) { if (await fazer(() => tpSys.feriadoSalvar(d, n, v), { t: v ? 'Conta como dia de trabalho.' : n ? 'Feriado incluído.' : 'Folga: não conta no VT e VR.', i: 'cal' })) { await carregarPag(); menu(); const y = ($('.corre') || {}).scrollTop; telaPag(); if ($('.corre')) $('.corre').scrollTop = y; const f = $(`[data-fer="${d}"][aria-pressed=true]`); f && f.focus({ preventScroll: true }); } }
function pagRegras(k) {
  const q = S.pg.q, g = q.regras, f = g.faixas, nf = v => (+v).toLocaleString('pt-BR', { maximumFractionDigits: 3 }), cel = (n, i) => `<td><input class="in" inputmode="decimal" data-r="dinheiro" name="${n}${i}" value="${nf(f[n][i])}" aria-label="${NIV[n]}, faixa ${i + 1}"></td>`;
  k.innerHTML = `<div class="corre pgr"><section class="vidro bl todo"><header><h2>Quem recebe</h2><button class="b" data-pge="novo">${ic('plus', 18)}Incluir pessoa</button></header>${q.pessoas.length ? Object.entries(TIME).map(([t, n]) => { const m = q.pessoas.filter(p => time(p) === t); return m.length ? `<h3 class="pgt">${n}</h3><ul class="pessoas">${m.map(p => `<li class="${p.ativo ? '' : 'off'}">${foto(p)}<span><b style="font-weight:600;font-size:16px">${MA(p.nome)}</b><small class="mute" style="display:block;font-size:14px">${esc([+p.fixo && PAG.din(+p.fixo) + ' por mês', +p.vt && 'VT ' + PAG.din(+p.vt), +p.vr && 'VR ' + PAG.din(+p.vr), p.variavel === 'faixas' ? 'bônus ' + NIV[p.nivel] : p.variavel === 'percentual' ? `${nf(p.pct)}% ${p.alcance === 'todas' ? 'de todas as vendas' : p.alcance === 'proprias' ? 'do que vende' : 'das vendas que vieram de SDR'}${+p.desconto ? `, depois de tirar ${nf(p.desconto)}% de ${t === 'vendas' ? 'NF' : 'IOF'}` : ''}` : ''].filter(Boolean).join(', '))}</small></span><span class="mute">${p.ativo ? '' : p.saiu_em ? 'Saiu em ' + curto(p.saiu_em) : 'Desativado'}</span><button class="b s" data-pge="${esc(p.id)}">${ic('pen', 18)}Editar</button></li>`).join('')}</ul>` : ''; }).join('') : '<p class="mute">Ninguém ainda.</p>'}</section>
  ${q.calendario ? quadroFer(q.calendario) : ''}
  <form id="fPg" class="todo pgf"><section class="vidro bl"><h2>Bônus do SDR por contrato</h2><p class="aj">Pelo valor mensal do contrato e pelo nível de quem trouxe.</p><table class="fx"><thead><tr><th>Nível</th><th><label>Até R$<input class="in" inputmode="decimal" data-r="dinheiro" name="l0" value="${nf(f.limites[0])}"></label></th><th><label>Até R$<input class="in" inputmode="decimal" data-r="dinheiro" name="l1" value="${nf(f.limites[1])}"></label></th><th id="ac">Acima</th></tr></thead><tbody>${Object.keys(NIV).map(n => `<tr><th>${NIV[n]}</th>${[0, 1, 2].map(i => cel(n, i)).join('')}</tr>`).join('')}</tbody></table></section>
  <section class="vidro bl"><h2>Custas do advogado</h2><p class="aj">O que o cliente não pagar é dividido entre a TP e quem vendeu. Vale para as próximas vendas.</p><div style="display:grid;gap:14px;margin-top:14px">${nCampo('custas', 'Valor fixo (R$)', g.custas)}${nCampo('custas_taxa', 'Mais: parte do plano cancelado (%)', g.custas_taxa)}${nCampo('custas_pct', 'Parte de quem vendeu (%)', g.custas_pct)}<p class="aj" id="cz2"></p></div></section>
  <section class="vidro bl"><h2>Datas</h2><div style="display:grid;gap:14px;margin-top:14px">${campo('dias', 'Dias do mês em que paga', g.dias.join(', '), 'data-r="lista" placeholder="15, 30"')}<p class="aj" id="dz2"></p>${campo('lembrar', 'Começar a lembrar quantos dias antes', g.lembrar, 'type="number" min="0" max="10"')}</div></section><div class="bt fimr"><button class="b p">${ic('check', 18)}Salvar regras</button><p class="erro" role="alert"></p></div></form></div>`;
  const ff = $('#fFer'); if (ff) ff.onsubmit = e => { e.preventDefault(); S.pg.ano = ff.d.value.slice(0, 4); mudarFer(ff.d.value, ff.n.value.trim(), false); };
  const fm = $('#fPg'), dd = () => fm.dias.value.split(/\D+/).filter(Boolean).map(Number), dica = () => { const n = new Set(dd()).size; $('#dz2').textContent = n > 1 ? `O fixo do mês é dividido em ${n} partes iguais. VT e VR seguem os dias úteis de cada período.` : 'O fixo do mês sai inteiro, em um pagamento só.'; $('#ac').textContent = 'Acima de R$ ' + fm.l1.value; const ct = PAG.cent(lerN(fm.custas.value) + 2000 * lerN(fm.custas_taxa.value) / 100), c = PAG.custas({ custas: { total: ct, cliente: 0 } }, { custas_pct: lerN(fm.custas_pct.value) }); $('#cz2').textContent = `Plano cancelado de R$ 2.000,00: custas de ${PAG.din(ct)}. Se o cliente não pagar nada, ${PAG.din(c.tp)} da TP e ${PAG.din(-c.v)} de quem vendeu.`; }; fm.oninput = dica; dica();
  fm.onsubmit = async e => { e.preventDefault(); const p = { dias: dd(), lembrar: Math.min(10, Math.max(0, fm.lembrar.value | 0)), custas: lerN(fm.custas.value), custas_taxa: lerN(fm.custas_taxa.value), custas_pct: lerN(fm.custas_pct.value), faixas: { limites: [lerN(fm.l0.value), lerN(fm.l1.value)] } }; for (const n in NIV) p.faixas[n] = [0, 1, 2].map(i => lerN(fm[n + i].value)); if (await fazer(() => tpSys.pagRegras(p), { t: 'Regras salvas.', i: 'gear' })) { document.activeElement.blur(); await carregarPag(); menu(); telaPag(); } };
}
function pagPessoa(id) {
  const p = S.pg.q.pessoas.find(x => x.id === id) || { grupo: 'vendas', nivel: 'junior', variavel: 'percentual', alcance: 'proprias', ativo: true, traz: true, inicio: hojeSP(), fixo: 0, vt: 0, vr: 0, pct: 0, desconto: 0 }, sel = (n, l, o, v) => `<label class="campo"><span>${l}</span><select class="in" name="${n}">${o.map(([a, b]) => `<option value="${a}" ${a === v ? 'selected' : ''}>${b}</option>`).join('')}</select></label>`;
  const l = abrirLado(`<form novalidate><h2>${p.id ? 'Editar ' + esc(p.nome) : 'Incluir pessoa'}</h2>${FOTOS.includes(p.membro) ? '' : `<div class="reto ftp"><span id="ftV">${foto(p)}</span><span>Foto</span><label class="b s">${ic('foto', 18)}Escolher<input type="file" id="ftA" accept=".png,.jpg,.jpeg,.webp" hidden></label></div>`}${campo('nome', 'Nome', p.nome, 'data-r="nome" maxlength="120"')}${campo('email', 'E-mail de login no programa', p.email, 'type="email"')}${sel('grupo', 'Time', Object.entries(TIME), time(p))}
   <div class="dois">${nCampo('fixo', 'Fixo por mês (R$)', p.fixo)}${campo('inicio', 'Conta a partir de', p.inicio, 'type="date"')}${nCampo('vt', 'VT por dia útil (R$)', p.vt)}${nCampo('vr', 'VR por dia útil (R$)', p.vr)}</div>
   <h3>Parte variável</h3>${sel('variavel', 'Como ganha', [['faixas', 'Bônus por contrato que trouxe'], ['percentual', 'Porcentagem sobre as vendas'], ['nenhum', 'Só o fixo']], p.variavel)}<div data-v="faixas">${sel('nivel', 'Nível', Object.entries(NIV), p.nivel)}</div>
   <div data-v="percentual" class="dois">${nCampo('desconto', 'Sai antes: NF ou IOF (%)', p.desconto)}${nCampo('pct', 'Comissão sobre o que sobra (%)', p.pct)}<div style="grid-column:1/-1">${sel('alcance', 'Quais vendas contam', [['proprias', 'As que a própria pessoa fechou'], ['sdr', 'As que vieram de um SDR'], ['todas', 'Todas as vendas']], p.alcance)}</div></div><p class="aj" id="ex" data-v="percentual"></p>
   <div class="marcar"><button type="button" data-sw="traz" aria-pressed="${!!p.traz}">${ic('userplus', 18)}Aparece como SDR no cadastro</button>${p.id ? `<button type="button" data-sw="ativo" aria-pressed="${!!p.ativo}">${ic('check', 18)}Ativo</button>` : ''}</div>
   <p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Salvar</button></div></form>`), f = $('form', l), sw = { traz: !!p.traz, ativo: !!p.ativo };
  const ver = () => { $$('[data-v]', f).forEach(e => e.hidden = e.dataset.v !== f.variavel.value); const b = PAG.bonus({ id: 1, variavel: 'percentual', alcance: 'todas', pct: lerN(f.pct.value), desconto: lerN(f.desconto.value) }, { dados: { valor: '1.000,00' } }); $('#ex', f).textContent = `Numa venda de R$ 1.000,00: menos ${PAG.din(b.conta.nf)}, sobram ${PAG.din(b.conta.liq)}. Recebe ${PAG.din(b.v)}.`; $('[data-sw=traz]', f).hidden = f.grupo.value === 'vendas'; }; f.grupo.onchange = () => { const v = f.grupo.value === 'vendas'; f.variavel.value = v ? 'percentual' : 'faixas'; f.alcance.value = v ? 'proprias' : 'sdr'; ver(); }; f.oninput = ver; ver(); let nova = ''; const fa = $('#ftA', f); if (fa) fa.onchange = async () => { try { nova = await miniatura(fa.files[0]); $('#ftV', f).innerHTML = foto({ foto: nova }); } catch { $('.erro', f).textContent = 'Esta foto não abriu. Use PNG, JPG ou WEBP.'; } };
  f.onclick = e => { const b = e.target.closest('[data-sw]'); if (b) { sw[b.dataset.sw] = !sw[b.dataset.sw]; b.setAttribute('aria-pressed', sw[b.dataset.sw]); } };
  const salvar = async () => { const v = { id: p.id || null, nome: f.nome.value.trim(), email: f.email.value.trim(), inicio: f.inicio.value || null, grupo: f.grupo.value, variavel: f.variavel.value, nivel: f.nivel.value, alcance: f.alcance.value, ...sw, traz: sw.traz && f.grupo.value !== 'vendas' }; ['fixo', 'vt', 'vr', 'pct', 'desconto'].forEach(n => { v[n] = lerN(f[n].value); }); const ruim = CAMPO.confere(f); if (ruim) { $('.erro', f).textContent = ruim.m; ruim.e.focus(); return; } const r = await tpSys.pagPessoa(v).catch(() => ({ erro: 'Não deu certo. Tente de novo.' })); if (r.erro) { $('.erro', f).textContent = r.erro; return; } if (nova) { const q = await tpSys.pagFoto(r.dados, nova).catch(() => ({ erro: 'A foto não foi salva.' })); if (q.erro) avisar(q.erro, { mal: true }); await lerFotos(); } fecharLado(); avisar('Salvo.'); await carregar(); telaPag(); };
  f.onsubmit = e => { e.preventDefault(); const deve = p.id && p.ativo && !sw.ativo && pagAbertos().filter(x => x.pessoa.id === p.id).reduce((a, x) => a + x.total, 0); if (deve && !f.dataset.ok) { f.dataset.ok = 1; $('.erro', f).textContent = `Ele continua na lista até receber o fixo dos dias trabalhados e as vendas que já concluiu. Hoje: ${PAG.din(deve)}. Salve de novo para confirmar.`; return; } salvar(); };
}
const pagAchar = v => { const [p, i] = v.split('|'); return pagAbertos().find(x => x.pessoa.id === p && x.ini === i); };
function pagAjuste(v) {
  const x = pagAchar(v); if (!x) return; const ex = x.extras.map(e => ({ ...e }));
  const l = abrirLado(`<form novalidate><h2>Ajustar ${esc(prim(x.pessoa.nome))}</h2><p class="aj">Período de ${curto(x.de)} a ${curto(x.fim)}</p>${+x.pessoa.vt || +x.pessoa.vr ? campo('dias', `Dias trabalhados (o calendário dá ${x.uteis})`, x.dias == null ? x.uteis : x.dias, 'type="number" min="0" max="31"') : ''}<h3>Acréscimos e descontos</h3><div id="exs" style="display:grid;gap:8px"></div><button type="button" class="b" id="maisE" style="justify-self:start">${ic('plus', 18)}Incluir valor</button><p class="aj">Para descontar, use o sinal de menos. Ex.: -50</p><p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Salvar</button></div></form>`), f = $('form', l);
  const des = () => { $('#exs', f).innerHTML = ex.map((e, i) => `<div class="exl"><input class="in" data-ed="${i}" maxlength="80" placeholder="Motivo" aria-label="Motivo" value="${esc(e.d)}"><input class="in" data-ev="${i}" data-r="ajuste" placeholder="R$" aria-label="Valor" value="${e.v === '' ? '' : String(e.v).replace('.', ',')}"><button type="button" class="b s" data-ex="${i}" aria-label="Tirar">${ic('x', 17)}</button></div>`).join(''); }; des();
  f.oninput = e => { const t = e.target; if (t.dataset.ed) ex[t.dataset.ed].d = t.value; if (t.dataset.ev) ex[t.dataset.ev].v = t.value; }; f.onclick = e => { const b = e.target.closest('[data-ex]'); if (b) { ex.splice(+b.dataset.ex, 1); des(); } if (e.target.closest('#maisE')) { ex.push({ d: '', v: '' }); des(); $(`[data-ed="${ex.length - 1}"]`, f).focus(); } };
  f.onsubmit = async e => { e.preventDefault(); const n = f.dias ? f.dias.value === '' ? null : +f.dias.value : null; if (n != null && (n < 0 || n > 31)) { $('.erro', f).textContent = 'Confira os dias.'; return; } const r = await tpSys.pagAjustar(x.pessoa.id, x.ini, n === x.uteis ? null : n, ex.map(z => ({ d: z.d.trim(), v: lerN(z.v) })).filter(z => z.v)).catch(() => ({ erro: 'Não deu certo. Tente de novo.' })); if (r.erro) { $('.erro', f).textContent = r.erro; return; } fecharLado(); avisar('Ajuste salvo.'); await carregarPag(); menu(); telaPag(); };
}
function cliquePag(b) {
  let x;
  if ((x = b('[data-pg]'))) { S.pg.aba = x.dataset.pg; telaPag(); return true; }
  if ((x = b('[data-ferx]'))) { const d = x.dataset.ferx; fazer(() => tpSys.feriadoApagar(d), { t: 'Feriado apagado.', i: 'trash' }).then(async ok => { if (ok) { await carregarPag(); menu(); telaPag(); } }); return true; }
  if ((x = b('[data-fano]'))) { S.pg.ano = x.dataset.fano; telaPag(); return true; }
  if ((x = b('[data-fer]'))) { if (x.getAttribute('aria-pressed') !== 'true') mudarFer(x.dataset.fer, '', !!x.dataset.v); return true; }
  if ((x = b('[data-pge]'))) { pagPessoa(x.dataset.pge); return true; }
  if ((x = b('[data-pga]'))) { pagAjuste(x.dataset.pga); return true; }
  if ((x = b('[data-pgc]'))) { const id = x.dataset.pgc; const c = achar(id); if (!c) { avisar('O cliente não abriu.', { mal: true }); return true; } abreCart(id); return true; }
  if ((x = b('[data-pgs]'))) { S.pg.sel = x.dataset.pgs; telaPag(); const y = $('[data-pgs][aria-current]'); if (y) y.focus({ preventScroll: true }); return true; }
  if ((x = b('[data-pgk]'))) { const z = S.pg.q.contratos.find(y => y.id === x.dataset.pgk); if (z) formVenda({ cliente_id: z.id, cliente: { nome: z.nome, consultor: { nome: z.consultor } }, dados: {} }, 1, { valor: PAG.reais(z.dados.valor), custo: z.custo, cancel: z.cancel, paga: z.paga, vence: z.vence }); return true; }
  if ((x = b('[data-pgx2]'))) { pagDecidir(x.dataset.pgx2); return true; }
  if ((x = b('[data-pgb]'))) { fazer(() => tpEco.abrirDoc(x.dataset.pgb)); return true; }
  if ((x = b('[data-pgx]'))) { delete S.pg.arq[x.dataset.pgx]; telaPag(); return true; }
  if ((x = b('[data-pgv]'))) { fazer(() => tpEco.abrirComprovante(x.dataset.pgv)); return true; }
  if ((x = b('[data-pgp]'))) { pagConfirmar(x.dataset.pgp, x); return true; }
  if ((x = b('[data-pgd]'))) { const [p, i] = x.dataset.pgd.split('|'); confirmar('Desfazer este pagamento?', 'Ele volta para A pagar, é calculado de novo com as regras de hoje e o comprovante é apagado.', 'Desfazer', async () => { if (await fazer(() => tpSys.pagDesfazer(p, i), { t: 'Pagamento voltou para A pagar.', i: 'undo' })) { await carregarPag(); menu(); telaPag(); } }); return true; }
  return false;
}
async function pagConfirmar(ch, bt) {
  const g = pagAchar(ch), a = S.pg.arq[ch]; if (!g || S.pg.mandando || (g.total && !a)) return; S.pg.mandando = true; bt.disabled = true; bt.lastChild.textContent = g.total ? 'Enviando comprovante' : 'Encerrando';
  const x = { pessoa: g.pessoa.id, ini: g.ini, fim: g.fim, vence: g.vence, itens: g.itens, total: g.total }, certo = await fazer(async () => tpSys.pagPagar(x, a ? a.name : '', a ? new Uint8Array(await a.arrayBuffer()) : null), { t: g.total ? `Pagamento de ${prim(g.pessoa.nome)} confirmado.` : 'Período encerrado.', i: 'money' });
  S.pg.mandando = false; if (certo) { delete S.pg.arq[ch]; S.pg.sel = ''; await carregarPag(); menu(); } if (S.tela === 'pag') telaPag();
}

/* ---------- chat em todas as telas ---------- */
const naoLi = () => S.ch.l.reduce((t, c) => t + (c.nao_lidas || 0), 0);
function chat() {
  if (S.eu && !$('#menu').hidden) menu();
  let e = $('#chat'); const H = S.ch; if (!S.eu || !S.config || S.tela === 'email') { H.ab = false; e && e.remove(); return; } if (!e) { e = document.createElement('div'); e.id = 'chat'; document.body.append(e); }
  if (!H.ab) { e.className = ''; e.innerHTML = ''; return; }
  const era = e.className === 'ab', tx = $('#chT') ? $('#chT').value : '', foco = document.activeElement && document.activeElement.id === 'chT'; e.className = 'ab';
  if (!H.com) {
    const g = S.equipe.filter(p => p.id !== S.eu.id).map(p => ({ p, c: H.l.find(c => c.com === p.id) })).sort((a, b) => (Date.parse(b.c && b.c.ultima_em) || 0) - (Date.parse(a.c && a.c.ultima_em) || 0) || a.p.nome.localeCompare(b.p.nome));
    e.innerHTML = `<section role="dialog" aria-label="Chat"><header><h2>Chat</h2><button data-ch="fecha" aria-label="Fechar o chat">${ic('x')}</button></header><div class="gl">${g.map(({ p, c }) => `<button data-ch="com:${esc(p.id)}">${foto(p)}<span><b>${MA(p.nome)}</b><small>${c && c.ultima ? (c.ultima_minha ? 'Você: ' : '') + esc(c.ultima) : (PAPEL[p.papel] || [''])[0]}</small></span>${c && c.nao_lidas ? `<span class="n">${c.nao_lidas}</span>` : ''}</button>`).join('') || '<p class="mute">Ninguém mais com acesso ainda.</p>'}</div></section>`; return;
  }
  const p = S.equipe.find(x => x.id === H.com) || { nome: '' }; let dia = '';
  e.innerHTML = `<section role="dialog" aria-label="Conversa com ${esc(p.nome)}"><header><button data-ch="lista" aria-label="Voltar para as conversas">${ic('left')}</button>${foto(p)}<h2>${MA(p.nome)}</h2><button data-ch="fecha" aria-label="Fechar o chat">${ic('x')}</button></header><div class="ms" id="chM">${!H.m ? '<p class="mute">Carregando</p>' : H.m.map(m => { const d = quando(m.criada_em).split(', ')[0], h = d !== dia ? `<p class="di">${d}</p>` : ''; dia = d; return h + `<div class="${m.autor === S.eu.id ? 'eu' : ''}"><p>${esc(m.texto)}</p><small>${hora(new Date(m.criada_em))}${m.autor === S.eu.id && m.lida_em ? ', lida' : ''}</small></div>`; }).join('') || '<p class="mute">Comece a conversa.</p>'}</div><form id="chF"><input class="in" id="chT" maxlength="4000" autocomplete="off" placeholder="Escrever mensagem" aria-label="Escrever mensagem"><button class="b p" aria-label="Enviar">${ic('envia')}</button></form></section>`;
  const i = $('#chT'), ms = $('#chM'); i.value = tx; ms.scrollTop = ms.scrollHeight; if (foco || !era || H.novo) i.focus(); H.novo = false;
  $('#chF').onsubmit = async ev => { ev.preventDefault(); const v = i.value.trim(); if (!v || !H.id) return; i.value = ''; const r = await tpSys.enviarMensagem(H.id, v); if (r && r.erro) { if ($('#chT')) $('#chT').value = v; return avisar(r.erro, { mal: true }); } lerMs(); };
}
async function lerChat() { const r = await tpSys.conversas(); if (r && r.dados) { const a = JSON.stringify(S.ch.l); S.ch.l = r.dados; if (a !== JSON.stringify(r.dados)) S.ch.ab && S.ch.com ? menu() : chat(); } }
async function lerMs() { const H = S.ch, id = H.id; if (!id) return; const r = await tpSys.mensagens(id); if (H.id !== id || !r || !r.dados) return; H.m = r.dados.slice().reverse(); chat(); if (H.ab && S.tela !== 'email' && H.m.some(m => m.autor !== S.eu.id && !m.lida_em)) { await tpSys.marcarLidas(id); lerChat(); } }
async function conversar(p) { const H = S.ch; Object.assign(H, { ab: true, com: p, id: null, m: null, novo: true }); chat(); const r = await tpSys.abrirConversa(p); if (H.com !== p) return; if (!r || r.erro) { H.com = null; chat(); return avisar((r && r.erro) || 'A conversa não abriu.', { mal: true }); } H.id = r.dados; lerMs(); }
function cliqueChat(b) { const x = b('[data-ch]'), H = S.ch; if (!x) return; const [k, v] = x.dataset.ch.split(':'); if (k === 'com') return conversar(v); if (k === 'fecha') H.ab = false; if (k === 'lista' || k === 'fecha') Object.assign(H, { com: null, id: null, m: null }); chat(); lerChat(); }
function chegou(m) { if (S.ch.ab && S.ch.id === m.conversa_id) return lerMs(); lerChat(); if (m.autor !== S.eu.id && S.tela !== 'email') avisar(prim(m.autor_nome || 'Colega') + ': ' + String(m.texto || '').slice(0, 90), { i: 'chat', rot: 'Abrir', acao: () => conversar(m.autor) }); }

/* ---------- acessos (Master) ---------- */
async function acessos(k) {
  const M = [['rd', 'Ver clientes no RD', 'Todos', 'Todos', 'Todos', 'Só os dele', 'Depois, só a etapa'], ['userplus', 'Cadastrar cliente', 1, 1, 1, 1, 1], ['share', 'Distribuir e trocar consultor', 1, 1, 0, 'Gestora dos SDRs', 'Envia os dele'], ['phone', 'Registrar ligação e retorno', 'Todos', 'Todos', 'Todos', 'Só os dele', 'Até distribuir'], ['skip', 'Pular etapa, com motivo', 1, 1, 'Da Documentação em diante', 1, 0], ['trophy', 'Ver a Carteira', 1, 0, 1, 0, 0], ['mail', 'Usar o E-mails, com todos os modelos', 1, 1, 1, 1, 1], ['clip', 'Guardar documentos no cliente', 'Todos', 'Todos', 'Todos', 'Só os dele', 'Até distribuir'], ['inbox', 'Painel da Administração', 1, 0, 1, 0, 0], ['chart', 'Ver o Analítico', 'Equipe toda', 'Equipe toda', 'Equipe toda', 'Só o dele', 'Só o dele'], ['trash', 'Excluir cliente', 1, 0, 0, 0, 0], ['key', 'Mudar acessos', 1, 0, 0, 0, 0]];
  const cel = v => v === 1 ? `<span class="sn sim">${ic('check', 16)}Sim</span>` : v === 0 ? `<span class="sn nao">${ic('minus', 16)}Não</span>` : `<span class="sn ${/^(Todos|Equipe)/.test(v) ? 'sim' : ''}">${ic(/^(Todos|Equipe)/.test(v) ? 'check' : 'person', 16)}${v}</span>`;
  k.innerHTML = `<div class="corre"><section class="vidro bl todo"><header><h2>Pessoas</h2><button class="b" id="addP">${ic('userplus', 19)}Incluir pessoa</button></header><ul class="pessoas" id="pess" style="margin-top:10px"><li class="mute">Carregando</li></ul></section><section class="vidro bl todo"><h2>Quem vê e faz o quê</h2><table style="margin-top:8px"><thead><tr>${['O que pode fazer', 'Master', 'Gestor', 'ADM', 'Consultor', 'SDR'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${M.map(([i, n, ...v]) => `<tr><th scope="row"><span class="quem" style="font-size:15px">${ic(i)}${n}</span></th>${v.map(x => `<td>${cel(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></section></div>`;
  $('#addP').onclick = () => pessoa(); const r = await tpSys.rdEquipe(), u = $('#pess'); if (!u) return; if (r.erro) { u.innerHTML = `<li class="erro">${esc(r.erro)}</li>`; return; }
  S.acessos = r.dados; u.innerHTML = r.dados.map((p, i) => `<li class="${p.ativo ? '' : 'off'}">${foto(p)}<span><b style="font-weight:600">${MA(p.nome)}</b><br><span class="mute">${esc(p.email)}${p.tem_login ? '' : '. Falta criar o login no Supabase'}</span></span><span class="sn ${p.master ? 'sim' : ''}">${ic(p.master ? 'shield' : (PAPEL[p.papel] || [0, 'person'])[1], 16)}${!p.ativo ? 'Sem acesso' : p.master ? 'Master' : p.lider_sdr ? 'Consultora, gestora dos SDRs' : (PAPEL[p.papel] || [p.papel])[0]}</span><button class="b s" data-p="${i}">${ic('pen', 18)}Mudar</button></li>`).join('');
}
function pessoa(p) {
  const l = abrirLado(`<form novalidate><h2>${p ? 'Mudar acesso' : 'Incluir pessoa'}</h2>${campo('nome', 'Nome', p && p.nome, 'data-r="nome" maxlength="120"')}${campo('email', 'E-mail de login', p && p.email, 'type="email"' + (p ? ' readonly' : ''))}<h3>Perfil</h3><div class="marcar">${Object.entries(PAPEL).map(([x, [n, i]]) => `<button type="button" data-pp="${x}" aria-pressed="${p ? p.papel === x : x === 'consultor'}">${ic(i, 18)}${n}</button>`).join('')}</div><div class="marcar"><button type="button" data-lig="ativo" aria-pressed="${p ? p.ativo : true}">${ic('check', 18)}Acesso ligado</button><button type="button" data-lig="master" aria-pressed="${!!(p && p.master)}">${ic('shield', 18)}Master</button><button type="button" data-lig="lider" aria-pressed="${!!(p && p.lider_sdr)}">${ic('share', 18)}Gestora dos SDRs</button></div><p class="mute" id="lidT">Gestora dos SDRs vale para consultor: vê e distribui os clientes que vieram deles.</p>${S.eu.master ? `<h3>Telefone</h3><div class="dois">${campo('ramal', 'Ramal', p && p.ramal, 'inputmode="numeric" maxlength="6" placeholder="Ex.: 1004"')}${campo('did', 'Número (DID)', p && p.did, 'inputmode="tel" placeholder="Com DDD"')}</div>${campo('whatsapp', 'WhatsApp', p && p.whatsapp, 'inputmode="tel" placeholder="Com DDD"')}` : ''}${p && p.tem_login ? '' : '<p class="mute">Depois de salvar, crie o login com este e-mail em Supabase, Authentication, Users.</p>'}<p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Salvar</button></div></form>`), f = $('form', l);
  f.onclick = e => { const a = e.target.closest('[data-pp]'), b = e.target.closest('[data-lig]'); if (a) $$('[data-pp]', f).forEach(x => x.setAttribute('aria-pressed', x === a)); if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); };
  f.onsubmit = async e => { e.preventDefault(); const lig = n => $(`[data-lig=${n}]`, f).getAttribute('aria-pressed') === 'true', r = await tpSys.rdEquipeSalvar({ nome: f.nome.value, email: f.email.value, membro: p ? p.membro : '', papel: $('[data-pp][aria-pressed=true]', f).dataset.pp, ativo: lig('ativo'), master: lig('master'), lider_sdr: lig('lider'), ...(S.eu.master ? { ramal: f.ramal.value.trim(), did: f.did.value.trim(), whatsapp: f.whatsapp.value.trim() } : {}) }); if (r.erro) { const e = $('.erro', f); e.textContent = r.erro; const q = p && /^Redistribua/.test(r.erro) && S.equipe.find(x => x.email === p.email); if (q) { e.insertAdjacentHTML('beforeend', ` <button type="button" class="b s" id="verAb">${ic('cards', 18)}Ver clientes</button>`); $('#verAb').onclick = () => { fecharLado(); S.aba = 'clientes'; S.quem = q.id; S.q = ''; S.sel = null; telaRd(); }; } return; } fecharLado(); avisar('Acesso salvo.'); S.equipe = (await tpSys.equipe()).dados || S.equipe; if (S.aba === 'acessos') telaRd(); };
}

/* ---------- retornos que venceram: um aviso por cartão ---------- */
function conferirAtrasos() {
  let v; try { v = new Set(JSON.parse(localStorage.getItem('rd-avisados') || '[]')); } catch { v = new Set(); }
  const meus = S.lista.filter(c => atrasado(c) && ((dono(c) && dono(c).id === S.eu.id) || (S.eu.papel === 'sdr' && !dono(c)))), nv = meus.filter(c => !v.has(c.cliente_id + c.retorno_em)); if (!nv.length) return;
  tpEco.aviso(nv.length === 1 ? 'Hora de retornar: ' + mai(nv[0].cliente.nome) : plural(nv.length, 'retorno venceu', 'retornos venceram'), 'Abra o RD para ver.');
  try { localStorage.setItem('rd-avisados', JSON.stringify([...v, ...nv.map(c => c.cliente_id + c.retorno_em)].slice(-300))); } catch {}
}

/* ---------- telefone: ligar, barra da chamada, resultado, registrar e ouvir ---------- */
S.tel = { pend: [], ligs: {} };
const RESL = [['conversou', 'Conversou', 'chat'], ['nao_atendeu', 'Não atendeu', 'phone'], ['caixa', 'Caixa postal', 'mail'], ['errado', 'Número errado', 'x'], ['retornar', 'Retornar', 'cal'], ['nao_ligar', 'Não ligar mais', 'minus']];
const RESN = Object.fromEntries(RESL.map(([k, n]) => [k, n]));
const tempoTel = s => s == null ? '—' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const foneTel = n => { const d = String(n || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(n || ''); };
let telRel = null, telTec = false;
async function telIniciar() { const ok = await Telefone.iniciar(); await telPendentes(); if (ok) { telFicha(); if (S.tela === 'rd') abasRd(); } }
const telFicha = () => { const c = S.tela === 'rd' && achar(S.sel); if (c && $('#resto') && !editando()) resto(c); };
async function telLigar(num, c) {
  try { await Telefone.ligar(num, { cliente: c ? c.cliente_id : null, nome: c ? c.cliente.nome : '' }); telBarra(); }
  catch (e) { avisar((e && e.message) || 'A ligação não começou. Tente de novo.', { mal: true }); }
}
function telBarra() {
  let b = $('#telbar'); const L = Telefone.atual;
  if (!L) { if (b) { if (calmo.matches) b.remove(); else { b.classList.add('sai'); b.inert = true; setTimeout(() => b.remove(), 170); } } clearInterval(telRel); telRel = null; telTec = false; return; }
  if (b && b.classList.contains('sai')) { b.remove(); b = null; }
  if (!b) { b = document.createElement('div'); b.id = 'telbar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Ligação em andamento'); document.body.append(b); }
  const chega = L.dir === 'entrada' && L.estado === 'chegando'; b.dataset.estado = L.estado;
  b.innerHTML = `<span class="telic">${ic('phone', 20)}</span><span class="telq"><b>${MA(L.nome || (chega ? 'Ligação chegando' : 'Ligação'))}</b><small>${esc(foneTel(L.numero))}</small></span><span class="telst" data-e="${L.estado}">${{ discando: 'Discando', tocando: 'Tocando', falando: 'Em ligação', chegando: 'Chegando' }[L.estado] || ''}</span><span class="teltempo" aria-live="off">${telTempo(L)}</span>
  <span class="telpro"><small>Protocolo</small><b class="telprot">${esc(L.protocolo)}</b></span><button data-tel="copiar" aria-label="Copiar o protocolo" title="Copiar o protocolo">${ic('copiar', 18)}</button>` +
  (chega ? `<button class="tbok" data-tel="atender">${ic('phone', 18)}Atender</button><button class="tbfim" data-tel="desligar">${ic('x', 18)}Recusar</button>` :
  `<button data-tel="mudo" aria-pressed="${!!L.mudo}">${ic(L.mudo ? 'micx' : 'mic', 18)}${L.mudo ? 'Sem som' : 'Mudo'}</button><button data-tel="teclado" aria-pressed="${telTec}">${ic('teclado', 18)}Teclado</button><button class="tbfim" data-tel="desligar">${ic('x', 18)}Desligar</button>`) +
  (telTec && !chega ? `<div class="teltec">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map(d => `<button data-dig="${d}">${d}</button>`).join('')}</div>` : '');
  if (!telRel) telRel = setInterval(() => { const L2 = Telefone.atual, t = $('#telbar .teltempo'); if (L2 && t) t.textContent = telTempo(L2); }, 1000);
}
const telTempo = L => L.estado === 'falando' ? tempoTel(Math.round((Date.now() - L.atendeu) / 1000)) : L.estado === 'chegando' ? 'Chamando você' : 'Chamando';
async function telClique(x) {
  const k = x.dataset.tel, L = Telefone.atual; if (!L) return telBarra();
  if (x.dataset.dig) return Telefone.tecla(x.dataset.dig);
  if (k === 'copiar') { await tpEco.copiar(L.protocolo); return avisar('Protocolo copiado.'); }
  if (k === 'mudo') { Telefone.mudo(); return telBarra(); }
  if (k === 'teclado') { telTec = !telTec; return telBarra(); }
  if (k === 'atender') return Telefone.atender();
  if (k === 'desligar') return Telefone.encerrar();
}
/* ligação sem resultado fica num aviso até a pessoa marcar */
async function telPendentes() { let r; try { r = await tpSys.ligPendentes(); } catch { r = null; } if (r && r.dados) { const ja = new Set(S.tel.pend.map(p => p.id)); r.dados.forEach(l => { if (!ja.has(l.id) && !(Telefone.atual && Telefone.atual.id === l.id)) S.tel.pend.push({ id: l.id, protocolo: l.protocolo, numero: l.numero, duracao: l.duracao_s, cliente: l.cliente_id, nome: l.cliente_id && achar(l.cliente_id) ? achar(l.cliente_id).cliente.nome : '' }); }); } telPill(); }
function telPill() {
  let b = $('#telpend'); const n = S.tel.pend.length;
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('button'); b.id = 'telpend'; document.body.append(b); }
  b.innerHTML = `${ic('alert', 18)}<span>${n === 1 ? 'Ligação ' + esc(S.tel.pend[0].protocolo) + ' sem resultado' : plural(n, 'ligação sem resultado', 'ligações sem resultado')}</span><b>Marcar</b>`;
}
const telAbrirPend = () => S.tel.pend[0] && telResultado(S.tel.pend[0]);
function telResultado(L) {
  let esc0 = '', conf = false;
  const l = abrirLado(`<form id="telres" class="telres" novalidate><h2>Como foi a ligação?</h2><p class="telsub">${L.causa === 'queda' ? `<span class="telcaiu">${ic('alert', 17)}A ligação caiu.</span> ` : '<span class="telst" data-e="fim">Encerrada</span> '}${L.nome ? MA(L.nome) + ' · ' : ''}${esc(foneTel(L.numero))} · ${tempoTel(L.duracao)}<br>Protocolo <b>${esc(L.protocolo)}</b></p>
  <div class="marcar telops" role="group" aria-label="Resultado">${RESL.map(([k, n, i]) => `<button type="button" data-res="${k}" aria-pressed="false">${ic(i, 18)}${n}</button>`).join('')}</div>
  <label class="campo" id="telq" hidden><span>Retornar em</span><input class="in" type="datetime-local" name="quando"></label>
  <label class="campo"><span>Anotação (opcional)</span><textarea class="in" name="nota" maxlength="2000" rows="3"></textarea></label>
  <p class="erro" role="alert"></p><div class="pe" id="telpe"></div></form>`), f = $('#telres', l), er = $('.erro', f);
  $('.fundo', l).onclick = null; /* só fecha depois de escolher */
  const pe = () => { $('#telpe', f).innerHTML = conf ? `<p class="telconf">Este número não recebe mais ligações da TP.</p><button type="button" class="b s" data-tel="nao">Voltar</button><button type="button" class="b r" data-tel="sim">Não ligar mais</button>` : `<button type="button" class="b p" data-tel="salvar">Salvar resultado</button>`; };
  pe();
  f.onsubmit = e => e.preventDefault();
  f.onclick = async e => {
    const r = e.target.closest('[data-res]'), t = e.target.closest('[data-tel]');
    if (r) { esc0 = r.dataset.res; $$('[data-res]', f).forEach(z => z.setAttribute('aria-pressed', z === r)); $('#telq', f).hidden = esc0 !== 'retornar'; er.textContent = ''; if (conf) { conf = false; pe(); } return; }
    if (!t) return; const k = t.dataset.tel;
    if (k === 'nao') { conf = false; return pe(); }
    if (!esc0) { er.textContent = 'Escolha o resultado da ligação.'; return; }
    let q = null; if (esc0 === 'retornar') { const d = new Date(f.quando.value); if (!f.quando.value || isNaN(d)) { er.textContent = 'Escolha quando retornar.'; f.quando.focus(); return; } q = d.toISOString(); }
    if (esc0 === 'nao_ligar' && k === 'salvar') { conf = true; return pe(); }
    t.disabled = true; let x; try { x = await tpSys.ligacaoResultado(L.id, esc0, q, f.nota.value.trim() || null); } catch { x = { erro: 'Não salvou. Confira a internet e tente de novo.' }; } t.disabled = false;
    if (!x || x.erro) { er.textContent = (x && x.erro) || 'Não salvou. Tente de novo.'; return; }
    S.tel.pend = S.tel.pend.filter(p => p.id !== L.id); telPill(); fecharLado(true); avisar('Resultado salvo: ' + RESN[esc0].toLowerCase() + '.', { i: 'phone' }); if (S.tela === 'rd' && S.aba === 'listas') carregarListas();
    if (L.cliente) { delete S.tel.ligs[L.cliente]; if (S.sel === L.cliente) { historico(L.cliente); telHistorico(L.cliente); } recarregar(); }
  };
}
/* WhatsApp ou celular: anota o resultado e gera o protocolo. ADM e TP Select dizem a operadora e o assunto */
function telRegistrar(c) {
  const adm = souAdm() && !distribuo();
  const l = abrirLado(`<form id="telreg" novalidate><h2>Registrar ligação</h2>${c ? `<p class="telsub">${MA(c.cliente.nome)}</p>` : ''}<h3>Por onde</h3><div class="marcar tres" role="group" aria-label="Por onde"><button type="button" data-canal="whatsapp" aria-pressed="false">${ic('chat', 18)}WhatsApp</button><button type="button" data-canal="celular" aria-pressed="false">${ic('phone', 18)}Celular</button></div>
  ${campo('numero', 'Número', c ? c.cliente.telefone : '', 'inputmode="tel" placeholder="Com DDD"')}${adm || !c ? `<div class="dois">${campo('operadora', 'Operadora', '', 'maxlength="60" placeholder="Ex.: SulAmérica"')}${campo('assunto', 'Assunto', '', 'maxlength="200"')}</div>` : ''}
  <h3>Resultado</h3><div class="marcar telops" role="group" aria-label="Resultado">${RESL.map(([k, n, i]) => `<button type="button" data-res="${k}" aria-pressed="false">${ic(i, 18)}${n}</button>`).join('')}</div>
  <label class="campo"><span>Anotação (opcional)</span><textarea class="in" name="nota" maxlength="2000" rows="3"></textarea></label><p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button class="b p">Registrar</button></div></form>`), f = $('form', l), er = $('.erro', f);
  let canal = '', res = '';
  f.onclick = e => { const a = e.target.closest('[data-canal]'), r = e.target.closest('[data-res]'); if (a) { canal = a.dataset.canal; $$('[data-canal]', f).forEach(z => z.setAttribute('aria-pressed', z === a)); } if (r) { res = r.dataset.res; $$('[data-res]', f).forEach(z => z.setAttribute('aria-pressed', z === r)); } };
  f.onsubmit = async e => {
    e.preventDefault(); if (!canal) { er.textContent = 'Escolha WhatsApp ou celular.'; return; } if (!res) { er.textContent = 'Escolha o resultado da ligação.'; return; }
    const bt = $('.pe .p', f); bt.disabled = true; let r; try { r = await tpSys.ligacaoRegistrar({ canal, numero: f.numero.value.trim(), cliente: c ? c.cliente_id : null, operadora: f.operadora ? f.operadora.value.trim() : '', assunto: f.assunto ? f.assunto.value.trim() : '', resultado: res, nota: f.nota.value.trim() }); } catch { r = { erro: 'Não registrou. Confira a internet e tente de novo.' }; } bt.disabled = false;
    if (!r || r.erro) { er.textContent = (r && r.erro) || 'Não registrou. Tente de novo.'; return; }
    fecharLado(); const pr = r.dados.protocolo; avisar('Ligação registrada. Protocolo ' + pr, { i: 'phone', rot: 'Copiar', acao: () => tpEco.copiar(pr) });
    if (c) { delete S.tel.ligs[c.cliente_id]; historico(c.cliente_id); telHistorico(c.cliente_id); recarregar(); }
  };
}
/* histórico do cliente: cada ligação com protocolo, duração e ▶ para quem pode ouvir */
async function telHistorico(id) { let r; try { r = await tpSys.ligacoesCliente(id); } catch { r = null; } if (r && r.dados) { S.tel.ligs[id] = r.dados; if (S.sel === id) telDesenharHist(id); } }
function telDesenharHist(id) {
  const u = $('#tligs'), l = S.tel.ligs[id]; if (!u) return; if (!l || !l.length) { u.innerHTML = ''; u.hidden = true; return; } u.hidden = false;
  u.innerHTML = l.slice(0, 30).map(x => `<li><i>${ic(x.canal === 'whatsapp' ? 'chat' : 'phone', 18)}</i><div><p><b>${esc(x.protocolo)}</b> · ${x.direcao === 'entrada' ? 'Recebida' : x.direcao === 'registro' ? (x.canal === 'whatsapp' ? 'WhatsApp' : 'Celular') : 'Feita'}${x.canal === 'central' ? ' · ' + tempoTel(x.duracao_s) : ''}${x.resultado ? ' · ' + RESN[x.resultado] : x.canal === 'central' ? ' · Sem resultado' : ''}</p><small>${x.quem ? esc(prim(x.quem.nome)) + ', ' : ''}${quando(x.inicio).toLowerCase()}</small></div>${x.ouvir ? `<button class="touvir" data-ouvir="${esc(x.id)}" aria-label="Ouvir a gravação ${esc(x.protocolo)}" title="Ouvir a gravação">${ic('play', 18)}</button>` : ''}</li>`).join('');
}
async function telOuvir(b) {
  if (b.disabled) return; b.disabled = true; let r; try { r = await tpSys.gravacaoLink(b.dataset.ouvir); } catch { r = { erro: 'A gravação não abriu. Confira a internet.' }; } b.disabled = false;
  if (!r || r.erro || !r.dados) return avisar((r && r.erro) || 'A gravação não abriu.', { mal: true });
  $$('#tligs audio').forEach(a => { a.pause(); a.remove(); }); const a = document.createElement('audio'); a.controls = true; a.autoplay = true; a.src = r.dados; a.className = 'tsom'; b.closest('li').append(a);
}
Telefone.on('tocando', telBarra).on('atendeu', telBarra).on('entrada', L => { telBarra(); tpEco.aviso('Ligação chegando', foneTel(L.numero)); })
  .on('fim', L => { telBarra(); if (!Telefone.ativo || (L.dir === 'entrada' && !L.atendeu)) return; if (!S.tel.pend.some(p => p.id === L.id)) S.tel.pend.unshift({ id: L.id, protocolo: L.protocolo, numero: L.numero, duracao: L.duracao, cliente: L.cliente || null, nome: L.nome, causa: L.causa }); telPill(); telResultado(S.tel.pend.find(p => p.id === L.id)); })
  .on('estado', e => { if (e === 'desligado') { telBarra(); telFicha(); avisar('Seu telefone foi desligado em Acessos. Fale com o Master.', { mal: true }); if (S.tela === 'rd') { if (['listas', 'ligacoes'].includes(S.aba)) { S.aba = 'fazer'; telaRd(); } else abasRd(); } } else if (e === 'pronto') telFicha(); });


/* ---------- listas do discador: importar planilha, ligar para o próximo, trocar o dono ---------- */
S.lis = { l: null, tok: '', ocupado: false };
const CAMPOS_LISTA = [['numero', 'Telefone (obrigatório)', /tel|fone|cel|whats/i], ['nome', 'Nome da empresa', /empresa|raz[aã]o|fantasia|nome/i], ['cnpj', 'CNPJ', /cnpj/i], ['socio', 'Sócio', /s[óo]cio|propriet|respons/i], ['setor', 'Setor', /setor|ramo|segmento|cnae|atividade/i], ['redes', 'Redes sociais', /rede|insta|site|linkedin|facebook|url/i]];
const doDia = d => d ? String(d).slice(8, 10) + '/' + String(d).slice(5, 7) : '';
async function telaListas(k) {
  k.innerHTML = `<div class="corre"><section class="vidro bl solta todo" id="dzL"><header><h2>Importar planilha</h2><label class="b p">${ic('up', 18)}Escolher arquivo<input type="file" id="arqL" accept=".xlsx,.xls,.csv" hidden></label></header><p class="mute">Arraste uma planilha .xlsx ou .csv para cá. Depois você escolhe qual coluna é o telefone, o CNPJ e o resto.</p></section><section class="vidro bl todo"><h2>${vejoListas() ? 'Todas as listas' : 'Suas listas'}</h2><div id="listas" class="listas">${vazio('clock', 'Carregando')}</div></section></div>`;
  $('#arqL').onchange = e => { const f = e.target.files[0]; e.target.value = ''; listaArquivo(f); };
  await carregarListas();
}
const vejoListas = () => distribuo();
async function carregarListas() {
  const r = await tpSys.listasLista().catch(() => null); if (S.tela !== 'rd' || S.aba !== 'listas' || !$('#listas')) return;
  if (!r || r.erro) { $('#listas').innerHTML = vazio('alert', 'As listas não carregaram', esc((r && r.erro) || 'Confira a internet.')); return; }
  S.lis.l = r.dados || [];
  $('#listas').innerHTML = S.lis.l.length ? `<ul>${S.lis.l.map(l => { const meu = l.dono && S.eu && l.dono.id === S.eu.id, lg = l.ligados | 0, cl = l.clientes | 0;
    return `<li class="lista" data-id="${esc(l.id)}"><span class="ic">${ic('list', 22)}</span><span class="lq"><strong>${esc(l.nome)}</strong><small class="lcont">${plural(l.total | 0, 'contato', 'contatos')}, ${lg} ${lg === 1 ? 'já ligado' : 'já ligados'}${cl ? ', ' + cl + ' ' + (cl === 1 ? 'virou cliente' : 'viraram clientes') : ''}</small></span><span class="com">${l.dono ? foto(l.dono) + esc(prim(l.dono.nome)) : ''}</span><span class="lbt">${meu && Telefone.ativo ? `<button class="b p" data-lp>${ic('phone', 18)}Ligar para o próximo</button>` : ''}${distribuo() ? `<button class="b s" data-ld>${ic('share', 18)}Trocar dono</button>` : ''}</span></li>`; }).join('')}</ul>` : vazio('list', 'Nenhuma lista ainda', 'Importe uma planilha .xlsx ou .csv para criar a primeira.').replace('</p></div>', `</p><button type="button" class="b p" data-pick>${ic('up', 18)}Escolher planilha</button></div>`);
  const pk = $('#listas [data-pick]'); if (pk) pk.onclick = () => $('#arqL').click();
}
async function listaArquivo(arq) {
  if (!arq) return;
  if (!/\.(xlsx|xls|csv)$/i.test(arq.name)) return avisar('Formato não suportado. Use .xlsx ou .csv.', { mal: true });
  if (arq.size > 31457280) return avisar('A planilha passa de 30 MB. Divida em partes.', { mal: true });
  let bytes; try { bytes = new Uint8Array(await arq.arrayBuffer()); } catch { return avisar('Não foi possível ler a planilha. Salve de novo em Excel ou CSV e tente outra vez.', { mal: true }); }
  const r = await tpSys.listaLerPlanilha(bytes, arq.name).catch(() => null);
  if (!r || r.erro) return avisar((r && r.erro) || 'Não foi possível ler a planilha.', { mal: true });
  listaMapa(r.dados, arq.name);
}
function listaMapa(d, arq) {
  S.lis.tok = d.token; const usados = new Set(), ach = re => { const c = d.colunas.find(x => !usados.has(x) && re.test(x)); if (c) usados.add(c); return c || ''; };
  const guess = Object.fromEntries(CAMPOS_LISTA.map(([k, , re]) => [k, ach(re)]));
  const opcoes = v => `<option value="">${v === undefined ? 'Escolher' : 'Não importar'}</option>` + d.colunas.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  const l = abrirLado(`<form id="fLista" novalidate><h2>Importar lista</h2><p class="telsub">${esc(arq)} · ${plural(d.total, 'linha', 'linhas')}</p>${campo('nome', 'Nome da lista', arq.replace(/\.[^.]+$/, ''), 'maxlength="120"')}<h3>Qual coluna é cada campo?</h3>${CAMPOS_LISTA.map(([k, n]) => `<label class="campo"><span>${n}</span><select class="in" name="m_${k}">${opcoes(k === 'numero' ? undefined : '')}</select></label>`).join('')}<h3>Prévia das 5 primeiras linhas</h3><div class="rola" id="prev"></div><p class="erro" role="alert"></p><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button><button type="button" class="b p" data-imp>${ic('up', 18)}Importar</button></div></form>`), f = $('#fLista', l);
  CAMPOS_LISTA.forEach(([k]) => { f['m_' + k].value = guess[k]; });
  const cancela = () => { tpSys.listaDescartar(S.lis.tok).catch(() => {}); S.lis.tok = ''; fecharLado(); };
  $('.fundo', l).onclick = cancela; $('[data-fecha]', f).onclick = cancela; S.lis.prev = d.previa; previaLista();
}
function previaLista() {
  const f = $('#fLista'), p = $('#prev'); if (!f || !p) return; const cs = CAMPOS_LISTA.filter(([k]) => f['m_' + k].value);
  p.innerHTML = cs.length ? `<table class="prev"><thead><tr>${cs.map(([, n]) => `<th scope="col">${esc(n.replace(' (obrigatório)', ''))}</th>`).join('')}</tr></thead><tbody>${(S.lis.prev || []).map(l => `<tr>${cs.map(([k]) => `<td>${esc(l[f['m_' + k].value])}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="mute">Escolha as colunas para ver a prévia.</p>';
}
async function listaImportar() {
  const f = $('#fLista'), er = $('.erro', f), b = $('[data-imp]', f); er.textContent = '';
  const mapa = {}; CAMPOS_LISTA.forEach(([k]) => { if (f['m_' + k].value) mapa[k] = f['m_' + k].value; });
  if (!mapa.numero) { er.textContent = 'Escolha a coluna do telefone.'; return; }
  if (!f.nome.value.trim()) { er.textContent = 'Dê um nome à lista.'; f.nome.focus(); return; }
  b.disabled = true; let r; try { r = await tpSys.listaImportar(S.lis.tok, f.nome.value.trim(), mapa); } catch { r = { erro: 'Não importou. Confira a internet e tente de novo.' }; } b.disabled = false;
  if (!r || r.erro) { er.textContent = (r && r.erro) || 'Não importou. Tente de novo.'; return; }
  S.lis.tok = ''; const d = r.dados, inv = d.invalidos || [], nomeL = f.nome.value.trim(), l = $('#lado');
  const n = (k, t, v) => `<li data-k="${k}"><b>${v | 0}</b><span>${t}</span></li>`;
  l.innerHTML = '<div class="fundo"></div>' + `<div id="lrel" class="cx" role="dialog" aria-label="Relatório da importação"><h2>Lista importada</h2><p class="telsub">${esc(nomeL)}</p><ul class="lnum">${n('entraram', 'entraram', d.entraram)}${n('repetidos', 'repetidos, unidos', d.repetidos)}${n('bloqueados', 'não ligar mais', d.bloqueados)}${n('invalidos', 'telefone inválido', inv.length)}</ul>${d.semTelefone ? `<p class="mute">${plural(d.semTelefone, 'linha sem telefone foi pulada', 'linhas sem telefone foram puladas')}.</p>` : ''}${inv.length ? `<h3>Linhas com problema</h3><ul class="linv">${inv.slice(0, 200).map(x => `<li>Linha ${x.linha}${x.numero ? ', ' + esc(x.numero) : ''}: ${esc(x.motivo)}</li>`).join('')}</ul>${inv.length > 200 ? `<p class="mute">E mais ${inv.length - 200}.</p>` : ''}` : ''}<div class="pe"><button type="button" class="b p" data-fecha>Fechar</button></div></div>`;
  const fecha = () => { fecharLado(); carregarListas(); }; $('.fundo', l).onclick = fecha; $('[data-fecha]', l).onclick = fecha; carregarListas();
}
async function listaLigar(id) {
  if (S.lis.ocupado) return; S.lis.ocupado = true;
  try {
    const r = await tpSys.listaProximo(id);
    if (!r || r.erro) return avisar((r && r.erro) || 'Não consegui buscar o próximo da lista.', { mal: true });
    if (!r.dados) return avisar('Nenhum contato desta lista pode ser ligado agora.', { i: 'phone' });
    if (r.foraHorario) return avisar('Ligações de lista só em dias úteis, das 9h às 18h.', { i: 'clock' });
    const k = r.dados;
    await Telefone.ligar(k.numero, { cliente: null, contato: k.id, nome: (k.dados && k.dados.nome) || '' }); telBarra();
  } catch (e) { avisar((e && e.message) || 'A ligação não começou. Tente de novo.', { mal: true }); }
  finally { S.lis.ocupado = false; }
}
function listaDono(id) {
  const l = (S.lis.l || []).find(x => x.id === id); if (!l) return; S.lis.dono = id;
  const ps = S.equipe.filter(p => p.ativo !== false && !['adm', 'select'].includes(p.papel)).sort((a, b) => a.nome.localeCompare(b.nome));
  abrirLado(`<div class="cx" role="dialog" aria-label="Trocar o dono da lista"><h2>Trocar o dono da lista</h2><p class="telsub">${esc(l.nome)}</p><ul class="eqs">${ps.map(p => `<li><button type="button" class="b s" data-dono="${esc(p.id)}"${l.dono && l.dono.id === p.id ? ' disabled' : ''}>${foto(p)}<span>${esc(p.nome)}</span>${l.dono && l.dono.id === p.id ? '<small>Dono atual</small>' : ''}</button></li>`).join('')}</ul><div class="pe"><button type="button" class="b s" data-fecha>Cancelar</button></div></div>`);
}
async function listaDonoSalvar(pid) {
  const p = S.equipe.find(x => x.id === pid); if (!p || !S.lis.dono) return;
  if (await fazer(() => tpSys.listaDono(S.lis.dono, pid), { t: 'Lista passada para ' + prim(p.nome) + '.', i: 'share' })) { fecharLado(); carregarListas(); }
}

/* ---------- painel de ligações: por pessoa e por dia, com o alcance do RD ---------- */
S.pnl = { dias: 7, de: '', ate: '' };
const somaDias = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const tempoPnl = s => s >= 3600 ? Math.floor(s / 3600) + 'h' + String(Math.floor(s % 3600 / 60)).padStart(2, '0') : tempoTel(s | 0);
async function telaPainel(k) {
  if (!S.pnl.de) painelDias(7, true);
  k.innerHTML = `<div class="corre"><section class="vidro bl todo" id="pnl"><header><h2>Ligações por pessoa e por dia</h2><div class="duo" role="group" aria-label="Período">${[[0, 'Hoje'], [7, '7 dias'], [30, '30 dias']].map(([n, t]) => `<button type="button" data-dias="${n}" aria-pressed="${S.pnl.dias === n}">${t}</button>`).join('')}</div><label class="campo pper"><span>De</span><input class="in" type="date" name="de" value="${S.pnl.de}"></label><label class="campo pper"><span>Até</span><input class="in" type="date" name="ate" value="${S.pnl.ate}"></label></header><div id="pnlc">${vazio('clock', 'Carregando')}</div></section></div>`;
  await painelCarregar();
}
function painelDias(n, quieto) {
  S.pnl.dias = n; S.pnl.ate = hojeSP(); S.pnl.de = somaDias(S.pnl.ate, n ? -(n - 1) : 0);
  if (quieto) return; const k = $('#corpo'); if (k && S.aba === 'ligacoes') telaPainel(k);
}
async function painelCarregar() {
  const c = $('#pnlc'); if (!c) return; const { de, ate } = S.pnl;
  if (!de || !ate || ate < de) { c.innerHTML = '<p class="erro" role="alert">Confira o período.</p>'; return; }
  const r = await tpSys.painelLigacoes(de, ate).catch(() => null); if (S.tela !== 'rd' || S.aba !== 'ligacoes' || !$('#pnlc') || S.pnl.de !== de || S.pnl.ate !== ate) return;
  if (!r || r.erro) { $('#pnlc').innerHTML = `<p class="erro" role="alert">${esc((r && r.erro) || 'O painel não carregou. Confira a internet.')}</p>`; return; }
  const l = r.dados || []; if (!l.length) { $('#pnlc').innerHTML = vazio('phone', 'Nenhuma ligação neste período', 'Escolha outro período acima.').replace('</p></div>', `</p>${S.pnl.dias !== 30 ? `<button type="button" class="b s" data-dias="30">Ver os últimos 30 dias</button>` : ''}</div>`); return; }
  const som = x => x.reduce((t, y) => ({ n: t.n + y.ligacoes, a: t.a + y.atendidas, s: t.s + y.segundos, v: t.v + y.viraram }), { n: 0, a: 0, s: 0, v: 0 }), T = som(l), ps = new Map();
  l.forEach(x => { if (!ps.has(x.pessoa)) ps.set(x.pessoa, { p: x, d: [] }); ps.get(x.pessoa).d.push(x); });
  const td = t => `<td>${t.n}</td><td>${t.a}</td><td>${tempoPnl(t.s)}</td><td>${t.v}</td>`;
  $('#pnlc').innerHTML = `<div class="pt"><span><b>${T.n}</b><small>ligações</small></span><span><b>${T.a}</b><small>atendidas</small></span><span><b>${tempoPnl(T.s)}</b><small>tempo falado</small></span><span><b>${T.v}</b><small>viraram cliente</small></span></div><div class="rola"><table class="tpnl"><thead><tr><th scope="col">Pessoa e dia</th><th scope="col">Ligações</th><th scope="col">Atendidas</th><th scope="col">Tempo falado</th><th scope="col">Viraram cliente</th></tr></thead><tbody>${[...ps.values()].sort((a, b) => a.p.nome.localeCompare(b.p.nome)).map(({ p, d }) => `<tr class="pes"><th scope="row"><span class="com">${foto(p)}${esc(p.nome)}</span></th>${td(som(d))}</tr>${d.sort((a, b) => b.dia.localeCompare(a.dia)).map(x => `<tr class="dia"><th scope="row">${doDia(x.dia)}</th>${td({ n: x.ligacoes, a: x.atendidas, s: x.segundos, v: x.viraram })}</tr>`).join('')}`).join('')}</tbody></table></div>`;
}
document.addEventListener('change', e => {
  if (e.target.matches('#fLista select')) return previaLista();
  if (e.target.matches('#pnl [name=de],#pnl [name=ate]')) { const p = $('#pnl'); S.pnl.de = p.querySelector('[name=de]').value; S.pnl.ate = p.querySelector('[name=ate]').value; S.pnl.dias = -1; $$('#pnl [data-dias]').forEach(x => x.setAttribute('aria-pressed', 'false')); painelCarregar(); }
});

/* ---------- eventos ---------- */
document.addEventListener('click', e => {
  const t = e.target, b = s => t.closest(s); let x;
  if (!b('#pop') && $('#pop')) fecharPop();
  if ((x = b('[data-gan]'))) return abreCart(x.dataset.gan);
  if ((x = b('[data-rel]'))) { e.stopPropagation(); return popRetorno(x.dataset.rel, x); }
  if ((x = b('[data-nv]'))) return menuNovos(x);
  if (b('#mChat')) { if (S.tela === 'email') return tpEco.chatEmail(); S.ch.ab = !S.ch.ab; Object.assign(S.ch, { com: null, id: null, m: null }); chat(); return lerChat(); }
  if (b('#chat')) return cliqueChat(b);
  if (!b('.conta') && !b('#eu')) { const c = $('.conta'); c && c.remove(); }
  if (b('#eu')) return conta();
  if ((x = b('#telbar [data-tel],#telbar [data-dig]'))) return telClique(x);
  if (b('#telpend')) return telAbrirPend();
  if ((x = b('#tligs [data-ouvir]'))) return telOuvir(x);
  if ((x = b('.prog'))) return abrirDoPainel(x);
  if ((x = b('#menu [data-ir]'))) return ir(x.dataset.ir);
  if ((x = b('[data-lp]'))) return listaLigar(x.closest('.lista').dataset.id);
  if ((x = b('[data-ld]'))) return listaDono(x.closest('.lista').dataset.id);
  if ((x = b('#lado [data-dono]'))) return listaDonoSalvar(x.dataset.dono);
  if (b('#fLista [data-imp]')) return listaImportar();
  if ((x = b('#pnl [data-dias]'))) return painelDias(+x.dataset.dias);
  if ((x = b('[data-aba]'))) { S.aba = x.dataset.aba; S.modo = ''; S.gav = false; return telaRd(); }
  if (b('#fecha')) return fecharGav();
  if ((x = b('.mini'))) return S.tela === 'adm' ? abrirConsulta(x.dataset.id) : gaveta(x.dataset.id);
  if ((x = b('#ficha .trilho .clica'))) return levar(achar(S.sel), x.dataset.no);
  if ((x = b('[data-dx]'))) { const id = idAberto(), d = (S.docs[id] || []).find(z => z.id === x.dataset.dx); return d && confirmar('Apagar ' + d.nome + '?', 'O arquivo some de vez.', 'Apagar', async () => { if (await fazer(() => tpSys.docApagar(d.id), { t: 'Documento apagado.', i: 'trash' })) { documentos(id); if (S.tela === 'rd') { historico(id); recarregar(); } } }); }
  if ((x = b('[data-db]'))) { const d = x.dataset.db; return baixar(x, () => tpEco.baixar(d), 'Baixado'); }
  if ((x = b('#baixaT'))) { const id = idAberto(); return baixar(x, () => tpEco.baixarTudo(id), 'Tudo baixado'); }
  if ((x = b('[data-doc]'))) return fazer(() => tpEco.abrirDoc(x.dataset.doc));
  if (S.tela === 'adm' && cliqueAdm(b)) return;
  if (S.tela === 'pag' && cliquePag(b)) return;
  if (b('#novo')) return formulario();
  if (b('#denovo')) return carregar().then(telaRd);
  if ((x = b('[data-q]'))) { S.quem = x.dataset.q; if (QUADROS.includes(S.aba)) { cabeca(); gente(); return quadro(); } return telaRd(); }
  if ((x = b('[data-mes]'))) { S.mes = Math.max(0, S.mes + +x.dataset.mes); return telaRd(); }
  if ((x = b('.lin'))) { S.sel = x.dataset.id; S.modo = ''; $$('.lin').forEach(l => l.setAttribute('aria-pressed', l === x)); return ficha(); }
  if ((x = b('[data-cp]'))) { const c = S.adm.cl.cliente, [k, v] = x.dataset.cp.split(':'); return k === 'zap' ? tpEco.zap(c.telefone) : tpEco.copiar(c[v]).then(() => avisar('Copiado.')); }
  if ((x = b('#ficha [data-a]'))) return agir(x.dataset.a);
  if ((x = b('[data-p]'))) return pessoa(S.acessos[x.dataset.p]);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('#pop')) fecharPop(); else if (!$('#lado').hidden) { if (!$('#telres')) fecharLado(); } else if ($('.conta')) $('.conta').remove(); else if (S.modo) { S.modo = ''; const c = achar(S.sel); c && $('#resto') && resto(c); } else if (S.ch.ab) { S.ch.ab = false; chat(); } else if (S.gav) fecharGav(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.trilho .clica,.mini')) { e.preventDefault(); e.target.click(); } if (e.key === 'Tab' && !$('#lado').hidden) { const f = $$('#lado button:not(:disabled),#lado input,#lado select'); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
/* arrastar: cartão entre etapas, ou arquivos para dentro do cliente */
let levo = null;
document.addEventListener('dragstart', e => { const m = e.target.closest && e.target.closest('.mini'); if (!m) return; levo = m.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); m.classList.add('vai'); const c = achar(levo); $$('.col').forEach(x => x.classList.toggle('nao', !daCol(c, x.dataset.col) && !possoIr(c, x.dataset.col))); });
document.addEventListener('dragend', () => { levo = null; $$('.vai,.col.nao,.col.sim').forEach(x => x.classList.remove('vai', 'nao', 'sim')); });
const temArq = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files'), alvoDoc = e => $('#lado').hidden ? (e && e.target.closest && e.target.closest('.mini,.lin[data-id]')) || $('#dz') || $('#dzP') || $('#dzL') : $('#dzF'), limpaSolte = d => $$('.solte-ja').forEach(x => x !== d && x.classList.remove('solte-ja'));
document.addEventListener('dragover', e => { e.preventDefault(); if (levo) { const k = e.target.closest('.col'); $$('.col.sim').forEach(x => x !== k && x.classList.remove('sim')); if (k && !k.classList.contains('nao')) { k.classList.add('sim'); e.dataTransfer.dropEffect = 'move'; } else e.dataTransfer.dropEffect = 'none'; return; } const d = alvoDoc(e); limpaSolte(d); if (temArq(e) && d) { d.classList.add('solte-ja'); e.dataTransfer.dropEffect = 'copy'; } else e.dataTransfer.dropEffect = 'none'; });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) limpaSolte(); });
document.addEventListener('drop', e => { e.preventDefault(); const d = alvoDoc(e); limpaSolte(); if (levo) { const k = e.target.closest('.col'), c = achar(levo); levo = null; if (k && c && !daCol(c, k.dataset.col)) levar(c, k.dataset.col, k.querySelector('h2')); return; } if (!temArq(e) || !d) return; const fs = [...e.dataTransfer.files]; if (d.id === 'dzF') return d.closest('form')._por(fs); if (d.id === 'dzP') return comprovante(fs); if (d.id === 'dzL') return listaArquivo(fs[0]); const id = d.dataset.id || idAberto(); if (id) enviarDocs(id, fs); });
/* colar o print do comprovante */
document.addEventListener('paste', e => { const fs = e.clipboardData && [...e.clipboardData.files]; if (fs && fs.length && S.tela === 'pag' && $('#lado').hidden && $('#dzP')) { e.preventDefault(); comprovante(fs); } });
const parar = () => document.body.classList.toggle('parado', document.hidden || !document.hasFocus() || S.tela === 'email'); addEventListener('focus', parar); addEventListener('blur', parar); document.addEventListener('visibilitychange', parar);
tpEco.aoEvento((t, d) => {
  if (t === 'pagar' && d) { carregarPag().then(() => { menu(); if (S.tela === 'inicio') painel(); }); return avisar(d.titulo + '. ' + d.texto, { mal: d.mal, i: 'money', rot: 'Abrir', acao: () => ir('pag') }); }
  if (t === 'estouro' && d) return avisar(d.titulo + '. ' + d.texto, { mal: true, rot: 'Abrir', acao: () => ir('adm') });
  if (t === 'sessao' && !d) { Object.assign(S, { eu: null, lista: [], antigos: [], docs: {}, carregou: false, sel: null, gav: false, hist: {}, modo: '', aba: 'fazer', nv: '', ch: { ab: false, l: [], id: null, com: null, m: null }, quem: '', q: '', sdrs: [], pg: { aba: 'pagar', q: null, falha: '', sel: '', arq: {} }, vd: {}, vr: {}, gan: null, adm: { aba: 'pedidos', l: [], f: 'todos', sel: null, notas: {}, h: null, q: '', r: null, cl: null, aj: null } }); fecharPop(); chat(); Telefone.sair(); S.tel = { pend: [], ligs: {} }; telBarra(); telPill(); return telaEntrar(); }
  if (t === 'tela') { if (S.eu || !S.config) mostrarTela(d.tela); parar(); return; }
  if (t === 'avisos') { S.avisos = { total: d.total | 0, alerta: d.alerta | 0 }; if (S.eu) { menu(); if (S.tela === 'inicio') painel(); } return; }
  if (!S.eu) return;
  if (t === 'rd' || t === 'envio') recarregar();
  if (t === 'mensagem' && d) chegou(d);
  if (t === 'abrir_chat') { S.ch.ab = true; chat(); lerChat(); }
  if (/^(demanda|nota|tarefa|fila)/.test(t) && souAdm()) { clearTimeout(S.tf); S.tf = setTimeout(async () => { S.adm.notas = {}; await carregarFila(); menu(); if (S.tela === 'adm' && S.adm.aba === 'pedidos') digitando() ? topoAdm() : telaAdm(); else if (S.tela === 'inicio') painel(); }, 300); }
  if (t === 'abrir_cartao') { Object.assign(S, { q: '', quem: '', modo: '' }); if (d.id === 'novo') { telaRd(); return formulario(); } carregar().then(() => { const c = achar(d.id); S.aba = !c || aberto(c) || !souAdm() && !vendo() && c.etapa !== 'declinado' ? 'clientes' : c.etapa === 'declinado' ? 'declinados' : 'carteira'; S.sel = c ? d.id : null; S.gav = !!c; telaRd(); const l = $('.mini[aria-pressed=true]'); l && l.scrollIntoView({ block: 'nearest' }); }); }
  if (t === 'rd_recebi') { recarregar(); avisar('Você recebeu um cliente.', { i: 'share' }); }
  if (t === 'rd_duplicado') avisar((d && d.quem ? d.quem.split(' ')[0] : 'Alguém') + ' tentou cadastrar um cliente que já está na TP.', { i: 'alert' });
  if (t === 'rd_devolvido') { recarregar(); avisar('Um cliente voltou para você. O motivo está no histórico.', { i: 'undo' }); }
});
async function comecar() {
  S.tela = document.body.dataset.tela = 'inicio'; S.cena = null; S.viu = false; menu(); painel(); if (mandoEmail()) tpEco.preparar();
  const [eq, pe] = await Promise.all([tpSys.equipe(), tpSys.pendentes()]); S.equipe = (eq && eq.dados) || [];
  if (mandoEmail() && pe && pe.dados && pe.dados.length) tpEco.ir('email');
  telIniciar(); lerChat(); await carregar(); if (S.tela === 'inicio') painel(); else if (S.tela === 'rd') telaRd(); else if (S.tela === 'adm') telaAdm();
}
setInterval(async () => { if (!S.eu || S.semRd) return; const j = () => JSON.stringify([S.lista, S.antigos, S.adm.l, S.pg.q, S.sdrs, S.vd, S.gan]), a = j(); lerChat(); await carregar(); if (a !== j() || S.tela === 'inicio') atualizar(); else if (S.tela === 'rd' && $('#rol')) { cabeca(); rol(); } else if (S.tela === 'adm' && S.adm.aba === 'pedidos' && !digitando()) telaAdm(); }, 60000);
(async () => { let r; try { r = await tpSys.sessao(); } catch { r = { config: true }; } S.config = r.config !== false; if (!S.config) { S.semRd = true; menu(); painel(); tpEco.preparar(); return; } if (r.perfil && r.perfil.ativo) { S.eu = r.perfil; comecar(); } else telaEntrar(); })();
}
