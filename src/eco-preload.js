'use strict';
const { contextBridge, ipcRenderer } = require('electron');
/* tela do Ecossistema: só funções; nada de chave ou sessão chega à página */
const sys = {};
for (const n of ['sessao','entrar','sair','esqueci','trocarSenha','pendentes','equipe','nota','rdLista','rdEventos','rdCadastrar','rdMover','rdDistribuir','rdDeclinar','rdReabrir','rdGanhar','rdPular','rdFase','conversas','abrirConversa','mensagens','enviarMensagem','marcarLidas','rdRetorno','clientesLista','docLista','docEnviar','docApagar','ajustes','ajustesSalvar','fila','cliente','iniciarTarefa','concluirTarefa','notas','addNota','mudarUrgencia','pausarDemanda','retomarDemanda','abrirDemanda','demandas','rdSalvar','rdExcluir','rdEquipe','rdEquipeSalvar','pagQuadro','pagRegras','pagPessoa','pagAjustar','pagPagar','pagDesfazer','vendasLista','clientesPainel','clientesInfoSalvar','meusGanhos','fdiQuadro','vendaConcluir','vendaCorrigir','vendaVence','vendaCancelar','vendaDescontar','vendaBoleto','pagFoto','sdrFotos','sdrLista','rdSdr','rdDevolver','rdReativar','sdrAcompanha','feriadosLista','feriadoSalvar','feriadoApagar','telCredencial','gravacaoLink','ligacaoIniciar','ligacaoResultado','ligacaoRegistrar','ligPendentes','ligacoesCliente','listaLerPlanilha','listaImportar','listaDescartar','listasLista','listaProximo','listaDono','painelLigacoes'])
  sys[n] = (...a) => ipcRenderer.invoke('sys:' + n, ...a);
contextBridge.exposeInMainWorld('tpSys', sys);
contextBridge.exposeInMainWorld('tpEco', {
  ir: t => ipcRenderer.invoke('eco:ir', t),
  preparar: () => ipcRenderer.invoke('eco:preparar'),
  abrirEmail: p => ipcRenderer.invoke('eco:abrir-email', p),
  aviso: (t, c) => ipcRenderer.send('eco:aviso', t, c),
  abrirDoc: id => ipcRenderer.invoke('eco:doc', id),
  abrirComprovante: a => ipcRenderer.invoke('eco:comprovante', a),
  baixar: id => ipcRenderer.invoke('eco:baixar', id),
  baixarTudo: id => ipcRenderer.invoke('eco:baixar-tudo', id),
  mostrar: k => ipcRenderer.invoke('eco:mostrar', k),
  chatEmail: () => ipcRenderer.invoke('eco:chat'),
  copiar: t => ipcRenderer.invoke('copy', '', String(t || '')),
  zap: t => ipcRenderer.invoke('eco:zap', t),
  getStartup: () => ipcRenderer.invoke('get-startup'),
  setStartup: on => ipcRenderer.invoke('set-startup', on),
  versao: () => ipcRenderer.invoke('version'),
  aoEvento: cb => { ipcRenderer.on('tp:evento', (e, t, d) => cb(t, d)); }
});
