'use strict';
/* Ligação do Ecossistema TP (RD e E-mails) com a base central (Supabase).
   Roda no processo principal: a página nunca vê chaves nem sessão. */
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let sb = null, push = () => {}, canal = null, canalRd = null, eu = null;

/* config.json: {"url":"https://xxxx.supabase.co","anonKey":"..."} (a chave anon é pública por natureza; a segurança está nas regras do banco) */
function lerConfig() {
  for (const p of [path.join(app.getPath('userData'), 'config-base.json'), path.join(__dirname, 'config.json')]) {
    try { const c = JSON.parse(fs.readFileSync(p, 'utf8')); if (/^https:\/\/\S+\.supabase\.co\/?$/.test(c.url || '') && /^ey|^sb_publishable_/.test(c.anonKey || '')) return c; } catch {}
  }
  return null;
}

/* sessão guardada criptografada pelo Windows (DPAPI) */
const arqSessao = () => path.join(app.getPath('userData'), 'sessao.bin');
const cofre = {
  ler() { try { const b = fs.readFileSync(arqSessao()); const t = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : b.toString('utf8'); return JSON.parse(t); } catch { return {}; } },
  gravar(o) { try { const t = JSON.stringify(o); fs.writeFileSync(arqSessao(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t) : Buffer.from(t)); } catch {} }
};
const storage = {
  getItem: k => cofre.ler()[k] ?? null,
  setItem: (k, v) => { const o = cofre.ler(); o[k] = v; cofre.gravar(o); },
  removeItem: k => { const o = cofre.ler(); delete o[k]; cofre.gravar(o); }
};

function iniciar(onEvento) {
  push = onEvento || push;
  const cfg = lerConfig();
  if (!cfg) return false;
  const { createClient } = require('@supabase/supabase-js');
  const WebSocket = require('ws');
  sb = createClient(cfg.url, cfg.anonKey, {
    auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    realtime: { transport: WebSocket, params: { eventsPerSecond: 5 } }
  });
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { eu = null; pararTempoReal(); push('sessao', null); } });
  return true;
}

const erro = e => ({ erro: traduz((e && (e.message || e.error_description)) || String(e)) });
function traduz(m) {
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'Confirme o seu e-mail antes de entrar (veja a caixa de entrada).';
  if (/logins? (are|is) disabled|provider is disabled/i.test(m)) return 'O login por e-mail está desligado na base. Fale com o administrador do sistema.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  if (/urgencia|pausada_em/.test(m) && /row-level|policy|0 rows/i.test(m)) return 'Só a Administração muda a urgência ou pausa o prazo.';
  if (/permission denied/i.test(m)) return 'Sem permissão na base. Fale com o administrador do sistema.';
  if (/fetch failed|network|ENOTFOUND|ECONN/i.test(m)) return 'Sem conexão com a base. Confira a internet.';
  return m;
}
// 1.6.0: campos de prazo (06). Se a base ainda não tem o 06, cai para os campos antigos sem quebrar.
let tem06 = true;
const PZ = ',urgencia,prazo,alerta_em,pausada_em';
const ok6 = async (montar) => { if (tem06) { const r = await ok(montar(PZ)); if (!(r.erro && /urgencia|prazo|alerta_em|pausada_em/.test(r.erro))) return r; tem06 = false; } return ok(montar('')); };
const muda6 = async (id, campos) => {
  const r = await ok(sb.from('tarefas').update(campos).eq('id', id).select('id'));
  if (r.erro) return r;
  if (!r.dados || !r.dados.length) return { erro: 'Só a Administração muda a urgência ou pausa o prazo.' };
  return r;
};
const ok = async (p) => { try { const r = await p; if (r && r.error) return erro(r.error); return { dados: r ? r.data : null }; } catch (e) { return erro(e); } };

async function perfil() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  let { data, error } = await sb.from('perfis').select('id,email,nome,membro,area,papel,ativo,master,lider_sdr').eq('id', user.id).single();
  if (error) ({ data, error } = await sb.from('perfis').select('id,email,nome,membro,area,papel,ativo,master').eq('id', user.id).single());   // base ainda sem o 16
  if (error) ({ data } = await sb.from('perfis').select('id,email,nome,membro,area,papel,ativo').eq('id', user.id).single());   // base ainda sem o 07
  return data || { id: user.id, email: user.email, ativo: false };
}

async function sessao() {
  if (!sb) return { config: false };
  try { eu = await perfil(); } catch { eu = null; }
  if (eu && eu.ativo) iniciarTempoReal();
  return { config: true, perfil: eu };
}

async function entrar(email, senha) {
  if (!sb) return { erro: 'Base não configurada.' };
  const r = await sb.auth.signInWithPassword({ email: String(email || '').trim().toLowerCase(), password: String(senha || '') });
  if (r.error) return erro(r.error);
  eu = await perfil();
  if (!eu || !eu.ativo) { await sb.auth.signOut(); return { erro: 'Seu acesso ainda não foi liberado. Peça ao administrador para incluir o seu e-mail na equipe.' }; }
  iniciarTempoReal();
  return { perfil: eu };
}
async function sair() { if (sb) await sb.auth.signOut(); eu = null; pararTempoReal(); return true; }
async function esqueci(email) { if (!sb) return { erro: 'Base não configurada.' }; return ok(sb.auth.resetPasswordForEmail(String(email || '').trim().toLowerCase())); }
async function trocarSenha(nova) { if (!sb) return { erro: 'Base não configurada.' }; return ok(sb.auth.updateUser({ password: String(nova || '') })); }

