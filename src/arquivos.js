'use strict';
/* arquivos do cliente: baixar um, baixar todos e separar o anexo do e-mail em um .zip com nome fácil de achar */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { promisify } = require('util');
const deflate = promisify(zlib.deflateRaw);

/* nome que o Windows e o Mac aceitam */
function limpo(n, max = 120) {
  n = String(n || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim();
  const p = /^(.*?)(\.[A-Za-z0-9]{1,5})?$/.exec(n); let a = p[1].slice(0, max).replace(/^[. ]+|[. ]+$/g, '');
  if (!a || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(a)) a = ('arquivo ' + a).trim();
  return a + (p[2] || '');
}
/* repetido vira "nome (2).pdf" */
function livre(n, tem) { const e = path.extname(n), b = n.slice(0, n.length - e.length); let x = n, i = 2; while (tem(x)) x = `${b} (${i++})${e}`; return x; }

const TAB = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function zipar(arqs, agora = new Date()) {
  const usados = new Set(), partes = [], indice = []; let pos = 0;
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1), dia = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
  for (const a of arqs) {
    const nome = livre(limpo(a.nome), x => usados.has(x.toLowerCase())); usados.add(nome.toLowerCase());
    const b = Buffer.from(a.bytes), n = Buffer.from(nome, 'utf8'), z = await deflate(b), menor = z.length < b.length, d = menor ? z : b, h = Buffer.alloc(30), c = Buffer.alloc(46), soma = crc(b);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(menor ? 8 : 0, 8); h.writeUInt16LE(hora, 10); h.writeUInt16LE(dia, 12);
    h.writeUInt32LE(soma, 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 28); c.writeUInt32LE(pos, 42);
    partes.push(h, n, d); indice.push(c, n); pos += 30 + n.length + d.length;
  }
  const i = Buffer.concat(indice), f = Buffer.alloc(22); f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(arqs.length, 8); f.writeUInt16LE(arqs.length, 10); f.writeUInt32LE(i.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, i, f]);
}
/* EMPRESA - TP-000123 - Plano de Ação - 16-12-2026 19h05.zip: dá para achar pela empresa, pelo código ou pelo assunto */
function nomeZip(cli, que, d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return limpo([String(cli.nome || 'CLIENTE').toLocaleUpperCase('pt-BR').slice(0, 60), cli.codigo, que, `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}h${p(d.getMinutes())}`].filter(Boolean).join(' - ').replace(/\./g, ' '), 170) + '.zip';
}
async function gravar(pasta, nome, bytes) {
  await fs.promises.mkdir(pasta, { recursive: true }); const n = livre(limpo(nome, 170), x => fs.existsSync(path.join(pasta, x))), f = path.join(pasta, n);
  await fs.promises.writeFile(f, bytes, { flag: 'wx' }); return f;
}
module.exports = { limpo, livre, zipar, nomeZip, gravar };
