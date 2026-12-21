'use strict';
/* Ponte: o E-mails usa os dados do cartão do RD para preencher tudo. Enviar não muda a etapa: quem quiser leva o cartão por um botão. */
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const { esc, ic, prim, ET, PASSOS } = TP, copia = x => JSON.parse(JSON.stringify(x));
document.documentElement.dataset.theme = 'dark';

/* ---------- o que é texto da casa fica; o que é exemplo sai ---------- */
const CAR = 'Urgência e emergência: 24 horas\nConsultas e exames simples: 30 dias\nExames complexos e terapias: 180 dias\nInternações e cirurgias: 180 dias\nParto a termo: 300 dias\nDoenças e lesões preexistentes (CPT): 24 meses';
const docs = pf => pf ? 'RG e CPF de cada pessoa\nComprovante de residência' : 'Cartão CNPJ atualizado\nContrato social\nRG e CPF de cada titular';
const FIXO = {
  primeiro: pf => ({ perfil: pf ? 'Família' : 'Empresa', var: 'Variação 1' }),
  cotacao: () => ({ dest: 0, opts: [{ op: '', pl: '', ac: '', co: '', vl: '' }], car: 'Com carências (prazos ANS)', carList: CAR, rede: { dest: { k: 'h', i: 0 }, h: [0, 1, 2].map(() => ({ nm: '', info: '', ph: '', why: '' })), l: [0, 1, 2].map(() => ({ nm: '', info: '', ph: '' })) } }),
  planoacao: pf => ({ passos: 'Você confirma o Plano de Ação por e-mail ou WhatsApp\nEu emito o pedido para assinatura digital\nA {op} analisa e libera a vigência', docs: docs(pf) }),
  pedido: pf => ({ docs: docs(pf) }),
  resposta: () => ({ marca: 'TP Consultoria' }),
  repasse: pf => ({ iof: 'Com IOF (2,38%)', cancel: 'Não', lista: [{ t: pf ? '' : 'Sócio administrador', nome: '', nasc: '', email: '', tel: '', vl: '', deps: [] }] }),
  efetivacao: () => ({ passos: 'Após o primeiro pagamento, a {op} ativa o seu plano\n48 h depois, baixe o app da {op} e ative as carteirinhas digitais\nConfira no app os dados de cada beneficiário\nFique de olho no e-mail: o seu acesso exclusivo de cliente TP Select chega em seguida', car: 'Urgência e emergência: 24 horas\nConsultas e exames simples: 30 dias\nParto: 300 dias' }),
  posvenda: () => ({ passos: 'Salve o WhatsApp do TP Select nos seus contatos\nPrecisou de algo? Chame com o nome do beneficiário e o que você precisa\nO TP Select acompanha o pedido até a solução e te avisa de cada etapa' }),
  boleto: () => ({ cop: 'Não' }),
  movimentacao: () => ({ tipo: 'Inclusão', etapa: 'Pedido de documentos', docs: 'RG e CPF de cada pessoa\nComprovante de residência\nCertidão de nascimento ou casamento (dependentes)\nComprovante de vínculo com a empresa (titular)' }),
  reembolso: () => ({ etapa: 'Documentos necessários', prazoDias: '30', docs: 'Nota fiscal ou recibo com nome, CPF/CNPJ e registro do profissional\nPedido médico (para exames e terapias)\nRelatório médico, se houver\nDados bancários do titular' })
};
/* estes valem de novo se o mesmo e-mail for reenviado ao mesmo cliente; boleto e afins começam sempre do zero */
const REUSO = ['primeiro', 'cotacao', 'planoacao', 'pedido', 'repasse', 'efetivacao', 'posvenda'];
const CHAVES = {};

/* o estado da página não é público: pegamos a referência na primeira vez que ela salva */
let st = null;
function pegarEstado() {
  if (st) return st; const o = JSON.stringify;
  JSON.stringify = function (v) { if (v && typeof v === 'object' && v.vals && 'tpl' in v) st = v; return o.apply(this, arguments); };
  try { setCli(tpCli.get()); } catch (e) {} finally { JSON.stringify = o; }
  return st;
}

