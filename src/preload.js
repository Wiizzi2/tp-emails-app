'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('tpApp', {
  copy: (html, text) => ipcRenderer.invoke('copy', html, text),
  version: () => ipcRenderer.invoke('version'),
  getStartup: () => ipcRenderer.invoke('get-startup'),
  setStartup: on => ipcRenderer.invoke('set-startup', on),
  plataforma: process.platform,
  irRd: id => ipcRenderer.invoke('eco:rd', String(id || '')),
  anexoSolto: (n, b) => ipcRenderer.invoke('anexo:solto', n, b),
  prepararAnexo: p => ipcRenderer.invoke('anexo:preparar', p),
  arrastar: k => ipcRenderer.send('eco:arrastar', k),
  mostrar: k => ipcRenderer.invoke('eco:mostrar', k),
  avisos: n => ipcRenderer.send('avisos', n),
  atrasada: t => ipcRenderer.send('atrasada', String(t || '').slice(0, 160))
});
/* base central (só funções; nada de chave ou sessão chega à página) */
const sys = {};
for (const n of ['sessao','entrar','sair','esqueci','trocarSenha','registrarEnvio','buscarClientes','cliente','nota','envios','fila','iniciarTarefa','concluirTarefa','demandas','abrirDemanda','mudarUrgencia','pausarDemanda','retomarDemanda','notas','addNota','conversas','abrirConversa','mensagens','enviarMensagem','marcarLidas','equipe','recados','pendentes','enviarRecado','marcarLido','rdLista','rdAbrir','rdPular','rdFase','rdSalvar','docLista','docEnviar','sdrFotos','pagQuadro'])
  sys[n] = (...a) => ipcRenderer.invoke('sys:' + n, ...a);
sys.aoEvento = cb => { const f = (e, t, d) => cb(t, d); ipcRenderer.on('tp:evento', f); return () => ipcRenderer.removeListener('tp:evento', f); };
contextBridge.exposeInMainWorld('tpSys', sys);