/* ---------- avisos em tempo real ---------- */
function iniciarTempoReal() {
  if (!sb || canal || !eu) return;
  canal = sb.channel('tp-' + eu.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'recados' }, p => { if (p.new && p.new.de !== eu.id) push('recado', p.new); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tarefas' }, p => {
      push('fila', null);
      const t = p.new || {};
      if (t.tipo !== 'demanda' || !eu) return;
      if (p.eventType === 'INSERT' && t.criado_por !== eu.id && ['adm', 'select'].includes(eu.papel)) push('demanda_nova', t);
      /* só avisa quando OUTRA pessoa mexeu: a ADM respondeu, começou ou concluiu; ou o consultor respondeu */
      if (p.eventType === 'UPDATE' && t.atualizada_por && t.atualizada_por !== eu.id) {
        if (t.criado_por === eu.id) push('demanda_status', t);
        else if (['adm', 'select'].includes(eu.papel) && t.atualizada_por === t.criado_por) push('demanda_resposta', t);
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'demanda_notas' }, p => push('nota', p.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensagens' }, async p => {
      const m = p.new; if (!m || !eu) return;
      if (m.autor !== eu.id) m.autor_nome = await nomeDe(m.autor);
      push('mensagem', m);
    })
    .subscribe();
  /* canal próprio: se a base ainda não tiver o RD, os recados e o chat não são afetados */
  canalRd = sb.channel('tp-rd-' + eu.id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tentativas_dup' }, async p => { const t = p.new || {}; if (!eu || t.quem === eu.id) return; push('rd_duplicado', { quem: await nomeDe(t.quem), cliente_id: t.cliente_id }); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'rd_cartoes' }, p => {
      push('rd', null);
      const t = p.new || {}; if (!eu || !t.cliente_id) return;
      const agora = x => x && Math.abs(Date.now() - Date.parse(x)) < 120000;
      const chave = t.cliente_id + t.dist_em;
      if (t.dist_para === eu.id && t.dist_por !== eu.id && agora(t.dist_em) && !avisados.has(chave)) { avisados.add(chave); push('rd_recebi', { cliente_id: t.cliente_id }); }
      /* devolvido pelo consultor, ou reativado por quem lidera os SDRs */
      const ch3 = t.cliente_id + 'v' + t.dist_em;
      if (t.sdr_id === eu.id && !t.recebido_em && !t.dist_para && t.dist_em && t.dist_por !== eu.id && t.fase === 'sdr' && agora(t.dist_em) && !avisados.has(ch3)) { avisados.add(ch3); push('rd_devolvido', { cliente_id: t.cliente_id }); }
      const ch2 = t.cliente_id + 'd' + t.mudou_em;
      if ((p.eventType === 'INSERT' && !t.recebido_em && !t.sdr_id) && t.mudou_por !== eu.id && agora(t.mudou_em) && (eu.papel === 'gestor' || eu.master) && !avisados.has(ch2)) { avisados.add(ch2); push('rd_distribuir', { cliente_id: t.cliente_id }); }
    })
    .subscribe();
}
const avisados = new Set();
const nomes = new Map();
async function nomeDe(id) {
  if (nomes.has(id)) return nomes.get(id);
  try { const r = await sb.from('perfis').select('nome').eq('id', id).single(); const n = (r.data && r.data.nome) || 'Colega'; nomes.set(id, n); return n; } catch { return 'Colega'; }
}
function pararTempoReal() { if (canal && sb) sb.removeChannel(canal); if (canalRd && sb) sb.removeChannel(canalRd); canal = canalRd = null; }

