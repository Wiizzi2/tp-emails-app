'use strict';
// Gravações: link que expira (HMAC), caminho seguro, limpeza de 1 ano e cópia diária.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const VALIDADE_S = 5 * 60;
const UM_ANO_E_FOLGA_MS = 400 * 24 * 3600 * 1000;

const mac = (segredo, txt) => crypto.createHmac('sha256', segredo).update(txt).digest('base64url');

// token = expira(segundos) . usuário . HMAC(id|usuário|expira)
function assinar({ id, usuario, agora, segredo, validade = VALIDADE_S }) {
  const exp = Math.floor(agora.getTime() / 1000) + validade;
  return `${exp}.${usuario}.${mac(segredo, `${id}|${usuario}|${exp}`)}`;
}

// devolve { usuario } ou { erro }
function conferir(token, id, segredo, agora) {
  const partes = String(token || '').split('.');
  if (partes.length !== 3 || !/^\d{1,12}$/.test(partes[0]) || !partes[1]) return { erro: 'Link inválido.' };
  const [exp, usuario, recebido] = partes;
  const esperado = Buffer.from(mac(segredo, `${id}|${usuario}|${exp}`));
  const veio = Buffer.from(recebido);
  if (veio.length !== esperado.length || !crypto.timingSafeEqual(veio, esperado)) return { erro: 'Link inválido.' };
  if (Number(exp) * 1000 < agora.getTime()) return { erro: 'O link expirou. Peça para ouvir de novo.' };
  return { usuario };
}

// caminho real dentro da pasta de gravações, ou null
function caminhoSeguro(raiz, caminho) {
  if (!caminho || typeof caminho !== 'string') return null;
  const r = path.resolve(raiz);
  const p = path.resolve(r, caminho);
  if (p !== r && p.startsWith(r + path.sep) && p.endsWith('.ogg')) return p;
  return null;
}

// AAAA-MM-DD em São Paulo
function hojeSP(agora) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);
}
function horaSP(agora) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(agora);
  return p; // "03:00"
}
// a tarefa diária roda às 03:00 de São Paulo, uma vez por dia (o relógio confere a cada minuto)
function deveRodar(agora, ultimoDia, hora = '03:00') {
  return horaSP(agora) === hora && ultimoDia !== hojeSP(agora);
}

function* arquivos(dir) {
  let itens;
  try { itens = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const it of itens) {
    const p = path.join(dir, it.name);
    if (it.isDirectory()) yield* arquivos(p);
    else if (it.isFile() && it.name.endsWith('.ogg')) yield p;
  }
}

// apaga as vencidas pela base (apagar_em <= hoje) e, por segurança, qualquer .ogg com mais de 1 ano (entradas, ligações não fechadas)
async function limpar({ base, raiz, hoje, agora, log = () => {} }) {
  let apagadas = 0;
  const esquecer = [];
  for (const v of await base.vencidas(hoje)) {
    const p = caminhoSeguro(raiz, v.gravacao);
    if (!p) { log(`limpeza: caminho fora da pasta ignorado (${v.id})`); continue; }
    try { fs.unlinkSync(p); apagadas++; } catch (e) { if (e.code !== 'ENOENT') { log(`limpeza: ${e.code} em ${v.id}`); continue; } }
    esquecer.push(v.id);
  }
  if (esquecer.length) await base.esquecerGravacoes(esquecer);
  const limite = agora.getTime() - UM_ANO_E_FOLGA_MS;
  for (const p of arquivos(path.resolve(raiz))) {
    try { if (fs.statSync(p).mtimeMs < limite) { fs.unlinkSync(p); apagadas++; } } catch { /* sumiu no meio */ }
  }
  return { apagadas };
}

// copia as gravações terminadas no dia (data do arquivo em SP) para COPIA_URL.
// file:///pasta (disco montado: rclone mount, NFS, outro disco) ou https://usuario:senha@host/pasta (WebDAV, PUT)
async function copiarDoDia({ raiz, dia, destino, fetch = globalThis.fetch }) {
  if (!destino) return 0;
  const u = new URL(destino);
  let n = 0;
  for (const p of arquivos(path.resolve(raiz))) {
    if (hojeSP(new Date(fs.statSync(p).mtimeMs)) !== dia) continue;
    const rel = path.relative(path.resolve(raiz), p);
    if (u.protocol === 'file:') {
      const alvo = path.join(decodeURIComponent(u.pathname), rel);
      fs.mkdirSync(path.dirname(alvo), { recursive: true });
      fs.copyFileSync(p, alvo);
    } else if (u.protocol === 'https:') {
      const auth = u.username ? 'Basic ' + Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64') : undefined;
      const alvo = new URL(u.origin + u.pathname.replace(/\/$/, '') + '/' + rel.split(path.sep).map(encodeURIComponent).join('/'));
      const r = await fetch(alvo, { method: 'PUT', headers: { ...(auth ? { Authorization: auth } : {}), 'Content-Type': 'audio/ogg' }, body: fs.readFileSync(p) });
      if (!r.ok) throw new Error(`cópia recusada (${r.status}) em ${rel}`);
    } else {
      throw new Error('COPIA_URL precisa começar com file:// ou https://');
    }
    n++;
  }
  return n;
}

module.exports = { assinar, conferir, caminhoSeguro, limpar, copiarDoDia, hojeSP, deveRodar, VALIDADE_S };
