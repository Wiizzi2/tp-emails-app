'use strict';
// Prepara a importação de uma lista: o que vai para a base e como explicar o relatório dela.
const { montarLinhas } = require('./planilha');

// Linhas sem telefone na coluna escolhida ficam de fora (e são contadas).
// `origem[i]` é a linha da planilha da i-ésima linha enviada (cabeçalho = linha 1).
function prepararImportacao(linhas, mapa) {
  if (!mapa || !mapa.numero) throw new Error('Escolha a coluna do telefone.');
  const manter = [];
  linhas.forEach((l, i) => { if (String(l[mapa.numero] == null ? '' : l[mapa.numero]).trim() !== '') manter.push([l, i + 2]); });
  if (!manter.length) throw new Error('Nenhuma linha tem telefone na coluna escolhida.');
  return { linhas: montarLinhas(manter.map((x) => x[0]), mapa), origem: manter.map((x) => x[1]), semTelefone: linhas.length - manter.length };
}

// A base conta as linhas enviadas; aqui voltam a ser as linhas da planilha, com o número como foi digitado.
function relatorio(rel, prep) {
  const inv = (rel.invalidos || []).map((x) => {
    const i = (x.linha | 0) - 1, env = prep.linhas[i];
    return { linha: prep.origem[i] || x.linha, numero: env ? String(env.numero) : '', motivo: x.motivo };
  });
  return { ...rel, invalidos: inv, semTelefone: prep.semTelefone };
}

module.exports = { prepararImportacao, relatorio };