/* ---------- RD ---------- */
const UUID = /^[0-9a-f-]{36}$/i;
const semRd = e => /rd_[a-z]+|documentos|ajustes/.test(e || '') && /schema cache|does not exist|could not find/i.test(e);
const rpc = async (fn, args) => { const r = await ok(sb.rpc(fn, args)); return semRd(r.erro) ? { erro: 'A base ainda não tem o RD.', sem_rd: true } : r; };
const CARTAO = 'cliente_id,fase,fase_max,etapa,ordem_max,retorno_em,motivo,dados,feitos,pulos,sdr_id,sdr_pessoa,entrou_em,recebido_em,dist_em,fechado_em,mudou_em,etapa_em,cliente:clientes!inner(id,codigo,nome,contato,cnpj,email,telefone,operadora,plano,docs:documentos(count),consultor:perfis!clientes_consultor_id_fkey(id,nome,membro))';
/* a coluna do cartão: Retorno vira longo (mais de 30 dias), curto ou, no dia, Ligação. Anda sozinha com o calendário */
const coluna = c => {
  if (c.fase !== 'retorno') return c.fase; if (!c.retorno_em) return 'ligacao';
  const d0 = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((d0(new Date(c.retorno_em)) - d0(new Date())) / 864e5);
  return n <= 0 ? 'ligacao' : n <= 30 ? 'curto' : 'longo';
};
const comColuna = c => c && c.fase ? { ...c, etapa: coluna(c) } : c;
/* até a 2.0 os modelos vinham com valores de exemplo: e-mails de antes disso não servem de memória */
const LIMPOS = '2026-12-16T03:00:00Z';
const DOC = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', txt: 'text/plain', zip: 'application/zip', rar: 'application/vnd.rar', odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet' };
const rd = {
  rdLista: async () => {
    const d = new Date(), desde = new Date(d.getFullYear(), d.getMonth() - 11, 1).toISOString(), tudo = [];
    for (let i = 0; i < 20; i++) {
      const r = await ok(sb.from('rd_cartoes').select(CARTAO).or('fechado_em.is.null,fechado_em.gte.' + desde).order('cliente_id').range(i * 1000, i * 1000 + 999));
      if (r.erro) return semRd(r.erro) ? { erro: 'A base ainda não tem o RD.', sem_rd: true } : r;
      tudo.push(...r.dados.map(comColuna)); if (r.dados.length < 1000) break;
    }
    return { dados: tudo };
  },
  /* quem já é cliente e não passou pelo RD: entra só no espaço Clientes */
  clientesLista: async () => {
    const tudo = [];
    for (let i = 0; i < 20; i++) {
      const r = await ok(sb.from('clientes').select('id,codigo,nome,contato,cnpj,email,telefone,operadora,plano,etapa,docs:documentos(count),consultor:perfis!clientes_consultor_id_fkey(id,nome,membro)').order('id').range(i * 1000, i * 1000 + 999));
      if (r.erro) return r; tudo.push(...r.dados); if (r.dados.length < 1000) break;
    }
    return { dados: tudo };
  },
  rdEventos: (id, tudo) => ok(sb.from('eventos').select('id,tipo,descricao,created_at,dados,autor:perfis(nome,membro)').eq('cliente_id', id).order('id', { ascending: false }).limit(tudo ? 1000 : 60)),
  /* tudo o que o E-mails precisa de um cliente: o cartão (ou só o cliente, se ele já está no dia a dia) e o último envio de cada modelo */
  rdAbrir: async (id) => {
    const [c, e] = await Promise.all([ok(sb.from('rd_cartoes').select(CARTAO).eq('cliente_id', id).maybeSingle()), ok(sb.from('envios').select('modelo,dados').eq('cliente_id', id).gte('created_at', LIMPOS).order('created_at', { ascending: false }).limit(40))]);
    if (c.erro) return semRd(c.erro) ? { erro: 'A base ainda não foi atualizada para esta versão.', sem_rd: true } : c;
    if (e.erro) return e;
    const k = await ok(sb.from('clientes').select('id,codigo,nome,contato,cnpj,email,telefone,operadora,plano,consultor:perfis!clientes_consultor_id_fkey(id,nome,membro)').eq('id', id).maybeSingle());
    if (k.erro || !k.dados) return { erro: k.erro || 'Cliente não encontrado.' };
    const ultimos = {}; for (const x of e.dados || []) if (!ultimos[x.modelo]) ultimos[x.modelo] = x.dados || {};
    /* sem repasse recente, a Implantação começa pelas vidas que já estão na base */
    if (!ultimos.repasse) {
      const b = await ok(sb.from('beneficiarios').select('id,titular_id,nome,nascimento,vinculo,parentesco,email,telefone,valor').eq('cliente_id', id).eq('ativo', true).order('created_at'));
      const v = (b.dados || []).filter(x => x.nome !== '(sem nome)'), rs = n => n == null ? '' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const lista = v.filter(x => !x.titular_id).map(t => ({ t: t.vinculo || '', nome: t.nome, nasc: t.nascimento || '', email: t.email || '', tel: t.telefone || '', vl: rs(t.valor), deps: v.filter(d => d.titular_id === t.id).map(d => ({ nome: d.nome, par: d.parentesco || '', nasc: d.nascimento || '', vl: rs(d.valor) })) }));
      if (lista.length) ultimos.repasse = { lista };
    }
    return { dados: { cartao: { ...(comColuna(c.dados) || { cliente_id: id, etapa: null, dados: {}, feitos: {}, pulos: {} }), cliente: k.dados }, ultimos } };
  },
  rdPular: (id, ate, motivo, detalhe) => rpc('rd_pular', { p_cliente: id, p_ate: ate, p_motivo: motivo, p_detalhe: detalhe || null }),
  rdEtapa: (id, etapa, motivo, detalhe) => rpc('rd_etapa', { p_cliente: id, p_etapa: etapa, p_motivo: motivo || null, p_detalhe: detalhe || null }),
  rdFase: (id, f, quando, motivo, detalhe) => rpc('rd_fase', { p_cliente: id, p_fase: f, p_quando: quando || null, p_motivo: motivo || null, p_detalhe: detalhe || null }),
  rdRetorno: (id, quando, texto, tipo) => rpc('rd_retorno', { p_cliente: id, p_quando: quando || null, p_texto: texto || null, p_tipo: tipo || 'nota' }),
  rdCadastrar: async (p) => { const r = await rpc('rd_cadastrar', { p }); return r.dados && r.dados.erro ? { erro: r.dados.erro } : r; },
  rdMover: (id, m) => rpc('rd_mover', { p_cliente: id, p_etapa: m.etapa || null, p_retorno: m.retorno || null, p_texto: m.texto || null, p_tipo: m.tipo || 'nota' }),
  rdDistribuir: (id, quem) => rpc('rd_distribuir', { p_cliente: id, p_consultor: quem }),
  rdDevolver: (id, m) => rpc('rd_devolver', { p_cliente: id, p_motivo: m }), rdReativar: (id, quem) => rpc('rd_reativar', { p_cliente: id, p_pessoa: quem }), sdrAcompanha: () => rpc('sdr_acompanha'),
  feriadosLista: () => rpc('feriados_lista'), feriadoSalvar: (d, n, t) => rpc('feriado_salvar', { p_dia: d, p_nome: n || '', p_trabalha: !!t }), feriadoApagar: (d) => rpc('feriado_apagar', { p_dia: d }),
  rdDeclinar: (id, motivo) => rpc('rd_declinar', { p_cliente: id, p_motivo: motivo }),
  rdReabrir: (id) => rpc('rd_reabrir', { p_cliente: id }),
  rdGanhar: (id) => rpc('rd_ganhar', { p_cliente: id }),
  rdSalvar: (id, p) => rpc('rd_salvar', { p_cliente: id, p }),
  rdExcluir: async (id) => {
    const d = await ok(sb.from('documentos').select('caminho').eq('cliente_id', id)), r = await rpc('rd_excluir', { p_cliente: id });
    if (!r.erro && d.dados && d.dados.length) await ok(sb.storage.from('documentos').remove(d.dados.map(x => x.caminho)));
    return r;
  },
  docLista: (id) => ok(sb.from('documentos').select('id,nome,tipo,tamanho,caminho,criado_em,enviado_por,quem:perfis!documentos_enviado_por_fkey(nome)').eq('cliente_id', id).order('criado_em', { ascending: false })),
  docEnviar: async (id, nome, bytes, volta) => {
    nome = String(nome || '').replace(/[\u0000-\u001f\\/]/g, ' ').trim().slice(-200); const ext = (/\.([a-z0-9]{1,5})$/i.exec(nome) || ['', ''])[1].toLowerCase(), tipo = DOC[ext], b = Buffer.from(bytes || []);
    if (!/^[0-9a-f-]{36}$/i.test(id || '')) return { erro: 'Cliente inválido.' };
    if (!tipo) return { erro: 'Este tipo de arquivo não entra. Use PDF, imagem, Word, Excel ou ZIP.' };
    if (!b.length) return { erro: 'O arquivo está vazio.' }; if (b.length > 20971520) return { erro: 'O arquivo passa de 20 MB.' };
    const caminho = id + '/' + crypto.randomUUID() + '.' + ext, u = await ok(sb.storage.from('documentos').upload(caminho, b, { contentType: tipo, upsert: false }));
    if (u.erro) return /bucket not found/i.test(u.erro) ? { erro: 'A pasta de documentos ainda não existe na base.' } : u;
    const q = sb.from('documentos').insert({ cliente_id: id, nome, tipo, tamanho: b.length, caminho }), r = await ok(volta === true ? q.select('id').single() : q);
    if (r.erro) await ok(sb.storage.from('documentos').remove([caminho]));
    return r;
  },
  /* link que vale 1 minuto, só para abrir */
  docLink: async (did) => {
    const d = await ok(sb.from('documentos').select('nome,tipo,caminho').eq('id', did).maybeSingle()); if (d.erro || !d.dados) return { erro: d.erro || 'Documento não encontrado.' };
    const ver = /^(application\/pdf|image\/(png|jpeg|webp))$/.test(d.dados.tipo || ''), r = await ok(sb.storage.from('documentos').createSignedUrl(d.dados.caminho, 60, ver ? {} : { download: d.dados.nome }));
    return r.erro ? r : { dados: r.dados.signedUrl };
  },
  /* o conteúdo fica no programa principal; a página só recebe o nome */
  docBytes: async (did) => {
    const d = await ok(sb.from('documentos').select('nome,caminho,cliente:clientes(nome,codigo)').eq('id', did).maybeSingle()); if (d.erro || !d.dados) return { erro: d.erro || 'Documento não encontrado.' };
    const r = await ok(sb.storage.from('documentos').download(d.dados.caminho)); if (r.erro || !r.dados) return { erro: r.erro || 'O arquivo não baixou.' };
    return { dados: { nome: d.dados.nome, cliente: d.dados.cliente || {}, bytes: Buffer.from(await r.dados.arrayBuffer()) } };
  },
  docApagar: async (did) => {
    const d = await ok(sb.from('documentos').delete().eq('id', did).select('caminho')); if (d.erro) return d; if (!d.dados.length) return { erro: 'Só quem enviou, a ADM ou o gestor apagam.' };
    await ok(sb.storage.from('documentos').remove(d.dados.map(x => x.caminho))); return { dados: true };
  },
  ajustes: () => ok(sb.from('ajustes').select('urgente_horas,hoje_ate,normal_dias,feriados,mudou_em,quem:perfis(nome)').maybeSingle()),
  ajustesSalvar: (a) => rpc('ajustes_salvar', { p_urgente: a.urgente_horas | 0, p_hoje: a.hoje_ate, p_normal: a.normal_dias | 0, p_feriados: a.feriados || [] }),
  /* pagamentos: a base só responde ao Master, e só o Tom marca como pago */
  pagQuadro: () => rpc('pag_quadro'),
  pagRegras: (p) => rpc('pag_regras_salvar', { p }),
  pagPessoa: (p) => rpc('pag_pessoa_salvar', { p }),
  pagAjustar: (id, ini, dias, extras) => rpc('pag_ajustar', { p_pessoa: id, p_ini: ini, p_dias: dias == null ? null : dias | 0, p_extras: extras || [] }),
  pagFoto: (id, foto) => rpc('pag_foto', { p_pessoa: id, p_foto: foto || null }),
  sdrFotos: () => rpc('sdr_fotos'),
  /* a venda: o comprovante do boleto vira documento do cliente e é ligado a ela */
  vendasLista: () => rpc('vendas_lista'), meusGanhos: () => rpc('meus_ganhos'),
  vendaConcluir: (id, p) => rpc('venda_concluir', { p_cliente: id, p }), vendaCorrigir: (id, p) => rpc('venda_corrigir', { p_cliente: id, p }), vendaVence: (id, d) => rpc('venda_vence', { p_cliente: id, p_vence: d }),
  vendaCancelar: (id, m) => rpc('venda_cancelar', { p_cliente: id, p_motivo: m }), vendaDescontar: (id, c, s) => rpc('venda_descontar', { p_cliente: id, p_consultor: !!c, p_sdr: !!s }),
  vendaBoleto: async (id, nome, bytes) => {
    const d = await api.docEnviar(id, nome, bytes, true); if (d.erro) return d; if (!d.dados || !d.dados.id) return { erro: 'O comprovante não foi guardado.' };
    const r = await rpc('venda_boleto', { p_cliente: id, p_doc: d.dados.id }); if (r.erro) await api.docApagar(d.dados.id); return r;
  },
  /* o comprovante sobe antes; se a base recusar o pagamento, ele é apagado */
  pagPagar: async (x, nome, bytes) => {
    let arq = null; nome = String(nome || '').replace(/[\u0000-\u001f\\/]/g, ' ').trim().slice(-200);
    if (!UUID.test(x && x.pessoa || '')) return { erro: 'Pagamento inválido.' };
    if (bytes) {
      const b = Buffer.from(bytes), ext = (/\.(pdf|png|jpe?g|webp)$/i.exec(nome) || [])[1]; if (!ext) return { erro: 'O comprovante precisa ser PDF, PNG, JPG ou WEBP.' };
      if (!b.length) return { erro: 'O arquivo está vazio.' }; if (b.length > 10485760) return { erro: 'O comprovante passa de 10 MB.' };
      arq = x.pessoa + '/' + crypto.randomUUID() + '.' + ext.toLowerCase(); const u = await ok(sb.storage.from('comprovantes').upload(arq, b, { contentType: DOC[ext.toLowerCase()], upsert: false })); if (u.erro) return /bucket not found/i.test(u.erro) ? { erro: 'Falta rodar o arquivo 13 no Supabase.' } : u;
    }
    const r = await rpc('pag_pagar', { p_pessoa: x.pessoa, p_ini: x.ini, p_fim: x.fim, p_vence: x.vence, p_itens: x.itens, p_total: x.total, p_arq: arq, p_arq_nome: arq && nome });
    if (r.erro && arq) await ok(sb.storage.from('comprovantes').remove([arq])); return r;
  },
  pagDesfazer: async (id, ini) => { const r = await rpc('pag_desfazer', { p_pessoa: id, p_ini: ini }); if (!r.erro && r.dados) await ok(sb.storage.from('comprovantes').remove([r.dados])); return r.erro ? r : { dados: true }; },
  compLink: async (arq) => { const r = await ok(sb.storage.from('comprovantes').createSignedUrl(arq, 60)); return r.erro ? r : { dados: r.dados.signedUrl }; },
  sdrLista: () => rpc('sdr_lista'),
  rdSdr: (id, quem) => rpc('rd_sdr', { p_cliente: id, p_pessoa: quem || null }),
  rdEquipe: () => rpc('rd_equipe'),
  rdEquipeSalvar: (p) => rpc('rd_equipe_salvar', { p })
};

