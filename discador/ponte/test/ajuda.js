'use strict';
const http = require('node:http');
// sobe um handler numa porta livre e devolve a URL
async function subir(handler) {
  const s = http.createServer(handler);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${s.address().port}`, fechar: () => new Promise((r) => s.close(r)) };
}
module.exports = { subir };
