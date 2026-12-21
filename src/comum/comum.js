'use strict';
/* O que o RD e o E-mails têm em comum: a trilha, o cartão preto e os motivos de pular. */
const TP = (() => {
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const ic = (n, t = 20) => `<svg aria-hidden="true" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${IC[n] || IC.note}"/></svg>`;
  const prim = n => String(n || '').trim().split(/\s+/)[0] || '';
  const ET = {
    leads: { n: 'Leads', i: 'inbox', f: 'Ligar para o cliente' }, sdr: { n: 'SDR', i: 'userplus', f: 'Ligar para o cliente' }, ligacao: { n: 'Ligação', i: 'phone', f: 'Ligar para o cliente' },
    curto: { n: 'Retorno curto', i: 'clock', s: 'até 30 dias', f: 'Retornar na data marcada' }, longo: { n: 'Retorno longo', i: 'cal', s: 'mais de 30 dias', f: 'Retornar na data marcada' }, followup: { n: 'Follow-up', i: 'undo', f: 'Retomar a conversa' },
    negociacao: { n: 'Negociação', i: 'chat', f: 'Alinhar o plano com o cliente' }, documentacao: { n: 'Documentação', i: 'clip', f: 'Juntar os documentos' }, emissao: { n: 'Emissão', i: 'doc', f: 'Emitir e colher a assinatura' }, implantacao: { n: 'Implantação', i: 'door', f: 'Implantar na operadora' },
    ganho: { n: 'Carteira', i: 'trophy' }, declinado: { n: 'Declinado', i: 'x' }
  };
  /* as colunas do funil (Leads e SDR dividem a coluna Novos) e a trilha do cartão */
  const ORDEM = ['leads', 'sdr', 'ligacao', 'curto', 'longo', 'followup', 'negociacao', 'documentacao', 'emissao', 'implantacao'], TRI = ['leads', 'ligacao', 'negociacao', 'documentacao', 'emissao', 'implantacao'], TRIN = ['Novos', 'Ligação', 'Negociação', 'Documentação', 'Emissão', 'Implantação'];
  const grau = e => ({ leads: 1, sdr: 1, ligacao: 2, curto: 2, longo: 2, followup: 3, negociacao: 3, documentacao: 4, emissao: 5, implantacao: 6, ganho: 7 }[e] || 0), no = e => Math.min(5, Math.max(0, grau(e) - 1));
  const mai = v => String(v == null ? '' : v).toLocaleUpperCase('pt-BR');
  /* investimento mensal do cartão: o digitado, o da proposta ou o da única opção do Estudo */
  const reais = v => { let x = String(v || '').replace(/[^\d.,]/g, ''); x = x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x; return parseFloat(x) || 0; };
  const valorTx = c => { const d = c.dados || {}; return d.valor || (d.proposta || {}).vl || ((d.opcoes || []).length === 1 ? d.opcoes[0].vl : '') || ''; }, valor = c => reais(valorTx(c)), din = n => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /* e-mails da venda. Eles não mexem na etapa: só o cartão mexe */
  const PASSOS = [
    { m: 'primeiro', n: 'Primeiro contato', et: 'contato', i: 'phone', t: 'Apresente-se ao cliente' },
    { m: 'cotacao', n: 'Estudo Personalizado', et: 'estudo', i: 'doc', t: 'Envie o Estudo Personalizado' },
    { m: 'planoacao', n: 'Plano de Ação', et: 'negociacao', i: 'task', t: 'Formalize o Plano de Ação' },
    { m: 'pedido', n: 'Pedido para assinatura', et: 'negociacao', i: 'pen', t: 'O cliente aceitou? Envie o pedido' },
    { m: 'repasse', n: 'Repasse de implantação', et: 'fechamento', i: 'trophy', t: 'Assinou? Repasse para a ADM' }
  ];
  const passo = m => PASSOS.find(p => p.m === m);
  const PULOS = [['Feito por WhatsApp', 'chat'], ['Feito por telefone', 'phone'], ['Feito em reunião', 'user'], ['Cliente pediu para adiantar', 'skip'], ['Não se aplica a este cliente', 'minus'], ['Outro', 'note']];
  const OPERADORAS = ['Amil', 'Bradesco Saúde', 'SulAmérica', 'Porto Saúde', 'Alice', 'Unimed', 'Hapvida', 'NotreDame Saúde', 'Omint', 'MedSênior'];
  const ORIGENS = ['Indicação', 'Ligação', 'Mensagem no WhatsApp', 'Site', 'Instagram', 'Google', 'LinkedIn', 'Evento', 'Retomando contato', 'Outro'];
  const ACOM = ['Enfermaria', 'Apartamento'], COP = ['Sem coparticipação', 'Com coparticipação', 'Sem coparticipação, exceto terapias'];
  const dia0 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), hora = d => d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  function quando(iso) {
    if (!iso) return 'Sem data'; const d = new Date(iso), n = Math.round((dia0(d) - dia0(new Date())) / 864e5);
    if (n === 0) return 'Hoje, ' + hora(d); if (n === 1) return 'Amanhã, ' + hora(d); if (n === -1) return 'Ontem, ' + hora(d);
    if (n > 1 && n < 7) return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long' }).replace('-feira', '').replace(/^./, x => x.toUpperCase()) + ', ' + hora(d);
    return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) + ', ' + hora(d);
  }
  const SEGUE = { cotacao: 'negociacao', planoacao: 'negociacao', pedido: 'documentacao', repasse: 'implantacao' };
  const sug = c => { const g = grau(c.etapa); return !c.etapa ? '' : g < 3 ? 'primeiro' : g === 3 ? c.feitos && c.feitos.cotacao ? 'planoacao' : 'cotacao' : g < 6 ? 'pedido' : 'repasse'; };
  const dias = iso => iso ? Math.max(0, Math.round((dia0(new Date()) - dia0(new Date(iso))) / 864e5)) : 0, ha = n => n === 0 ? 'desde hoje' : n === 1 ? 'há 1 dia' : 'há ' + n + ' dias';
  const aberto = c => !!c.etapa && !['ganho', 'declinado'].includes(c.etapa), atrasado = c => aberto(c) && c.retorno_em && Date.parse(c.retorno_em) < Date.now();
  /* desenha ou atualiza o cartão preto; quando a etapa muda, ele brilha */
  function cartao(el, c) {
    const cl = c.cliente, id = c.cliente_id || cl.id || '';
    if (el.dataset.id !== id || !el.firstElementChild) {
      el.className = 'cartao'; el.dataset.id = id; delete el.dataset.e;
      el.innerHTML = Object.keys(ET).map(e => `<i class="cor" data-e="${e}"></i>`).join('') + `<i class="raio"></i><div class="topo"><span class="lg" role="img" aria-label="TP Consultoria"></span><span class="cod"></span></div><h2></h2><p class="ct"></p><div class="tri"></div><div class="trilho" hidden><i></i>${TRI.map(e => `<span data-no="${e}">${ic(ET[e].i, 17)}</span>`).join('')}</div>`;
    }
    const q = s => el.querySelector(s), era = el.dataset.e;
    el.querySelectorAll('.cor').forEach(x => x.classList.toggle('on', x.dataset.e === c.etapa));
    q('.cod').textContent = cl.codigo || ''; q('h2').textContent = mai(cl.nome); q('.ct').textContent = [mai(cl.contato), cl.telefone, cl.email].filter(Boolean).join(', ') || 'Sem contato ainda';
    const at = atrasado(c), d = cl.consultor, l = c.etapa ? [['flag', 'Onde está', ET[c.etapa].n], ...(valor(c) ? [['money', 'Investimento', din(valor(c))]] : []), aberto(c) ? c.retorno_em ? [at ? 'alert' : 'clock', 'Retorno', at ? 'Atrasado, era ' + quando(c.retorno_em).toLowerCase() : quando(c.retorno_em), at] : ['clock', 'Nesta etapa', ha(dias(c.etapa_em))] : ['clock', 'Saiu em', c.fechado_em ? new Date(c.fechado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''], ['person', 'Com quem', d ? mai(d.nome) : 'A DEFINIR']] : [['flag', 'Onde está', 'Carteira'], ['person', 'Com quem', cl.consultor ? mai(cl.consultor.nome) : 'TP']];
    q('.tri').innerHTML = l.map(([i, r, v, a]) => `<div class="${a ? 'at' : ''}"><span>${ic(i, 15)}${r}</span><b>${esc(v)}</b></div>`).join('');
    const t = q('.trilho'); t.hidden = !c.etapa; if (!c.etapa) return;
    const n = c.etapa === 'ganho' ? 6 : no(c.etapa); t.querySelector('i').style.transform = `scaleX(${Math.min(n, 5) / 5})`;
    t.querySelectorAll('span').forEach((x, i) => {
      const e = TRI[i], aq = i === n && c.etapa !== 'declinado' ? c.etapa : e, pu = c.pulos && c.pulos[e], agora = i === n && c.etapa !== 'declinado';
      x.className = c.etapa === 'declinado' ? '' : agora ? 'at' : i < n ? (pu ? 'pulo' : 'ok') : ''; agora ? x.dataset.e = aq : delete x.dataset.e; if (x.dataset.ic !== aq) { x.dataset.ic = aq; x.innerHTML = ic(ET[aq].i, 17); }
      x.title = (aq === e ? TRIN[i] : ET[aq].n) + (pu && i < n ? '. Pulada: ' + pu.motivo : '');
    });
    if (era && era !== c.etapa && c.etapa !== 'declinado') { el.classList.remove('anda'); void el.offsetWidth; el.classList.add('anda'); }
    el.dataset.e = c.etapa;
  }
  return { esc, ic, prim, ET, ORDEM, TRI, TRIN, grau, no, mai, valor, valorTx, din, PASSOS, passo, sug, SEGUE, dias, ha, PULOS, OPERADORAS, ORIGENS, ACOM, COP, dia0, hora, quando, aberto, atrasado, cartao };
})();

