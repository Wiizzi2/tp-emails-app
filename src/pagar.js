'use strict';
/* A conta dos pagamentos. A tela e o lembrete usam esta mesma conta. Datas são textos aaaa-mm-dd, no horário de Brasília. */
const PAG = (() => {
  const cent = n => Math.round((n + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100, num = v => Number(v) || 0;
  const iso = (a, m, d) => new Date(Date.UTC(a, m, d)).toISOString().slice(0, 10), mais = (s, n) => { const [a, m, d] = s.split('-').map(Number); return iso(a, m - 1, d + n); };
  const dataSP = t => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const semana = s => new Date(s + 'T12:00:00Z').getUTCDay(), util = (s, fer) => semana(s) % 6 !== 0 && !fer.includes(s);
  const uteis = (a, b, fer) => { let n = 0; for (let d = a; d <= b; d = mais(d, 1)) if (util(d, fer)) n++; return n; };
  const entre = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const reais = v => { let x = String(v == null ? '' : v).replace(/[^\d.,]/g, ''); x = x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(x) ? x.replace(/\./g, '') : x; return parseFloat(x) || 0; };
  const mensal = d => reais((d = d || {}).valor || (d.proposta || {}).vl || ((d.opcoes || []).length === 1 ? d.opcoes[0].vl : ''));
  /* o mês dividido pelos dias de pagamento. O último período vai até o fim do mês. Se cair em fim de semana ou feriado, paga no dia útil anterior */
  function periodos(a, m, dias, fer, bancos) {
    const ult = new Date(Date.UTC(a, m + 1, 0)).getUTCDate(), l = [...new Set(dias.map(d => Math.min(d, ult)))].sort((x, y) => x - y);
    return l.map((d, i) => { let v = iso(a, m, d); while (!util(v, bancos || fer)) v = mais(v, -1); return { ini: iso(a, m, i ? l[i - 1] + 1 : 1), fim: i === l.length - 1 ? iso(a, m, ult) : iso(a, m, d), vence: v, i, n: l.length }; });
  }
  const faixa = (v, g) => v <= num(g.limites[0]) ? 0 : v <= num(g.limites[1]) ? 1 : 2;
  function bonus(p, c, g) {
    if (p.variavel === 'nenhum') return null; const v = mensal(c.dados);
    if (p.variavel === 'percentual') { if (p.alcance === 'proprias' ? c.vend !== p.id : p.alcance !== 'todas' && !c.sdr) return null; const nf = cent(v * num(p.desconto) / 100), liq = cent(v - nf); return { v: cent(liq * num(p.pct) / 100), base: v, conta: { pd: num(p.desconto), nf, liq, pct: num(p.pct) } }; }
    if (c.sdr !== p.id) return null; return { v: v ? num(g[p.nivel][faixa(v, g)]) : 0, base: v };
  }
  /* custas do advogado: o que o cliente não pagou é dividido entre a TP e quem vendeu. Sem resposta, o pagamento espera */
  const custas = (c, g) => { if (!c.custas) return { falta: 1, v: 0 }; const total = num(c.custas.total), cliente = num(c.custas.cliente), resto = cent(total - cliente), dele = cent(resto * num(g.custas_pct == null ? 50 : g.custas_pct) / 100); return { v: dele ? -dele : 0, total, cliente, resto, tp: cent(resto - dele) }; };
  /* FDI: de cada venda de consultor, 10% do que ele leva (comissão menos custas) fica na reserva e volta no último pagamento de dezembro */
  const temFdi = p => p.alcance === 'proprias' && p.variavel === 'percentual';
  const fdi = (base, g) => cent(Math.max(0, cent(base)) * num(g.fdi_pct == null ? 10 : g.fdi_pct) / 100);
  /* pagamentos em aberto de uma pessoa, do mais antigo ao atual */
  function pessoa(p, q, hoje) {
    const g = q.regras, fer = q.feriados || [], meus = (q.pagamentos || []).filter(x => x.pessoa === p.id), pagos = meus.filter(x => x.pago_em), ja = new Set(pagos.flatMap(x => (x.itens || []).map(i => i.c).filter(Boolean)));
    /* cancelou antes de pagar: o Tom decide se paga. Para o SDR, paga, a não ser que ele marque o desconto */
    const meu = c => p.alcance === 'proprias' ? c.desconta : !!c.desconta_sdr, fim = p.ativo === false ? p.saiu_em : null, devolvidos = new Set(pagos.flatMap(x => (x.itens || []).map(i => i.e).filter(Boolean)));
    const livre = (q.contratos || []).map(c => ({ c, em: dataSP(c.em), b: bonus(p, c, g.faixas) })).filter(x => x.b && x.em >= p.inicio && !ja.has(x.c.id) && !(x.c.cancelou && meu(x.c) === true) && !(fim && x.c.concluida && dataSP(x.c.concluida) > fim)), usados = new Set(), sai = [];
    /* se os descontos passam do que há a receber, o que faltou vai para o pagamento seguinte */
    const ult = pagos.slice().sort((x, y) => x.ini < y.ini ? -1 : 1).pop(), leva = l => (l || []).filter(i => i.t === 'leva').reduce((s, i) => s + num(i.v), 0); let saldo = ult ? leva(ult.itens) : 0;
    /* venda paga que o cliente cancelou: volta a comissão que saiu, uma vez */
    const todos = pagos.flatMap(x => x.itens || []), liberados = new Set(todos.filter(i => i.t === 'fdiano').map(i => +i.a));
    /* o FDI da venda que ainda está na reserva não saiu: não volta, e fica com a TP */
    const volta = (q.contratos || []).filter(c => c.cancelou && meu(c) === true && ja.has(c.id) && !devolvidos.has(c.id)).map(c => ({ c, v: cent(todos.filter(i => i.c === c.id || (i.t === 'fdi' && i.f === c.id && !liberados.has(+i.a))).reduce((t, i) => t + num(i.v), 0)) })).filter(x => x.v > 0);
    let [a, m] = p.inicio.split('-').map(Number); m--;
    for (let k = 0; k < 240 && iso(a, m, 1) <= hoje; k++, m++) {
      if (m > 11) { m = 0; a++; }
      for (const per of periodos(a, m, g.dias, fer, q.bancos)) {
        if (per.ini > hoje || per.fim < p.inicio) continue; let ini = per.ini; const dentro = pagos.filter(x => x.ini <= per.fim && x.fim >= per.ini).map(x => x.fim).sort().pop();
        if (dentro) { if (dentro >= per.fim) continue; ini = mais(dentro, 1); } const de = ini < p.inicio ? p.inicio : ini, saiu = !!fim && fim < per.fim, fora = !!fim && fim < de;
        const ch = uteis(per.ini, per.fim, fer), dc = fora ? 0 : uteis(de, saiu ? fim : per.fim, fer), aj = meus.find(x => x.ini === ini && !x.pago_em) || {}, du = aj.dias == null ? dc : aj.dias, parte = per.i === per.n - 1 ? cent(num(p.fixo) - cent(num(p.fixo) / per.n) * (per.n - 1)) : cent(num(p.fixo) / per.n);
        const itens = []; if (num(p.fixo) && !fora) itens.push({ t: 'fixo', q: per.n > 1 ? `Parte ${per.i + 1} de ${per.n}` + (dc < ch ? `, ${dc} de ${ch} dias úteis` : '') : dc < ch ? `${dc} de ${ch} dias úteis` : 'Mês inteiro', v: dc < ch && ch ? cent(parte * dc / ch) : parte });
        for (const k2 of ['vt', 'vr']) if (num(p[k2]) && !fora) itens.push({ t: k2, n: du, u: num(p[k2]), v: cent(du * num(p[k2])) });
        for (const x of livre) if (!usados.has(x.c.id) && x.em <= per.fim) { usados.add(x.c.id); itens.push({ t: 'bonus', c: x.c.id, q: x.c.nome, cod: x.c.codigo, quem: x.c.consultor, em: x.em, base: x.b.base, v: x.b.v, ...(x.b.conta || {}), ...(x.b.base ? {} : { sem: 1 }) }); if (p.variavel === 'percentual' && p.alcance === 'proprias') itens.push({ t: 'custas', k: x.c.id, q: x.c.nome, ...custas(x.c, g) }); if (x.c.cancelou && p.alcance === 'proprias' && x.c.desconta == null) itens[itens.length - 1].falta = 2;
          if (temFdi(p) && x.b.base) { const k3 = itens[itens.length - 1], f = fdi(x.b.v + (k3.t === 'custas' ? k3.v : 0), g); if (f) itens.push({ t: 'fdi', f: x.c.id, q: x.c.nome, a: +per.fim.slice(0, 4), pct: num(g.fdi_pct == null ? 10 : g.fdi_pct), v: -f }); } }
        while (volta.length) { const x = volta.shift(); itens.push({ t: 'estorno', e: x.c.id, q: x.c.nome, v: -x.v }); }
        /* último pagamento de dezembro: o FDI do ano inteiro volta para o consultor */
        const ano = +per.fim.slice(0, 4); if (temFdi(p) && per.fim === ano + '-12-31' && !liberados.has(ano)) {
          const tira = new Set([...devolvidos, ...itens.filter(i => i.t === 'estorno').map(i => i.e)]), r = [...todos, ...itens].filter(i => i.t === 'fdi' && +i.a === ano && !tira.has(i.f)), bal = cent(r.reduce((t, i) => t - num(i.v), 0));
          if (bal > 0) itens.push({ t: 'fdiano', a: ano, n: r.length, v: bal }); }
        for (const x of aj.extras || []) itens.push({ t: 'extra', q: x.d || (num(x.v) < 0 ? 'Desconto' : 'Acréscimo'), v: cent(num(x.v)) });
        if (saldo && (!ult || ini > ult.ini)) { itens.push({ t: 'saldo', v: -saldo }); saldo = 0; }
        const soma = cent(itens.reduce((s, i) => s + i.v, 0)); if (soma < 0) { saldo = cent(saldo - soma); itens.push({ t: 'leva', v: -soma }); }
        if (fim && !itens.length) continue;
        sai.push({ pessoa: p, ini, de, fim: per.fim, vence: per.vence, uteis: dc, dias: aj.dias == null ? null : aj.dias, extras: aj.extras || [], itens, total: cent(itens.reduce((s, i) => s + i.v, 0)), faltam: entre(hoje, per.vence) });
      }
    }
    return sai;
  }
  /* quem saiu recebe o fixo até o dia da saída e as vendas que já tinha concluído */
  const abertos = (q, hoje) => (q.pessoas || []).filter(p => p.ativo || p.saiu_em).flatMap(p => pessoa(p, q, hoje)).sort((x, y) => x.vence < y.vence ? -1 : x.vence > y.vence ? 1 : 0);
  const din = n => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /* o lembrete: um por dia, a partir de "lembrar" dias antes, até marcar como pago */
  function aviso(q, hoje) {
    const l = abertos(q, hoje).filter(x => x.total > 0 && x.faltam <= num(q.regras.lembrar)); if (!l.length) return null;
    const at = l.filter(x => x.faltam < 0), hj = l.filter(x => !x.faltam), s = at.length ? at : hj.length ? hj : l, t = din(s.reduce((a, x) => a + x.total, 0)), g = [...new Set(s.map(x => x.pessoa.nome.split(' ')[0]))].join(', ').replace(/, ([^,]*)$/, ' e $1');
    return { titulo: at.length ? 'Pagamento atrasado' : hj.length ? 'Dia de pagamento' : l[0].faltam === 1 ? 'Pagamento amanhã' : `Pagamento em ${l[0].faltam} dias`, texto: `${g}. Total de ${t}.`, mal: !!at.length };
  }
  return { periodos, pessoa, abertos, aviso, dataSP, uteis, mensal, bonus, mais, entre, cent, din, faixa, custas, reais, fdi, temFdi };
})();
if (typeof module !== 'undefined') module.exports = PAG;