/* ---------- cartão → campos ---------- */
const num = v => { const x = /^\s*(R\$)?\s*(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?\s*$/.exec(v || ''); return x ? (x[2].includes('.') ? x[2] : x[2].replace(/\B(?=(\d{3})+$)/g, '.')) + (x[4] ? x[4].padEnd(3, '0') : ',00') : ''; };
const dia = v => /^\d{4}-\d\d-\d\d$/.test(v || '') ? v : '', hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }, futuro = v => dia(v) && v >= hoje() ? v : '';
const naLista = (v, l) => l.includes(v) ? v : '';
const ehPf = c => (c.dados || {}).tipo ? c.dados.tipo === 'pf' : /^\D*(\d\D*){11}$/.test(c.cliente.cnpj || '');
const cheio = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));
function mapa(m, c) {
  const k = c.cliente, d = c.dados || {}, p = d.proposta || {}, pf = ehPf(c), vidas = /^\d+$/.test(d.vidas || '') ? d.vidas : '', atual = num(d.custo_hoje), opA = naLista(d.plano_hoje, TP.OPERADORAS);
  const op = p.op || k.operadora || '', plano = p.pl || k.plano || '', ac = naLista(p.ac, TP.ACOM), co = naLista(p.co, TP.COP), valor = num(p.vl), vig = dia(d.vigencia), cm = { op, plano, ac, co, valor };
  const o = {
    primeiro: () => ({ origem: naLista(d.origem, TP.ORIGENS), indicador: d.origem === 'Indicação' ? d.indicador : '', opAtual: opA, atual }),
    cotacao: () => {
      const l = (d.opcoes && d.opcoes.length ? d.opcoes : p.op || p.pl ? [p] : []).map(x => ({ op: naLista(x.op, TP.OPERADORAS), pl: x.pl || '', ac: naLista(x.ac, TP.ACOM), co: naLista(x.co, TP.COP), vl: num(x.vl) }));
      return { vidas, opAtual: opA, atual, validade: futuro(d.validade), car: d.opc && d.opc.portabilidade ? 'Portabilidade: sem carências' : '', ...(l.length ? { opts: l, dest: Math.max(0, l.findIndex(x => x.op === p.op && x.pl === (p.pl || ''))) } : {}) };
    },
    planoacao: () => ({ ...cm, vidas, vig, validade: futuro(d.validade), reuniao: dia(d.reuniao), pontos: plano || op ? [`Plano ${[op, plano.replace(op, '').trim()].filter(Boolean).join(' ')}${vidas ? ` para ${vidas} ${vidas === '1' ? 'vida' : 'vidas'}` : ''}`, ac && 'Acomodação em ' + ac.toLowerCase(), co].filter(Boolean).join('\n') : '' }),
    pedido: () => ({ ...cm, opAtual: opA, atual, prop: d.numero }),
    repasse: () => ({ op, plano, ac, co, vig, opAnt: opA, cancel: opA ? 'Sim' : '', ...(pf ? { lista: [{ t: '', nome: k.contato || k.nome || '', nasc: '', email: k.email || '', tel: k.telefone || '', vl: '', deps: [] }] } : {}) }),
    efetivacao: () => ({ ...cm, vidas, inicio: vig, opAtual: opA, atual }),
    posvenda: () => cm, boleto: () => ({ op }), movimentacao: () => ({ op }), reembolso: () => ({ op }), reajuste: () => ({ op, plano }), resposta: () => ({ origDe: prim(k.contato) })
  }[m];
  return cheio(o ? o() : {});
}
/* o que não pode faltar em cada e-mail do Comercial */
const PRECISA = {
  cotacao: v => [['vidas', v.vidas], ['operadora', v.opts.every(o => o.op)], ['plano', v.opts.every(o => o.pl)], ['investimento', v.opts.every(o => o.vl)]],
  planoacao: v => [['operadora', v.op], ['plano', v.plano], ['investimento', v.valor], ['vidas', v.vidas], ['vigência', v.vig]],
  pedido: v => [['operadora', v.op], ['plano', v.plano], ['investimento', v.valor]],
  repasse: v => [['operadora', v.op], ['plano', v.plano], ['tipo de plano', v.tipos], ['vigência', v.vig], ['nome dos titulares', v.lista.every(x => x.nome)], ['nascimento dos titulares', v.lista.every(x => x.nasc)]],
  resposta: v => [['resposta', v.resposta]]
};
const vazios = m => { const v = { ...st.vals[m] }, c = tpCli.get() || {}; if ('op' in v) { v.op = v.op || c.operadora; v.plano = v.plano || c.plano; } return (PRECISA[m] ? PRECISA[m](v) : []).filter(x => !String(x[1] === false ? '' : x[1] || '').trim()).map(x => x[0]); };

/* ---------- rascunho: um por cliente e modelo, só neste computador, sem senha ---------- */
const GAV = 'tp-ponte-v1', ler = () => { try { return JSON.parse(localStorage.getItem(GAV)) || {}; } catch (e) { return {}; } };
const gravar = g => { try { localStorage.setItem(GAV, JSON.stringify(Object.fromEntries(Object.entries(g).filter(([, x]) => Date.now() - x.t < 2592e6).sort((a, b) => b[1].t - a[1].t).slice(0, 80)))); } catch (e) {} };
const semSenha = v => { const x = copia(v); delete x.senha; return x; };
/* todos os modelos, para todo mundo, separados por categoria */
const CAT = { com: 'Comercial', adm: 'Administração' }, MOD = { efetivacao: ['Contrato efetivado', 'trophy', 'ganho'], posvenda: ['Acesso TP Select', 'heart', 'contato'], boleto: ['Envio de boleto', 'money', 'negociacao'], movimentacao: ['Inclusão e exclusão', 'swap', 'estudo'], reembolso: ['Reembolso', 'undo', 'novo'], reajuste: ['Reajuste anual', 'up', 'fechamento'], resposta: ['Resposta ao cliente', 'chat', 'declinado'] };
let cat = 'com'; const trocarCat = k => { cat = window.tpCat = k; }, modelos = () => (window.tpCats || {})[cat] || [], nomeM = m => m === 'repasse' && cat === 'adm' ? ['Implantação', 'door', 'distribuir'] : TP.passo(m) ? [TP.passo(m).n, TP.passo(m).i, TP.passo(m).et] : MOD[m] || [m, 'mail', 'declinado'];
let A = null, vez = 0, com = false, vende = false, eu = null, montando = false;
function guardar() {
  if (montando || !A || !A.id || !A.c || !st || !st.tpl) return; const m = st.tpl, v = JSON.stringify(semSenha(st.vals[m]));
  if (v === A.ini[m]) return; const g = ler(); g[A.id + m] = { t: Date.now(), b: A.mapa[m] || {}, v: JSON.parse(v) }; gravar(g);
}
const jogarFora = (id, m) => { const g = ler(); delete g[id + m]; gravar(g); };
let rel; const adiar = () => { clearTimeout(rel); rel = setTimeout(guardar, 350); };

