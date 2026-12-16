'use strict';
/* pedido da ADM que passou 1 hora do prazo: o Tom recebe um aviso por pedido. Pausado não conta */
const HORA = 3600000, RECEBE = ['tom'];
const faz = ms => { const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d} ${d > 1 ? 'dias' : 'dia'}` : `${h}h${String(m % 60).padStart(2, '0')}`; };
const nome1 = n => String(n || '').trim().split(/\s+/)[0];
/* vistos = { id do pedido: prazo já avisado }. Prazo novo (urgência mudou, pausa) vale aviso novo */
function conferir(lista, vistos, agora = Date.now()) {
  const est = (lista || []).filter(t => !t.pausada_em && t.prazo && ['pendente', 'andamento'].includes(t.status) && agora - Date.parse(t.prazo) >= HORA).sort((a, b) => Date.parse(a.prazo) - Date.parse(b.prazo));
  const novos = est.filter(t => (vistos || {})[t.id] !== t.prazo), guarda = Object.fromEntries(est.map(t => [t.id, t.prazo])); let aviso = null;
  if (novos.length === 1) { const t = novos[0], q = t.quem_iniciou && nome1(t.quem_iniciou.nome); aviso = { titulo: 'Pedido da ADM estourou o prazo', texto: [t.titulo, t.cliente && t.cliente.nome && !String(t.titulo).includes(t.cliente.nome) && t.cliente.nome, `Atrasado há ${faz(agora - Date.parse(t.prazo))}`, q ? `Com ${q}` : 'Ninguém começou'].filter(Boolean).join('. ') + '.' }; }
  else if (novos.length) aviso = { titulo: `${novos.length} pedidos da ADM estouraram o prazo`, texto: `O mais antigo está atrasado há ${faz(agora - Date.parse(novos[0].prazo))}: ${novos[0].titulo}.` };
  return { aviso, vistos: guarda };
}
module.exports = { conferir, RECEBE };