/* ---------- telefone: a ponte da central ----------
   A ponte recebe o JWT da pessoa daqui do processo principal; a página só recebe o resultado.
   config.json: "ponte": "https://central.exemplo.com.br" (vazio: telefone escondido) */
function ponteUrl() { const c = lerConfig(), u = String((c && c.ponte) || '').trim().replace(/\/+$/, ''); return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) ? u : ''; }
async function ponte(caminho) {
  const u = ponteUrl(); if (!u) return { sem: true };
  const { data } = await sb.auth.getSession(), tk = data && data.session && data.session.access_token; if (!tk) return { st: 401, erro: 'Entre de novo no Ecossistema.' };
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(u + caminho, { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: '{}', signal: ctl.signal, redirect: 'error' });
    const j = await r.json().catch(() => null); return r.ok && j ? { dados: j, origem: u } : { st: r.status, erro: 'A central recusou (' + r.status + ').' };
  } catch { return { erro: 'A central não respondeu. Confira a internet.' }; } finally { clearTimeout(tm); }
}
const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const tel = {
  /* ramal e senha SIP (muda a cada login) para o JsSIP; sem ponte configurada: null */
  telCredencial: async () => {
    const r = await ponte('/credencial'); if (r.sem) return { dados: null };
    if (r.st === 403) return { erro: 'Seu telefone está desligado. Fale com o Master.', desligado: true };
    if (r.erro) return { erro: r.erro };
    const d = r.dados; if (!/^\d{3,6}$/.test(String(d.ramal)) || typeof d.senha !== 'string' || d.senha.length < 16 || !/^wss:\/\/[a-z0-9.-]+(:\d+)?\/\S*$/i.test(String(d.wss))) return { erro: 'A central respondeu algo estranho. Tente de novo.' };
    return { dados: { ramal: String(d.ramal), senha: d.senha, wss: d.wss } };
  },
  /* link de 5 min para ouvir; a ponte confere posso_ouvir com o JWT da própria pessoa */
  gravacaoLink: async (id) => {
    if (!UUID.test(id || '')) return { erro: 'Gravação inválida.' };
    const r = await ponte('/gravacao/' + id + '/link'); if (r.sem) return { erro: 'O telefone não está configurado.' };
    if (r.st === 403 || r.st === 404) return { erro: 'Você não pode ouvir esta gravação.' }; if (r.erro) return { erro: r.erro };
    const url = String(r.dados.url || ''); return url.startsWith(r.origem + '/') ? { dados: url } : { erro: 'A central respondeu algo estranho. Tente de novo.' };
  },
  ligacaoIniciar: (numero, cliente, contato) => ok(sb.rpc('ligacao_iniciar', { p_numero: String(numero || ''), p_cliente: UUID.test(cliente || '') ? cliente : null, p_contato: UUID.test(contato || '') ? contato : null })),
  ligacaoResultado: (id, resultado, retorno, nota) => ok(sb.rpc('ligacao_resultado', { p_id: id, p_resultado: resultado, p_retorno: retorno || null, p_nota: nota || null })),
  ligacaoRegistrar: (p) => ok(sb.rpc('ligacao_registrar', { p_canal: p && p.canal, p_numero: (p && p.numero) || null, p_cliente: p && UUID.test(p.cliente || '') ? p.cliente : null, p_operadora: (p && p.operadora) || null, p_assunto: (p && p.assunto) || null, p_resultado: p && p.resultado, p_nota: (p && p.nota) || null })),
  /* ligações minhas já terminadas e sem resultado (saída, ou entrada que eu atendi), dos últimos 30 dias */
  ligPendentes: () => ok(sb.from('ligacoes').select('id,protocolo,numero,duracao_s,inicio,cliente_id').eq('quem', eu && eu.id).is('resultado', null).not('fim', 'is', null).in('direcao', ['saida', 'entrada']).or('direcao.eq.saida,atendeu_em.not.is.null').gte('inicio', new Date(Date.now() - 30 * 864e5).toISOString()).order('inicio', { ascending: false }).limit(20)),
  /* histórico do cliente: o caminho da gravação não sai do processo principal, só "dá para ouvir" */
  ligacoesCliente: async (id) => {
    const r = await ok(sb.from('ligacoes').select('id,protocolo,direcao,canal,inicio,duracao_s,resultado,gravacao,apagar_em,quem:perfis(id,nome)').eq('cliente_id', id).order('inicio', { ascending: false }).limit(50));
    if (r.erro) return /ligacoes/.test(r.erro) && /schema cache|does not exist|could not find/i.test(r.erro) ? { dados: [] } : r;
    const h = hojeSP(); return { dados: (r.dados || []).map(({ gravacao, apagar_em, ...x }) => ({ ...x, ouvir: !!gravacao && (!apagar_em || apagar_em > h) })) };
  }
};