/* ---------- preencher ---------- */
function encher(c, ult) {
  const pf = !!c && ehPf(c), g = ler(); if (A) { A.mapa = {}; A.ini = {}; }
  for (const m of Object.keys(st.vals)) {
    const v = st.vals[m]; CHAVES[m] = CHAVES[m] || Object.keys(v); const n = Object.fromEntries(CHAVES[m].map(k => [k, ''])); Object.assign(n, FIXO[m] ? copia(FIXO[m](pf)) : {});
    if (c) {
      const u = REUSO.includes(m) && ult && ult[m]; if (u) for (const k of CHAVES[m]) if (k in u && u[k] !== '' && u[k] != null && typeof u[k] === (Array.isArray(n[k]) ? 'object' : typeof n[k]) && !['senha', 'nome', 'empresa'].includes(k)) n[k] = ['validade', 'prazo'].includes(k) ? futuro(u[k]) : copia(u[k]);
      const mp = mapa(m, c); Object.assign(n, copia(mp)); A.mapa[m] = mp;
      if ('nome' in n) n.nome = prim(c.cliente.contato) || (pf ? prim(c.cliente.nome) : ''); if ('empresa' in n) n.empresa = pf ? '' : c.cliente.nome || '';
      A.ini[m] = JSON.stringify(semSenha(n));
      const r = g[A.id + m]; if (r) { for (const k of CHAVES[m]) if (k in r.v && k !== 'nome' && k !== 'empresa' && JSON.stringify(mp[k]) === JSON.stringify(r.b[k])) n[k] = r.v[k]; }
    }
    for (const k of Object.keys(v)) delete v[k]; Object.assign(v, n);
  }
}
const redesenhar = () => { montando = true; try { drawForm(); render(); } finally { montando = false; } arrumarForm(); };
const planoDe = c => { const k = c.cliente, p = (c.dados || {}).proposta || {}, op = p.op || k.operadora || ''; return [TP.OPERADORAS.includes(op) ? op : '', p.pl || k.plano || '']; };
function aoCliente(c) { const k = c.cliente, [operadora, plano] = planoDe(c); montando = true; try { setCli({ id: k.id, codigo: k.codigo, tipo: ehPf(c) ? 'pf' : 'pj', nome: k.nome || '', contato: k.contato || '', cnpj: k.cnpj || '', email: k.email || '', telefone: k.telefone || '', operadora, plano }); } finally { montando = false; } }
async function abrir(id, modelo) {
  const n = ++vez, av = $('#ptAv'); if (av) av.hidden = true; clearTimeout(rel); A = { id, c: null, mapa: {}, ini: {}, vz: {} }; encher(null); redesenhar(); desenhar();
  let r; try { r = await tpSys.rdAbrir(id); } catch (e) { r = { erro: 'Não deu certo. Confira a internet.' }; }
  if (n !== vez) return 'trocou'; if (r.erro) { A = null; desenhar(); dizer(r.erro, 1); return 'erro'; }
  const c = r.dados.cartao, d = c.dados = c.dados || {}, k = c.cliente; A.c = c; A.ult = r.dados.ultimos || {}; A.lista = 0;
  aoCliente(c); 
  encher(c, A.ult);
  if (com) modelo = modelo || TP.sug(c) || 'resposta';
  if (modelo) escolher(modelo); else redesenhar(); desenhar(); if (com) noTopo();
  return 'ok';
}
/* abrir um e-mail não pode esconder o cartão: a página rola sozinha para os detalhes, aqui não */
const rolar = { e: Element.prototype.scrollIntoView, w: window.scrollTo }; let tR;
function semRolar() { Element.prototype.scrollIntoView = window.scrollTo = () => {}; clearTimeout(tR); tR = setTimeout(() => { Element.prototype.scrollIntoView = rolar.e; window.scrollTo = rolar.w; }, 900); }
const noTopo = () => { rolar.w.call(window, 0, 0); const s = $('.side'); s && (s.scrollTop = 0); };
function escolher(m) {
  if (!modelos().includes(m)) trocarCat(cat === 'com' ? 'adm' : 'com'); guardar(); const b = $('#tpl [data-t="' + m + '"]'); if (!b) return; montando = true; try { b.click(); } finally { montando = false; }
  /* a página troca nome e plano pelo do cliente; o resto volta a ser o que o cartão diz */
  redesenhar(); semRolar(); openStep(3); desenhar();
}
/* o cartão mudou no RD enquanto o e-mail estava aberto: só entra o que mudou */
async function recarregar() {
  if (!A || !A.id) return; const id = A.id; let r; try { r = await tpSys.rdAbrir(id); } catch (e) { return; } if (!A || A.id !== id || r.erro || !A.c) return;
  const c = r.dados.cartao; c.dados = c.dados || {}; let mudou = JSON.stringify([c.cliente.nome, c.cliente.contato, planoDe(c)]) !== JSON.stringify([A.c.cliente.nome, A.c.cliente.contato, planoDe(A.c)]); A.c = c; A.ult = r.dados.ultimos || {}; if (mudou) aoCliente(c);
  for (const m of Object.keys(st.vals)) { const mp = mapa(m, c); for (const k of Object.keys(mp)) if (JSON.stringify(mp[k]) !== JSON.stringify(A.mapa[m][k])) { if (JSON.stringify(st.vals[m][k]) !== JSON.stringify(mp[k])) { st.vals[m][k] = copia(mp[k]); if (m === st.tpl) mudou = true; } } A.mapa[m] = mp; }
  if (mudou && !(document.activeElement && document.activeElement.closest('#form,.pt-op'))) redesenhar(); desenhar();
}

