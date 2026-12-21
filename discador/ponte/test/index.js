'use strict';
// Permite rodar `node --test discador/ponte/test` (o Node 22 não aceita pasta: resolve para este arquivo).
const fs = require('node:fs');
const path = require('node:path');
for (const f of fs.readdirSync(__dirname).filter((n) => n.endsWith('.test.js')).sort()) require(path.join(__dirname, f));
