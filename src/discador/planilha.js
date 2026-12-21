'use strict';
// Leitura de planilhas (xlsx/csv) no processo principal do Electron.
// Biblioteca: SheetJS oficial (xlsx 0.20.3, cdn.sheetjs.com) só para .xlsx/.xls;
// o CSV é lido por um analisador próprio (separador, aspas, BOM, Latin-1).

const XLSX = require('xlsx');

const LIMITE_LINHAS = 20000;
const MSG_LIMITE = 'A planilha passa de 20.000 linhas. Divida em partes.';

function decodificarCsv(buf) {
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch (_) {
    texto = new TextDecoder('windows-1252').decode(buf);
  }
  return texto.replace(/^\uFEFF/, '');
}

// Separador: o que aparece mais na linha do cabeçalho (fora de aspas).
function detectarSeparador(texto) {
  let n = { ';': 0, ',': 0 };
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '"') aspas = !aspas;
    else if (!aspas) {
      if (c === '\n' || c === '\r') break;
      if (c === ';' || c === ',') n[c]++;
    }
  }
  return n[';'] >= n[','] ? ';' : ',';
}

function analisarCsv(texto, sep) {
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  const n = texto.length;
  const fechaLinha = () => { linha.push(campo); campo = ''; linhas.push(linha); linha = []; };
  for (let i = 0; i < n; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
      } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\r') { if (texto[i + 1] === '\n') i++; fechaLinha(); }
    else if (c === '\n') fechaLinha();
    else campo += c;
  }
  if (campo !== '' || linha.length) fechaLinha();
  return linhas;
}

function numeroParaTexto(v) {
  if (Number.isInteger(v)) {
    if (Math.abs(v) < 1e21) return String(v);
    return BigInt(v).toString();
  }
  let s = String(v);
  if (/e/i.test(s)) s = v.toFixed(20).replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

function celulaParaTexto(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return numeroParaTexto(v);
  if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
  if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
  return String(v);
}

function lerXlsx(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const aba = wb.SheetNames[0];
  if (!aba) throw new Error('A planilha está vazia.');
  const ws = wb.Sheets[aba];
  if (ws['!ref']) {
    const r = XLSX.utils.decode_range(ws['!ref']);
    // folga de 1 linha de cabeçalho; linhas em branco ainda são descartadas depois
    if (r.e.r - r.s.r > LIMITE_LINHAS * 5) throw new Error(MSG_LIMITE);
  }
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false })
    .map((l) => l.map(celulaParaTexto));
}

function montarResultado(matriz) {
  const vazia = (l) => l.every((c) => String(c).trim() === '');
  const i0 = matriz.findIndex((l) => !vazia(l));
  if (i0 < 0) throw new Error('A planilha está vazia.');
  const cab = matriz[i0];
  const usados = {};
  const colunas = cab.map((c, i) => {
    let nome = String(c).trim() || 'Coluna ' + (i + 1);
    if (usados[nome]) { usados[nome]++; nome = nome + ' (' + usados[nome] + ')'; } else usados[nome] = 1;
    return nome;
  });
  const dados = matriz.slice(i0 + 1).filter((l) => !vazia(l));
  if (dados.length > LIMITE_LINHAS) throw new Error(MSG_LIMITE);
  const linhas = dados.map((l) => {
    const o = {};
    colunas.forEach((nome, i) => { o[nome] = l[i] === undefined ? '' : l[i]; });
    return o;
  });
  return { colunas, linhas };
}

function lerPlanilha(buffer, nome) {
  if (!buffer || !buffer.length) throw new Error('A planilha está vazia.');
  const ext = String(nome || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  const tipo = ext ? ext[1] : '';
  let matriz;
  if (tipo === 'csv') {
    const texto = decodificarCsv(buffer);
    matriz = analisarCsv(texto, detectarSeparador(texto));
  } else if (tipo === 'xlsx' || tipo === 'xls') {
    matriz = lerXlsx(buffer);
  } else {
    throw new Error('Formato não suportado. Use .xlsx ou .csv.');
  }
  return montarResultado(matriz);
}

const CAMPOS_DADOS = ['cnpj', 'nome', 'socio', 'setor', 'redes'];

// Mantém só as colunas mapeadas. `numero` segue como texto cru (o banco normaliza).
function montarLinhas(linhas, mapa) {
  if (!mapa || !mapa.numero) throw new Error('Escolha a coluna do telefone.');
  const saida = [];
  for (const l of linhas) {
    const numero = String(l[mapa.numero] == null ? '' : l[mapa.numero]).trim();
    if (!numero) continue;
    const dados = {};
    for (const k of CAMPOS_DADOS) {
      if (!mapa[k]) continue;
      const v = String(l[mapa[k]] == null ? '' : l[mapa[k]]).trim();
      if (v) dados[k] = v;
    }
    saida.push({ numero, dados });
  }
  return saida;
}

module.exports = { lerPlanilha, montarLinhas };