/* O que cada campo aceita. Vale para o RD, o Pagar e o E-mails: a letra ou o símbolo errado nem entra, e o que for colado é limpo. */
const CAMPO = (() => {
  const dig = v => String(v || '').replace(/\D/g, ''), corta = (v, casas) => { let x = v.replace(/[^\d.,]/g, ''); const i = x.indexOf(','); if (i >= 0) x = x.slice(0, i + 1) + x.slice(i + 1).replace(/[.,]/g, '').slice(0, casas); return x.slice(0, 16); };
  const mascara = (d, m) => { let o = '', i = 0; for (const c of m) { if (i >= d.length) break; o += c === '#' ? d[i++] : c; } return o; };
  const num = v => { let x = corta(String(v || ''), 3); x = x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x; return parseFloat(x); };
  const reais = v => { const s = /^\s*-/.test(v) ? '-' : '', n = num(v); return isNaN(n) ? '' : s + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const fone = v => { if (/^\s*\+(?!5?5?$|55)/.test(v)) return '+' + dig(v).slice(0, 15); let d = dig(v); if (/^\s*\+/.test(v) && d.length < 3) return '+' + d; if (d.startsWith('55') && (d.length > 11 || /^\s*\+/.test(v))) d = d.slice(2); d = d.replace(/^0+/, '').slice(0, 11); return mascara(d, d.length > 10 ? '(##) #####-####' : '(##) ####-####'); };
  const cnpj = v => { const x = String(v).toUpperCase().replace(/[^0-9A-Z]/g, ''); let o = ''; for (const c of x) { if (o.length === 14) break; if (o.length < 12 || /\d/.test(c)) o += c; } return mascara(o, '##.###.###/####-##'); };
  /* t: o que pode ser digitado; l: limpa o que foi colado; b: arruma ao sair do campo; d: a dica */
  const R = {
    dinheiro: { t: /[\d.,]/, l: v => corta(v, 2), b: reais, d: 'Só o valor, em números', m: 'decimal' },
    ajuste: { t: /[\d.,-]/, l: v => (/^\s*-/.test(v) ? '-' : '') + corta(v, 2), b: reais, d: 'Só o valor. Use - para descontar', m: 'text' },
    pct: { t: /[\d.,]/, l: v => { let x = corta(v.replace(/\./g, ','), 3); while (num(x) > 100) x = x.slice(0, -1); return x; }, d: 'Só números, até 100', m: 'decimal' },
    inteiro: { t: /\d/, l: v => dig(v).slice(0, 5), d: 'Só números', m: 'numeric' },
    lista: { t: /[\d, ]/, l: v => v.replace(/\s*[;\/]\s*|\s+e\s+/g, ', ').replace(/[^\d, ]/g, '').replace(/ {2,}/g, ' '), d: 'Só números, separados por vírgula', m: 'text' },
    nome: { t: /[\p{L}\p{M} '’.-]/u, l: v => v.replace(/[^\p{L}\p{M} '’.-]/gu, '').replace(/ {2,}/g, ' '), d: 'Só letras' },
    empresa: { t: /[\p{L}\p{M}\d &'’.,()\/ºª+-]/u, l: v => v.replace(/[^\p{L}\p{M}\d &'’.,()\/ºª+-]/gu, '').replace(/ {2,}/g, ' '), d: 'Só letras, números e & . , - /' },
    cnpj: { t: /[0-9a-z./-]/i, l: cnpj, d: 'Só números e, nos CNPJs novos, letras' },
    cpf: { t: /[\d.-]/, l: v => mascara(dig(v).slice(0, 11), '###.###.###-##'), d: 'Só números', m: 'numeric' },
    fone: { t: /[\d()+ -]/, l: fone, d: 'Só números, com DDD', m: 'tel' },
    email: { t: /[a-z0-9._%+@-]/i, l: v => v.normalize('NFD').replace(/[^a-z0-9._%+@-]/gi, '').toLowerCase(), d: 'Sem espaço, acento ou vírgula', m: 'email' },
    link: { t: /\S/, l: v => v.replace(/\s/g, ''), d: 'Sem espaços', m: 'url' },
    codigo: { t: /[\p{L}\d.\/ -]/u, l: v => v.replace(/[^\p{L}\d.\/ -]/gu, ''), d: 'Só letras, números, ponto, barra e traço' }
  };
  const NOMES = { contato: 'nome', decisor: 'nome', indicador: 'empresa', dependentes: 'empresa', plano_hoje: 'empresa', concorrente: 'empresa', idades: 'lista', telefone: 'fone', email: 'email', vidas: 'inteiro', valor: 'dinheiro', custo_hoje: 'dinheiro', teto: 'dinheiro', f_indicador: 'empresa', f_vidas: 'inteiro', f_copPct: 'pct', f_prop: 'codigo', f_link: 'link', f_portal: 'link' };
  const ROT = [[/\(R\$/, 'dinheiro'], [/^nome completo|^nome d[oe] /i, 'nome'], [/^e-mail$/i, 'email'], [/^telefone/i, 'fone'], [/^n[ºo] de vidas/i, 'inteiro']];
  const regra = e => {
    if (!e || e.tagName !== 'INPUT' || /^(search|password|file|date|time|datetime-local|checkbox|radio)$/.test(e.type)) return null; if (e.type === 'number') return R.inteiro;
    let k = e.dataset.r || NOMES[e.name] || NOMES[e.dataset.ov] || NOMES[e.id]; if (!k && e.closest('#form')) { const l = e.closest('label') || (e.id && document.querySelector(`label[for="${e.id}"]`)), t = l ? l.textContent.trim() : ''; k = (ROT.find(x => x[0].test(t)) || [])[1]; } return R[k] || (e.type === 'email' ? R.email : null);
  };
  let dica, some; const diz = (e, t) => { if (!dica) { dica = document.createElement('div'); dica.id = 'dicaCampo'; dica.setAttribute('role', 'status'); document.body.append(dica); } const b = e.getBoundingClientRect(); dica.textContent = t; dica.style.left = Math.max(8, Math.min(b.left, innerWidth - 320)) + 'px'; dica.style.top = (b.bottom + 46 > innerHeight ? b.top - 42 : b.bottom + 6) + 'px'; dica.className = 'on'; clearTimeout(some); some = setTimeout(() => { dica.className = ''; }, 1900); };
  const mexeu = new WeakSet(), peso = s => s.replace(/[^\p{L}\p{M}\d]/gu, '').length;
  function limpar(e, r) {
    if (e.type === 'number') return; const v = e.value, n = r.l(v); if (n === v) return; let p = null; try { p = e.selectionStart; } catch { } const at = p == null ? 0 : peso(v.slice(0, p)), fim = p == null || p >= v.length;
    if (/[^\s.,()\/+-]/.test(v) && peso(n) < peso(v)) diz(e, r.d); e.value = n; if (p == null) return; let i = n.length; if (!fim) { i = 0; for (let c = 0; i < n.length && c < at; i++) if (/[\p{L}\p{M}\d]/u.test(n[i])) c++; } try { e.setSelectionRange(i, i); } catch { }
  }
  document.addEventListener('beforeinput', ev => { const r = !ev.isComposing && ev.inputType === 'insertText' && ev.data && regra(ev.target); if (r && ![...ev.data].some(c => r.t.test(c))) { ev.preventDefault(); ev.stopPropagation(); diz(ev.target, r.d); } }, true);
  document.addEventListener('input', ev => { const r = regra(ev.target); if (!r || ev.isComposing) return; mexeu.add(ev.target); limpar(ev.target, r); }, true);
  document.addEventListener('compositionend', ev => { const e = ev.target, r = regra(e); if (r) { const v = e.value; limpar(e, r); if (e.value !== v) e.dispatchEvent(new Event('input', { bubbles: true })); } }, true);
  document.addEventListener('focusin', ev => { const r = regra(ev.target); if (r && r.m && ev.target.inputMode !== r.m) ev.target.inputMode = r.m; }, true);
  document.addEventListener('focusout', ev => { const e = ev.target, r = regra(e); if (!r || !r.b || !mexeu.has(e)) return; mexeu.delete(e); const n = r.b(e.value); if (n !== e.value) { e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); mexeu.delete(e); } }, true);
  /* dígitos verificadores. No CNPJ com letras, cada letra vale o código dela menos 48 */
  const dv = (s, ps) => { const r = [...s].reduce((a, c, i) => a + (c.charCodeAt(0) - 48) * ps[i], 0) % 11; return r < 2 ? 0 : 11 - r; }, P1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const cnpjOk = v => { const x = String(v).toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^[0-9A-Z]{12}\d{2}$/.test(x) && !/^(.)\1+$/.test(x) && dv(x.slice(0, 12), P1) === +x[12] && dv(x.slice(0, 13), [6, ...P1]) === +x[13]; };
  const cpfOk = v => { const x = dig(v), f = n => dv(x.slice(0, n), Array.from({ length: n }, (_, i) => n + 1 - i)); return x.length === 11 && !/^(.)\1+$/.test(x) && f(9) === +x[9] && f(10) === +x[10]; };
  const foneOk = v => /^\+/.test(v) ? dig(v).length >= 8 : /^[1-9]\d{9,10}$/.test(dig(v).replace(/^55(?=\d{10,11}$)/, '')), emailOk = v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v);
  /* antes de salvar: só reclama do que a pessoa escreveu agora; cadastro antigo continua podendo ser salvo */
  const confere = f => { for (const e of f.querySelectorAll('input')) { const r = regra(e), v = e.value.trim(); if (!r || !v || v === e.defaultValue.trim() || e.offsetParent === null) continue; const m = r === R.cnpj ? !cnpjOk(v) && 'Confira o CNPJ: algum número não bate.' : r === R.cpf ? !cpfOk(v) && 'Confira o CPF: algum número não bate.' : r === R.fone ? !foneOk(v) && 'Confira o telefone, com o DDD.' : r === R.email ? !emailOk(v) && 'Confira o e-mail.' : ''; if (m) return { e, m }; } return null; };
  return { R, regra, reais, num, cnpjOk, cpfOk, foneOk, emailOk, confere };
})();
