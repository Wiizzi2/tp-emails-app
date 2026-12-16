'use strict';
const { contextBridge, ipcRenderer } = require('electron');
/* tela do Ecossistema: só funções; nada de chave ou sessão chega à página */
const sys = {};
for (const n of ['sessao','entrar','sair','esqueci','trocarSenha','pendentes','equipe','nota','rdLista','rdEventos','rdCadastrar','rdMover','rdDistribuir','rdDeclinar','rdReabrir','rdGanhar','rdPular','rdSalvar','rdExcluir','rdEquipe','rdEquipeSalvar'])
  sys[n] = (...a) => ipcRenderer.invoke('sys:' + n, ...a);
contextBridge.exposeInMainWorld('tpSys', sys);
contextBridge.exposeInMainWorld('tpEco', {
  ir: t => ipcRenderer.invoke('eco:ir', t),
  preparar: () => ipcRenderer.invoke('eco:preparar'),
  abrirEmail: p => ipcRenderer.invoke('eco:abrir-email', p),
  aviso: (t, c) => ipcRenderer.send('eco:aviso', t, c),
  versao: () => ipcRenderer.invoke('version'),
  aoEvento: cb => { ipcRenderer.on('tp:evento', (e, t, d) => cb(t, d)); }
});