/* ---------- listas e painel do discador ---------- */
/* a planilha é lida aqui, no processo principal; a página só recebe as colunas e 5 linhas de prévia */
const planilhas = new Map();
const lis = {
  listaLerPlanilha: async (bytes, nome) => {
    try {
      const buf = Buffer.from(bytes || []);
      const r = require('./discador/planilha').lerPlanilha(buf, String(nome || ''));
      const token = require('crypto').randomUUID(); planilhas.set(token, r.linhas);
      while (planilhas.size > 3) planilhas.delete(planilhas.keys().next().value);
      return { dados: { token, colunas: r.colunas, total: r.linhas.length, previa: r.linhas.slice(0, 5) } };
    } catch (e) { return { erro: String((e && e.message) || e) }; }
  },
  listaImportar: async (token, nome, mapa) => {
    const linhas = planilhas.get(String(token || '')); if (!linhas) return { erro: 'A planilha saiu da memória. Solte o arquivo de novo.' };
    const L = require('./discador/listas'); let prep; try { prep = L.prepararImportacao(linhas, mapa || {}); } catch (e) { return { erro: String((e && e.message) || e) }; }
    const r = await ok(sb.rpc('lista_importar', { p_nome: String(nome || ''), p_linhas: prep.linhas }));
    if (r.erro) return r;
    planilhas.delete(String(token)); return { dados: L.relatorio(r.dados, prep) };
  },
  listaDescartar: async (token) => { planilhas.delete(String(token || '')); return { dados: true }; },
  /* listas que eu vejo (a base filtra: as minhas, ou todas para o gestor e o Master), com quantos contatos e quantos já foram ligados */
  listasLista: async () => {
    const r = await ok(sb.from('listas').select('id,nome,criada_em,dono:perfis!listas_dono_fkey(id,nome,membro)').order('criada_em', { ascending: false }).limit(200));
    if (r.erro) return /listas/.test(r.erro) && /schema cache|does not exist|could not find/i.test(r.erro) ? { dados: [] } : r;
    const cnt = async (id, f) => { const q = sb.from('lista_contatos').select('id', { count: 'exact', head: true }).eq('lista_id', id); const x = await (f ? f(q) : q); return x.error ? 0 : (x.count || 0); };
    return { dados: await Promise.all((r.dados || []).map(async l => ({ ...l, total: await cnt(l.id), ligados: await cnt(l.id, q => q.gt('tentativas', 0)), clientes: await cnt(l.id, q => q.not('cliente_id', 'is', null)) }))) };
  },
  /* o próximo da lista: sem ligação ainda primeiro, depois quem tem menos tentativas e a última mais antiga; fica de fora quem virou cliente, quem não quer mais ligação e quem já usou as 3 tentativas da semana */
  listaProximo: async (id) => {
    if (!UUID.test(id || '')) return { erro: 'Lista inválida.' };
    const r = await ok(sb.from('lista_contatos').select('id,numero,dados,tentativas,ultima_em,cliente_id').eq('lista_id', id).is('cliente_id', null).order('tentativas', { ascending: true }).order('ultima_em', { ascending: true, nullsFirst: true }).limit(60));
    if (r.erro) return r;
    const l = r.dados || []; if (!l.length) return { dados: null };
    const b = await ok(sb.from('nao_ligar').select('numero').in('numero', l.map(x => x.numero)));
    if (b.erro) return b;
    const fora = new Set((b.dados || []).map(x => x.numero)), sem = Date.now() - 7 * 864e5;
    const k = l.find(x => !fora.has(x.numero) && !(x.tentativas >= 3 && x.ultima_em && Date.parse(x.ultima_em) > sem));
    return { dados: k ? { id: k.id, numero: k.numero, dados: k.dados || {}, tentativas: k.tentativas } : null };
  },
  listaDono: (id, dono) => ok(sb.rpc('lista_dono', { p_lista: UUID.test(id || '') ? id : null, p_dono: UUID.test(dono || '') ? dono : null })),
  painelLigacoes: (de, ate) => ok(sb.rpc('painel_ligacoes', { p_de: String(de || ''), p_ate: String(ate || '') }))
};