/* ---------- a tela ---------- */
function arrumarForm() {
  if (!st || !st.vals[st.tpl]) return; const v = st.vals[st.tpl];
  /* lista sem resposta fica "A definir", nunca a primeira opção por acaso */
  $$('#form select').forEach(s => { let x, q; if ((q = /^o(\d+)_(\w+)$/.exec(s.id)) && v.opts && v.opts[q[1]]) x = v.opts[q[1]][q[2]]; else if (s.dataset.k) x = v[s.dataset.k]; else if (s.dataset.vf && v.lista && v.lista[s.dataset.vt]) x = v.lista[s.dataset.vt][s.dataset.vf]; if (x === '' && ![...s.options].some(o => o.value === '')) { const o = new Option('A definir', ''); s.add(o, 0); s.value = ''; } });
  $$('#form input,#form textarea').forEach(i => { if (/Marcos Souza|Amil One|48213/.test(i.placeholder)) i.placeholder = ''; });
}
const dizer = (t, mal, acao, leva) => { let e = $('#ptAv'); if (!e) { e = document.createElement('div'); e.id = 'ptAv'; e.setAttribute('role', 'status'); document.body.append(e); } e.className = mal ? 'mal' : ''; e.innerHTML = ic(mal ? 'alert' : 'check', 20) + `<span>${esc(t)}</span>` + (leva ? `<button data-pt="leva:${leva}">${ic(ET[leva].i, 18)}Levar para ${ET[leva].n}</button>` : '') + (acao ? `<button data-pt="volta">${ic('left', 18)}Voltar ao cartão</button>` : ''); e.hidden = false; clearTimeout(e._t); e._t = setTimeout(() => { e.hidden = true; }, acao ? 12000 : 6000); };
function montar() {
  const top = $('.top'); if (top) { top.innerHTML = '<div class="pt-top"><div><h1>E-mails</h1><p id="ptSub"></p></div><div id="ptTr" role="group" aria-label="Modelos de e-mail"></div></div>'; top.classList.add('pt'); const ac = $('.sx-acts'), cx = ac && ac.closest('.card'); if (cx) { cx.classList.add('pt-eu'); $('.pt-top>div', top).after(cx); } }
  const s = document.createElement('section'); s.id = 'pt'; const side = $('.side'); side.insertBefore(s, side.firstChild);
  s.innerHTML = '<div id="ptC"></div><div id="ptB"></div>';
  const o = document.createElement('div'); o.className = 'pt-op'; o.id = 'ptOp'; o.hidden = true; const f = $('#form'); f.parentNode.insertBefore(o, f);
  o.innerHTML = `<div class="f"><label for="pt_op">Operadora</label><select id="pt_op"><option value="">A definir</option>${TP.OPERADORAS.map(x => `<option>${x}</option>`).join('')}</select></div><div class="f"><label for="pt_pl">Plano</label><input id="pt_pl" autocomplete="off"></div>`;
  for (const [a, b] of [['pt_op', 'c_operadora'], ['pt_pl', 'c_plano']]) $('#' + a).addEventListener('input', e => { const x = $('#' + b); if (!x) return; x.value = e.target.value; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); const v = st.vals[st.tpl], k = a === 'pt_op' ? 'op' : 'plano'; if (k in v) v[k] = e.target.value; render(); adiar(); });
}
function desenhar() {
  anexos();
  const c = A && A.c, cli = tpCli.get() || {}, m = st && st.tpl; document.body.classList.toggle('pt-sem', com && !c);
  const cx = $('#ptC'), vw = c || (!com && (cli.nome || cli.id) ? { cliente: cli } : null); cx.hidden = !vw; if (vw) { if (!cx.firstElementChild) cx.append(document.createElement('div')); TP.cartao(cx.firstElementChild, vw); } else cx.innerHTML = '';
  const tr = $('#ptTr'); tr.hidden = com && !c; $('#ptSub').textContent = !assino() ? 'A sua assinatura ainda não está no programa. Dá para ver os modelos, mas não copiar.' : com && !c ? 'Escolha o cliente para começar.' : com && st.tpl === 'repasse' ? 'A Implantação sai com os dados do Gustavo Oliveira, que encaminha o e-mail.' : 'Escolha o modelo, confira e copie.';
  if (!tr.hidden) tr.innerHTML = `<div class="pt-cat" role="group" aria-label="Categoria">${Object.entries(CAT).map(([k, n]) => `<button data-pt="cat:${k}" aria-pressed="${cat === k}">${n}</button>`).join('')}</div><div class="pt-ms" style="--n:${modelos().length}">` + modelos().map(x => { const [n, i, e] = nomeM(x), f = c && c.feitos && c.feitos[x], q = typeof f === 'string' ? new Date(f) : 0; return `<button data-pt="m:${x}" data-e="${e}" aria-pressed="${m === x}">${ic(f ? 'check' : i, 20)}<b>${n}</b><span>${f ? 'Enviado' + (+q ? ' ' + q.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) : '') : com && c && TP.sug(c) === x ? 'Sugerido' : ''}</span></button>`; }).join('') + '</div>';
  if (!com) { $('#ptB').innerHTML = c && c.etapa ? `<div class="pt-bt"><button data-pt="volta">${ic('left', 18)}Abrir no RD</button></div>` : ''; return; }
  const b = $('#ptB'), foco = document.activeElement && b.contains(document.activeElement);
  if (!c || A.lista) { if (!$('#ptQ')) { b.innerHTML = `<div class="pt-es"><label class="pt-q">${ic('search', 19)}<input id="ptQ" type="search" placeholder="Nome, código ou CNPJ" aria-label="Buscar cliente"></label><div id="ptL"></div><div class="pt-bt"><button data-pt="novo">${ic('userplus', 18)}Cadastrar no RD</button>${c ? `<button data-pt="fica">Cancelar</button>` : ''}</div></div>`; $('#ptQ').oninput = () => { clearTimeout(b._t); b._t = setTimeout(listar, 180); }; listar(1); } }
  else if (!foco) {
    const k = c.cliente, falta = [!k.contato && ['contato', 'Nome do proprietário', 'text'], !k.telefone && ['telefone', 'Telefone principal da empresa', 'tel'], !k.email && ['email', 'E-mail principal da empresa', 'email']].filter(Boolean);
    b.innerHTML = `<div class="pt-bt"><button data-pt="volta">${ic('left', 18)}${c.etapa ? 'Voltar ao cartão' : 'Abrir o RD'}</button><button data-pt="troca">${ic('swap', 18)}Trocar cliente</button></div>` + (falta.length ? `<form class="pt-f" id="ptF"><b>Falta no cartão</b>${falta.map(([n, l, t]) => `<input name="${n}" type="${t}" placeholder="${l}" aria-label="${l}">`).join('')}<button>Salvar no cartão</button></form>` : '');
  }
  const o = $('#ptOp'); o.hidden = !['planoacao', 'pedido', 'repasse'].includes(m); if (!o.hidden) { const so = $('#pt_op'), sp = $('#pt_pl'); if (document.activeElement !== so) so.value = cli.operadora || ''; if (document.activeElement !== sp) sp.value = cli.plano || ''; }
}
let todos = null;
async function listar(novo) {
  const u = $('#ptL'); if (!u) return; if (novo || !todos) { const r = await tpSys.rdLista(); todos = r && r.dados ? r.dados : []; if (r && r.erro) dizer(r.erro, 1); }
  const q = (($('#ptQ') || {}).value || '').trim().toLowerCase(), dg = q.replace(/\D/g, ''), bate = k => !q || [k.nome, k.codigo, k.contato, k.email].some(v => (v || '').toLowerCase().includes(q)) || (dg.length > 2 && (k.cnpj || '').replace(/\D/g, '').includes(dg));
  const l = todos.filter(c => (q ? c.etapa !== 'declinado' : TP.aberto(c)) && bate(c.cliente)).sort((a, b) => (Date.parse(a.retorno_em) || 9e15) - (Date.parse(b.retorno_em) || 9e15)).slice(0, 40); let fora = [];
  if (q.length > 1) { const r = await tpSys.buscarClientes(q), tem = new Set(todos.map(c => c.cliente_id)); fora = ((r && r.dados) || []).filter(k => !tem.has(k.id)).slice(0, 15); }
  if (!u.isConnected || q !== (($('#ptQ') || {}).value || '').trim().toLowerCase()) return;
  const lin = (id, e, i, n, s) => `<button class="pt-l" data-pt="abre:${esc(id)}" data-e="${e}"><span>${ic(i, 20)}</span><span><b>${esc(TP.mai(n))}</b><small>${esc(s)}</small></span></button>`;
  u.innerHTML = l.map(c => { return lin(c.cliente_id, c.etapa, ET[c.etapa].i, c.cliente.nome, c.cliente.codigo + ', ' + ET[c.etapa].n); }).join('') + fora.map(k => lin(k.id, 'declinado', 'home', k.nome, (k.codigo || '') + ', no dia a dia')).join('') || `<p>${q ? 'Nenhum cliente com essa busca.' : 'Nenhum cliente em venda com você agora.'}</p>`;
}

