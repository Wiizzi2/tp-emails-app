'use strict';
// Base falsa para o teste local: responde como o Supabase (auth/v1/user, rest/v1 e rpc) para o que a ponte usa,
// executando tudo no Postgres local que tem as migrações (supabase/01..21). Nunca usar fora do teste.
// JWT de teste: "jwt-teste-<uuid do usuário>".
const http = require('node:http');
const { execFileSync } = require('node:child_process');

const PG = ['-h', process.env.PGHOST || '/tmp', '-p', process.env.PGPORT || '5499', '-U', 'postgres', '-d', process.env.PGDATABASE || 't', '-v', 'ON_ERROR_STOP=1', '-Atqc'];
const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const col = (c) => { if (!/^[a-z_]+$/.test(c)) throw new Error('coluna inválida: ' + c); return c; };
const TABELAS = new Set(['perfis', 'ligacoes']);
const FUNCOES = new Set(['ligacao_central', 'posso_ouvir', 'ligacao_autorizar', 'ligacao_entrada', 'ligacao_entrada_atendeu']);
function sql(q) { return execFileSync('psql', [...PG, q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }

function filtros(params) {
  const w = [];
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    const c = col(k); let m;
    if (v === 'is.null') w.push(`${c} is null`);
    else if (v === 'not.is.null') w.push(`${c} is not null`);
    else if ((m = /^(eq|lt|lte|gt|gte|neq)\.(.*)$/.exec(v))) w.push(`${c} ${{ eq: '=', lt: '<', lte: '<=', gt: '>', gte: '>=', neq: '<>' }[m[1]]} ${lit(m[2])}`);
    else if ((m = /^in\.\((.*)\)$/.exec(v))) w.push(`${c} in (${m[1].split(',').map((x) => lit(x.replace(/^"|"$/g, ''))).join(',')})`);
    else throw new Error('filtro não suportado: ' + k + '=' + v);
  }
  return w.length ? ' where ' + w.join(' and ') : '';
}

http.createServer(async (req, res) => {
  const corpo = await new Promise((r) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => r(b)); });
  const u = new URL(req.url, 'http://base');
  const responder = (st, obj) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
  try {
    if (u.pathname === '/auth/v1/user') {
      const m = /^Bearer jwt-teste-([0-9a-f-]{36})$/.exec(req.headers.authorization || '');
      if (!m) return responder(401, { code: 401, msg: 'invalid JWT' });
      return responder(200, { id: m[1], aud: 'authenticated', role: 'authenticated' });
    }
    let m;
    if ((m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname)) && FUNCOES.has(m[1])) {
      const args = JSON.parse(corpo || '{}');
      const lista = Object.entries(args).map(([k, v]) => `${col(k)} => ${lit(v)}`).join(', ');
      const r = sql(`select coalesce(to_json(public.${m[1]}(${lista}))::text, 'null')`);
      console.log(`rpc ${m[1]}(${JSON.stringify(args)})`);
      return responder(200, r || 'null');
    }
    if ((m = /^\/rest\/v1\/([a-z_]+)$/.exec(u.pathname)) && TABELAS.has(m[1])) {
      const t = m[1];
      if (req.method === 'GET') {
        const cols = (u.searchParams.get('select') || '*').split(',').map((c) => (c === '*' ? '*' : col(c))).join(',');
        let q = `select ${cols} from public.${t}${filtros(u.searchParams)}`;
        const o = u.searchParams.get('order');
        if (o) q += ' order by ' + o.split(',').map((x) => { const [c, d] = x.split('.'); return `${col(c)} ${d === 'desc' ? 'desc' : 'asc'}`; }).join(',');
        if (u.searchParams.get('limit')) q += ' limit ' + Number(u.searchParams.get('limit'));
        return responder(200, sql(`select coalesce(json_agg(x), '[]') from (${q}) x`));
      }
      if (req.method === 'PATCH') {
        const sets = Object.entries(JSON.parse(corpo)).map(([k, v]) => `${col(k)} = ${lit(v)}`).join(', ');
        sql(`update public.${t} set ${sets}${filtros(u.searchParams)}`);
        return responder(204, '');
      }
    }
    responder(404, { message: 'não existe na base falsa' });
  } catch (e) {
    const msg = String(e.stderr || e.message).replace(/^.*ERROR:\s*/s, '').split('\n')[0];
    console.log('erro:', msg);
    responder(400, { message: msg, code: 'P0001' });
  }
}).listen(Number(process.env.PORTA || 54321), '0.0.0.0', () => console.log('base falsa ok'));