/* ---------- operações ---------- */
const api = {
  ...rd, ...tel, ...lis,
  sessao, entrar, sair, esqueci, trocarSenha,
  registrarEnvio: (c, modelo, assunto, dados) => ok(sb.rpc('registrar_envio', { p_cliente: c, p_modelo: modelo, p_assunto: assunto, p_dados: dados || {} })),
  buscarClientes: (q) => ok(sb.rpc('buscar_clientes', { q: String(q || ''), lim: 25 })),
  cliente: async (id) => {
    try {
      const [c, e, ev, b, t] = await Promise.all([
        sb.from('clientes').select('*, consultor:perfis!clientes_consultor_id_fkey(nome,membro)').eq('id', id).single(),
        sb.from('envios').select('id,modelo,assunto,created_at,autor:perfis!envios_enviado_por_fkey(nome)').eq('cliente_id', id).order('created_at', { ascending: false }).limit(100),
        sb.from('eventos').select('id,tipo,descricao,created_at,autor:perfis(nome)').eq('cliente_id', id).order('created_at', { ascending: false }).limit(200),
        sb.from('beneficiarios').select('*').eq('cliente_id', id).order('created_at'),
        sb.from('tarefas').select('*').eq('cliente_id', id).order('criada_em', { ascending: false })
      ]);
      for (const r of [c, e, ev, b, t]) if (r.error) return erro(r.error);
      return { dados: { cliente: c.data, envios: e.data, eventos: ev.data, vidas: b.data, tarefas: t.data } };
    } catch (x) { return erro(x); }
  },
  nota: (cid, texto) => ok(sb.from('eventos').insert({ cliente_id: cid, tipo: 'nota', descricao: String(texto || '').slice(0, 2000), autor: eu && eu.id })),
  envios: () => ok(sb.from('envios').select('id,modelo,assunto,created_at,cliente:clientes(id,codigo,nome),autor:perfis!envios_enviado_por_fkey(nome)').order('created_at', { ascending: false }).limit(80)),
  fila: (resolvidas) => resolvidas
    ? ok(sb.from('tarefas').select('id,tipo,titulo,texto,resposta,status,criada_em,concluida_em,cliente:clientes(id,codigo,nome,contato,email,cnpj,telefone,operadora,plano),criador:perfis!tarefas_criado_por_fkey(nome),quem_concluiu:perfis!tarefas_concluida_por_fkey(nome)').eq('status', 'feita').gte('concluida_em', new Date(Date.now() - 30 * 864e5).toISOString()).order('concluida_em', { ascending: false }).limit(100))
    : ok6(x => sb.from('tarefas').select('id,tipo,titulo,texto,area_resp,status,criada_em,iniciada_em,atualizada_em,atualizada_por,criado_por' + x + ',cliente:clientes(id,codigo,nome,contato,email,cnpj,telefone,operadora,plano),origem:envios!tarefas_origem_envio_fkey(created_at,autor:perfis!envios_enviado_por_fkey(nome)),criador:perfis!tarefas_criado_por_fkey(nome),quem_iniciou:perfis!tarefas_iniciada_por_fkey(nome)').in('status', ['pendente', 'andamento']).order('criada_em')),
  iniciarTarefa: (id) => ok(sb.from('tarefas').update({ status: 'andamento', iniciada_em: new Date().toISOString(), iniciada_por: eu && eu.id }).eq('id', id).eq('status', 'pendente')),
  concluirTarefa: (id, resposta) => ok(sb.from('tarefas').update({ status: 'feita', concluida_em: new Date().toISOString(), concluida_por: eu && eu.id, ...(resposta ? { resposta: String(resposta).slice(0, 4000) } : {}) }).eq('id', id)),
  notas: (tid) => ok(sb.from('demanda_notas').select('id,texto,criada_em,autor,quem:perfis!demanda_notas_autor_fkey(nome,membro)').eq('tarefa_id', tid).order('id')),
  addNota: (tid, texto) => ok(sb.from('demanda_notas').insert({ tarefa_id: tid, texto: String(texto || '').slice(0, 4000) })),
  demandas: () => ok6(x => sb.from('tarefas').select('id,titulo,texto,resposta,status,criada_em,iniciada_em,concluida_em,atualizada_em,atualizada_por' + x + ',cliente:clientes(id,codigo,nome),quem_iniciou:perfis!tarefas_iniciada_por_fkey(nome),quem_concluiu:perfis!tarefas_concluida_por_fkey(nome)').eq('tipo', 'demanda').eq('criado_por', eu && eu.id).order('criada_em', { ascending: false }).limit(60)),
  abrirDemanda: (d) => {
    const linha = { tipo: 'demanda', area_resp: 'adm', status: 'pendente', criado_por: eu && eu.id, titulo: String(d.titulo || '').trim().slice(0, 140) || 'Demanda', texto: String(d.texto || '').slice(0, 4000) || null, cliente_id: d.cliente_id || null };
    const urg = ['normal', 'hoje', 'urgente'].includes(d.urgencia) ? d.urgencia : 'normal';
    return ok6(x => sb.from('tarefas').insert(x ? Object.assign({ urgencia: urg }, linha) : linha));
  },
  // só a ADM (a base recusa para o consultor)
  mudarUrgencia: (id, urg) => muda6(id, { urgencia: ['normal', 'hoje', 'urgente'].includes(urg) ? urg : 'normal' }),
  pausarDemanda: (id) => muda6(id, { pausada_em: new Date().toISOString() }),
  retomarDemanda: (id) => muda6(id, { pausada_em: null }),
  conversas: () => ok(sb.rpc('minhas_conversas')),
  abrirConversa: (com) => ok(sb.rpc('abrir_conversa', { p_com: com })),
  mensagens: (cid) => ok(sb.from('mensagens').select('id,autor,texto,criada_em,lida_em').eq('conversa_id', cid).order('id', { ascending: false }).limit(200)),
  enviarMensagem: (cid, texto) => ok(sb.from('mensagens').insert({ conversa_id: cid, texto: String(texto || '').slice(0, 4000) })),
  marcarLidas: (cid) => ok(sb.from('mensagens').update({ lida_em: new Date().toISOString() }).eq('conversa_id', cid).neq('autor', eu && eu.id).is('lida_em', null)),
  equipe: () => ok(sb.from('perfis').select('id,nome,membro,area,papel').eq('ativo', true).order('nome')),
  recados: () => ok(sb.from('recados').select('*, remetente:perfis!recados_de_fkey(nome,membro), destino:perfis!recados_para_fkey(nome), cliente:clientes(codigo,nome), leituras:recado_leituras(perfil_id,lido_em,leitor:perfis(nome))').order('created_at', { ascending: false }).limit(80)),
  pendentes: () => ok(sb.rpc('recados_pendentes').select('*, remetente:perfis!recados_de_fkey(nome,membro), cliente:clientes(codigo,nome)')),
  enviarRecado: (r) => ok(sb.from('recados').insert({ de: eu && eu.id, para: r.para || null, para_area: r.para_area || null, cliente_id: r.cliente_id || null, texto: String(r.texto || '').slice(0, 4000), obrigatorio: r.obrigatorio !== false })),
  marcarLido: (id) => ok(sb.from('recado_leituras').upsert({ recado_id: id, perfil_id: eu && eu.id }, { onConflict: 'recado_id,perfil_id', ignoreDuplicates: true }))
};

module.exports = { quem: () => eu, iniciar, api, ativo: () => !!sb };