/* ---------- motivo ---------- */
function perguntar(blocos, sim = 'Registrar e copiar', nao = 'Voltar e completar') {
  return new Promise(res => {
    const d = document.createElement('div'); d.id = 'ptM'; const antes = document.activeElement, fim = v => { d.remove(); if (antes && antes.isConnected) antes.focus(); res(v); };
    d.innerHTML = `<form role="dialog" aria-modal="true" aria-label="Por quê?">${blocos.map((b, i) => `<fieldset data-i="${i}"><h2>${esc(b.t)}</h2><p>${esc(b.p)}</p><div class="pt-ch">${b.l.map(([n, ico]) => `<button type="button" data-v="${esc(n)}" aria-pressed="false">${ic(ico, 18)}${esc(n)}</button>`).join('')}</div><input maxlength="300" placeholder="Conte em poucas palavras" aria-label="Detalhe do motivo"></fieldset>`).join('')}<p class="er" role="alert"></p><div class="pe"><button type="button" data-v0>${nao}</button><button class="vai">${sim}</button></div></form>`;
    document.body.append(d); const f = $('form', d), r = blocos.map(() => ({})); $('[data-v]', d).focus();
    d.onclick = e => { const x = e.target.closest('[data-v]'); if (x) { const s = x.closest('fieldset'); r[s.dataset.i].m = x.dataset.v; $$('[data-v]', s).forEach(y => y.setAttribute('aria-pressed', y === x)); if (x.dataset.v === 'Outro') $('input', s).focus(); } else if (e.target === d || e.target.closest('[data-v0]')) fim(null); };
    d.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') fim(null); if (e.key === 'Tab') { const l = $$('button,input', d), a = l[0], z = l[l.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } };
    f.onsubmit = async e => { e.preventDefault(); $$('fieldset', d).forEach((s, i) => { r[i].d = $('input', s).value.trim(); }); const er = $('.er', d); if (r.some(x => !x.m)) { er.textContent = 'Escolha o motivo.'; return; } if (r.some(x => x.m === 'Outro' && !x.d)) { er.textContent = 'Conte o motivo em poucas palavras.'; return; } const b = $('.vai', d); b.disabled = true; for (let i = 0; i < blocos.length; i++) if (!blocos[i].foi) { let x; try { x = await blocos[i].f(r[i]); } catch (y) { x = { erro: 'Não deu certo. Confira a internet.' }; } if (x && x.erro) { er.textContent = x.erro; b.disabled = false; return; } blocos[i].foi = 1; } fim(true); };
  });
}
const assino = () => !st || !eu || Object.values(st).includes(eu.membro);
let livre = false, copiou = 0;
async function antesDeCopiar(b) {
  const c = A && A.c, m = st.tpl, nm = nomeM(m)[0]; if (!c) { dizer('Escolha o cliente primeiro.', 1); const q = $('#ptQ'); q && q.focus(); return; }
  const bl = [], vz = vazios(m), ch = vz.join();
  if (vz.length && A.vz[m] !== ch) bl.push({ t: 'Ficou em branco', p: vz.join(', ').replace(/^./, x => x.toUpperCase()) + '. Por que não preencheu?', l: [['Cliente não informou', 'person'], ['Ainda vou confirmar', 'clock'], ['Não se aplica a este cliente', 'minus'], ['Outro', 'note']], f: async r => { const x = await tpSys.nota(c.cliente.id, `${nm} sem preencher: ${vz.join(', ')}. Motivo: ${r.m}${r.d ? ' (' + r.d + ')' : ''}`); if (!x || !x.erro) A.vz[m] = ch; return x; } });
  if (bl.length && !await perguntar(bl)) return; await new Promise(r => setTimeout(r)); guardar(); livre = true; try { b.click(); } finally { livre = false; } copiou = Date.now();
}

/* opcional: levar o cartão para a etapa deste e-mail. Só acontece se a pessoa clicar */
const podeLevar = m => { const c = A && A.c, e = TP.SEGUE[m]; return c && e && vende && TP.aberto(c) && c.cliente.consultor && (TP.grau(e) > TP.grau(c.etapa) || e === 'negociacao' && c.etapa === 'followup') ? e : ''; };
async function levar(e) {
  const c = A && A.c; if (!c) return; const pul = ['documentacao', 'emissao', 'implantacao'].filter(x => TP.grau(x) > TP.grau(c.etapa) && TP.grau(x) < TP.grau(e)); let r;
  if (pul.length) { if (!await perguntar([{ t: 'Por que pular ' + pul.map(x => ET[x].n).join(', ').replace(/, ([^,]*)$/, ' e $1') + '?', p: 'O motivo fica no histórico do cliente.', l: TP.PULOS, f: q => tpSys.rdFase(c.cliente_id, e, null, q.m, q.d) }], 'Levar o cartão', 'Cancelar')) return; }
  else { r = await tpSys.rdFase(c.cliente_id, e); if (r && r.erro) return dizer(r.erro, 1); }
  await recarregar(); dizer('O cartão foi para ' + ET[e].n + '.', 0, 1);
}

/* ---------- anexos: arquivos do cliente ou do computador. O .zip só nasce quando o e-mail é copiado ---------- */
const AX = { id: null, l: null, sel: new Set(), pronto: null, n: 0, indo: 0 }, EXTA = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'heic', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt', 'zip', 'rar', 'odt', 'ods'], pesoA = n => n > 1048575 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const cliA = () => (A && A.c && A.c.cliente) || tpCli.get() || {};
async function lerAnexos(escolhe) {
  const id = AX.id; if (!id) return; const r = await tpSys.docLista(id); if (AX.id !== id) return; const antes = new Set((AX.l || []).map(d => d.id)), sol = (AX.l || []).filter(d => d.solto);
  AX.erro = r && r.erro; AX.l = [...((r && r.dados) || []), ...sol]; if (escolhe) AX.l.forEach(d => antes.has(d.id) || AX.sel.add(d.id)); desenharAnexos();
}
function anexos() {
  let e = $('#ptAn'); if (!e) { const b = $('.prev .bar'); if (!b) return; e = document.createElement('div'); e.id = 'ptAn'; b.after(e); }
  const id = cliA().id || ''; if (AX.id === id) return; Object.assign(AX, { id, l: null, sel: new Set(), pronto: null, ab: false, erro: '' }); desenharAnexos(); if (id) lerAnexos(); else AX.l = [];
}
function desenharAnexos() {
  const e = $('#ptAn'); if (!e) return; const l = AX.l || [], s = l.filter(d => AX.sel.has(d.id)), t = s.reduce((a, d) => a + (d.tamanho || 0), 0), P = AX.pronto;
  e.innerHTML = `<div class="an-t"><button data-pt="an:abre" aria-expanded="${!!AX.ab}">${ic('clip', 19)}<b>Anexos</b><span>${s.length ? `${s.length} escolhido${s.length > 1 ? 's' : ''}, ${pesoA(t)}` : AX.id && l.length ? `${l.length} no cliente` : 'Nenhum'}</span></button><label>${ic('plus', 18)}Adicionar<input type="file" id="ptArq" multiple hidden accept="${EXTA.map(x => '.' + x).join(',')}"></label></div>` +
    (AX.ab ? `<div class="an-l">${AX.indo ? `<p>Enviando ${AX.indo}</p>` : ''}${l.map(d => `<button data-pt="an:${esc(d.id)}" aria-pressed="${AX.sel.has(d.id)}"><i>${ic(AX.sel.has(d.id) ? 'check' : 'plus', 17)}</i><span><b>${esc(d.nome)}</b><small>${pesoA(d.tamanho)}</small></span></button>`).join('') || (AX.indo ? '' : `<p>${esc(AX.erro || (AX.id && !AX.l ? 'Carregando' : AX.id ? 'O cliente ainda não tem arquivos. Use Adicionar.' : 'Use Adicionar para escolher do computador.'))}</p>`)}</div>` : '') +
    (P ? P.erro ? `<p class="an-e">${ic('alert', 18)}O e-mail foi copiado, mas o anexo não ficou pronto: ${esc(P.erro)}</p>` : `<div class="an-p" draggable="true" data-k="${esc(P.k)}">${ic('doc', 24)}<span><b>${esc(P.nome)}</b><small>Arraste para a mensagem do Outlook. Também está na pasta Downloads.${P.peso > 20971520 ? ' Passa de 20 MB: o Outlook pode recusar.' : ''}</small></span><button data-pt="mostra:${esc(P.k)}">Mostrar na pasta</button></div>`
      : s.length ? `<p class="an-d">Ao copiar o e-mail, ${s.length > 1 ? 'os arquivos viram' : 'o arquivo vira'} um .zip com o nome do cliente.</p>` : '');
}
async function addAnexos(fs) {
  const id = AX.id, bons = fs.slice(0, 20).filter(f => { const x = (/\.([^.]+)$/.exec(f.name) || [0, ''])[1].toLowerCase(), m = !EXTA.includes(x) ? ': este tipo de arquivo não entra.' : f.size > 20971520 ? ' passa de 20 MB.' : !f.size ? ' está vazio.' : ''; if (m) dizer(f.name + m, 1); return !m; }); if (!bons.length) return;
  AX.ab = true; AX.pronto = null; AX.indo = bons.length; desenharAnexos();
  for (const f of bons) { let r; try { const b = new Uint8Array(await f.arrayBuffer()); r = id ? await tpSys.docEnviar(id, f.name, b) : await tpApp.anexoSolto(f.name, b); } catch (e) { r = { erro: 'não foi enviado. Confira a internet.' }; }
    if (AX.id !== id) return; AX.indo--; if (r && r.erro) { dizer(f.name + ': ' + r.erro, 1); desenharAnexos(); } else if (id) await lerAnexos(1); else { AX.l = [...(AX.l || []), { id: r.dados, nome: f.name, tamanho: f.size, solto: 1 }]; AX.sel.add(r.dados); desenharAnexos(); } }
}
function armarAnexo() { const c = cliA(), v = $('#f_empresa') || $('#c_nome'); AX.n++; AX.pronto = null; desenharAnexos(); tpApp.prepararAnexo(AX.sel.size ? { n: String(AX.n), que: nomeM(st.tpl)[0], cli: { nome: c.nome || (v && v.value) || '', codigo: c.codigo || '' }, docs: (AX.l || []).filter(d => AX.sel.has(d.id)).map(d => d.id) } : null); }
document.addEventListener('change', e => { if (e.target.id === 'ptArq') { addAnexos([...e.target.files]); e.target.value = ''; } });
document.addEventListener('dragstart', e => { const p = e.target.closest && e.target.closest('.an-p'); if (p) { e.preventDefault(); tpApp.arrastar(p.dataset.k); } });
const temArq = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files'), noAn = v => { const x = $('#ptAn'); x && x.classList.toggle('solte', v); };
document.addEventListener('dragover', e => { if (!temArq(e)) return; e.preventDefault(); const p = !document.body.classList.contains('pt-sem'); e.dataTransfer.dropEffect = p ? 'copy' : 'none'; noAn(p); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) noAn(false); });
document.addEventListener('drop', e => { if (!temArq(e)) return; e.preventDefault(); noAn(false); if (!document.body.classList.contains('pt-sem')) addAnexos([...e.dataTransfer.files]); });

/* ---------- ligações ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return; const para = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  /* copiar a Implantação regrava as vidas do cliente na base: sem nome, não passa */
  if ((t.id === 'cp' || t.id === 'cp2') && !com && st && st.tpl === 'repasse') { const v = st.vals.repasse; if (!v.lista.length || v.lista.some(x => !x.nome.trim() || x.deps.some(d => !(d.nome || '').trim()))) { para(); return dizer('Preencha o nome de todas as vidas antes de copiar.', 1); } }
  /* sem foto e telefone no programa, o e-mail sairia com a assinatura de outra pessoa */
  if (/^cp2?$/.test(t.id) && !assino()) { para(); return dizer('Falta a sua assinatura (foto, cargo e WhatsApp) no programa. Fale com o Gab.', 1); }
  if (t.id === 'cp' || t.id === 'cp2') { if (com && !livre) { para(); antesDeCopiar(t); } else { copiou = Date.now(); armarAnexo(); } return; }
  if (t.id === 'reset') { para(); if (A && A.c) { jogarFora(A.id, st.tpl); encher(A.c, A.ult); } else encher(null); redesenhar(); return; }
  if (t.id === 'outro' && com) { para(); A.lista = 1; $('#ptB').innerHTML = ''; desenhar(); noTopo(); return; }
  const p = t.dataset.pt; if (!p) return; para(); const [k, v] = p.split(':');
  if (k === 'an') { if (v === 'abre') AX.ab = !AX.ab; else { AX.sel.has(v) ? AX.sel.delete(v) : AX.sel.add(v); AX.pronto = null; } const i = '[data-pt="' + p + '"]'; desenharAnexos(); const z = $(i); z && z.focus(); } else if (k === 'mostra') tpApp.mostrar(v).then(x => x || dizer('O arquivo não está mais na pasta Downloads.', 1)); else if (k === 'm') { AX.pronto = null; escolher(v); desenharAnexos(); } else if (k === 'cat') { trocarCat(v); desenhar(); } else if (k === 'leva') levar(v); else if (k === 'abre') { $('#ptB').innerHTML = ''; abrir(v, null); } else if (k === 'volta') tpApp.irRd(A && A.c && A.c.etapa ? A.id : ''); else if (k === 'novo') tpApp.irRd('novo');
  else if (k === 'troca') { A.lista = 1; $('#ptB').innerHTML = ''; desenhar(); const q = $('#ptQ'); q && q.focus(); } else if (k === 'fica') { A.lista = 0; $('#ptB').innerHTML = ''; desenhar(); }
}, true);
document.addEventListener('submit', async e => { if (e.target.id !== 'ptF') return; e.preventDefault(); const f = e.target, p = cheio(Object.fromEntries(new FormData(f))); if (!Object.keys(p).length) return; const ruim = CAMPO.confere(f); if (ruim) { ruim.e.focus(); return dizer(ruim.m, 1); } const b = $('button', f); b.disabled = true; const r = await tpSys.rdSalvar(A.id, p); b.disabled = false; if (r.erro) return dizer(r.erro, 1); guardar(); b.blur(); document.activeElement.blur(); dizer('Salvo no cartão.'); abrir(A.id, st.tpl); });
for (const n of ['input', 'change', 'click']) document.addEventListener(n, e => { if (e.target.closest && e.target.closest('#form')) { adiar(); if (n === 'click') setTimeout(arrumarForm); } });
/* a ADM escolhe o cliente pela busca ou pela fila: quando ele muda, o e-mail puxa o cartão */
function vigiar() {
  let ant = (tpCli.get() || {}).id || '', t; const ver = () => {
    arrumarForm(); const id = (tpCli.get() || {}).id || ''; if (id === ant) { if (!com) desenhar(); return; } const era = ant; ant = id;
    if (com || (A && A.id === id)) return; if (!era && Date.now() - copiou < 5000) { A = { id, c: null, mapa: {}, ini: {}, vz: {} }; return recarregarSo(); }
    if (id) abrir(id); else { A = null; encher(null); redesenhar(); desenhar(); }
  };
  new MutationObserver(() => arrumarForm()).observe($('#form'), { childList: true });
  /* pedido atrasado: quem é da ADM já é levado ao painel da Administração, não precisa da janela aqui também */
  if (!com) { const tira = () => { const x = $('.sx-modal'); if (x && /Demanda atrasada/.test(x.textContent)) { const b = $('button', x); if (b) { b.click(); setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 60); } } }; new MutationObserver(tira).observe(document.body, { childList: true }); tira(); }
  new MutationObserver(() => { if (montando) return; if (!t) t = setTimeout(() => { t = 0; ver(); }, 30); }).observe($('.side'), { childList: true, subtree: true, characterData: true });
}
async function recarregarSo() { const r = await tpSys.rdAbrir(A.id); if (A && r.dados) { A.c = r.dados.cartao; A.c.dados = A.c.dados || {}; for (const m of Object.keys(st.vals)) { A.mapa[m] = mapa(m, A.c); A.ini[m] = ''; } desenhar(); } }
let rr; tpSys.aoEvento((t, d) => {
  if (t === 'anexo' && d && d.n === String(AX.n)) { AX.pronto = d; desenharAnexos(); }
  if (t === 'rd') { todos = null; clearTimeout(rr); rr = setTimeout(() => { recarregar(); lerAnexos(); }, 500); }
  if (t === 'rd_envio' && A && d && d.cliente_id === A.id) { jogarFora(A.id, d.modelo); todos = null; setTimeout(async () => { await recarregar(); if (!com || !A || !A.c) return; dizer('E-mail copiado e registrado no cliente.', 0, 1, podeLevar(d.modelo)); }, 350); }
});
let pronto; const aqui = new Promise(r => { pronto = r; });
window.tpPonte = { abrir: async (id, m) => { await aqui; if (!com) { if ((tpCli.get() || {}).id === id) { if (m) escolher(m); return 'ok'; } return abrir(id, m || null); } return abrir(id, m || null); } };
(async () => {
  for (let i = 0; i < 200; i++) { if (typeof setCli === 'function' && $('#tpl [data-t]') && $('#c_nome')) break; await new Promise(r => setTimeout(r, 50)); }
  const r = await tpSys.sessao().catch(() => null); eu = r && r.perfil; if (!eu) { document.body.classList.add('pt-fora'); if (r && r.config === false) pegarEstado(); return; }
  com = ['consultor', 'gestor', 'sdr'].includes(eu.papel); vende = eu.master || ['consultor', 'gestor'].includes(eu.papel); trocarCat(com ? 'com' : 'adm'); await new Promise(q => setTimeout(q, 0)); if (!pegarEstado()) return;
  document.body.classList.add('pt-ok'); document.body.classList.toggle('pt-com', com); montar(); const id = !com && (tpCli.get() || {}).id;
  encher(null); if (com) setCli(null); redesenhar(); desenhar(); vigiar(); pronto(); if (id) abrir(id);
})();
}
