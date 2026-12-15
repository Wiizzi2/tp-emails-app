'use strict';
const { app, BrowserWindow, Menu, Tray, nativeImage, shell, ipcMain, clipboard, dialog, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const base = require('./backend');

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.setAppUserModelId('br.com.tpconsultoria.emails');

let win = null;
const cfgFile = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { return {}; } };
const writeCfg = c => { try { fs.writeFileSync(cfgFile(), JSON.stringify(c)); } catch {} };
const isExternal = u => /^(https?:|mailto:|tel:)/i.test(u);
const MAC = process.platform === 'darwin';
/* segundo plano: o X esconde a janela; o programa continua na bandeja recebendo recados */
let tray = null, saindo = false, avisos = 0;
const OCULTO = process.argv.includes('--oculto') || (MAC && app.getLoginItemSettings().wasOpenedAsHidden);
function mostrar(evento) {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (evento) win.webContents.send('tp:evento', evento, null);
}
function sairDeVez() { saindo = true; app.quit(); }
function criarBandeja() {
  if (tray) return;
  const img = MAC ? nativeImage.createFromPath(path.join(__dirname, 'trayTemplate.png')) : nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
  if (MAC) img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('TP E-mails');
  const menu = () => Menu.buildFromTemplate([
    { label: 'Abrir o TP E-mails', click: () => mostrar() },
    { label: 'Abrir o chat', click: () => mostrar('abrir_chat') },
    { type: 'separator' },
    { label: MAC ? 'Abrir ao ligar o Mac' : 'Abrir com o Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: it => ligarAoIniciar(it.checked) },
    { type: 'separator' },
    { label: 'Sair do TP E-mails', click: sairDeVez }
  ]);
  tray.setContextMenu(menu());
  tray.on('click', () => { if (!MAC) mostrar(); });
  tray.on('right-click', () => tray.setContextMenu(menu()));
}
function ligarAoIniciar(on) {
  app.setLoginItemSettings(MAC ? { openAtLogin: !!on, openAsHidden: true } : { openAtLogin: !!on, args: ['--oculto'] });
  const c = readCfg(); c.startupSet = true; writeCfg(c); return !!on;
}
function marcarAvisos(n) {
  /* 1.6.0: n pode ser {total, alerta}; alerta = atrasada ou recado obrigatório (badge vermelho) */
  const o = (n && typeof n === 'object') ? n : { total: n, alerta: 0 };
  avisos = Math.max(0, o.total | 0); const alerta = Math.max(0, o.alerta | 0);
  if (tray) tray.setToolTip(alerta ? `TP E-mails · ${alerta} ${alerta > 1 ? 'itens pedem atenção' : 'item pede atenção'}` : avisos ? `TP E-mails · ${avisos} ${avisos > 1 ? 'novidades' : 'novidade'}` : 'TP E-mails');
  if (MAC) app.setBadgeCount(avisos);
  else if (win && !win.isDestroyed()) win.setOverlayIcon(avisos ? nativeImage.createFromPath(path.join(__dirname, alerta ? 'badge-red.png' : 'badge.png')) : null, alerta ? `${alerta} atrasada(s)` : avisos ? `${avisos} novas` : '');
}
function trazerParaFrente() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus(); if (MAC && app.dock) app.dock.bounce('critical'); else win.flashFrame(true);
}
function notificar(titulo, corpo, evento, silenciosa) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: titulo, body: String(corpo || '').slice(0, 160), icon: path.join(__dirname, 'icon.png'), silent: !!silenciosa });
  n.on('click', () => mostrar(evento));
  n.show();
}
const RELEASES = 'https://github.com/Wiizzi2/tp-emails-app/releases/latest';

/* no Mac, o menu do topo é o que faz Cmd+C, Cmd+V, Cmd+A e Cmd+Q funcionarem */
function menuMac() {
  if (!MAC) return null;
  return Menu.buildFromTemplate([
    { label: 'TP E-mails', submenu: [
      { role: 'about', label: 'Sobre o TP E-mails' }, { type: 'separator' },
      { role: 'hide', label: 'Ocultar o TP E-mails' }, { role: 'hideOthers', label: 'Ocultar os outros' }, { role: 'unhide', label: 'Mostrar tudo' },
      { type: 'separator' }, { role: 'quit', label: 'Sair do TP E-mails' } ] },
    { label: 'Editar', submenu: [
      { role: 'undo', label: 'Desfazer' }, { role: 'redo', label: 'Refazer' }, { type: 'separator' },
      { role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' },
      { role: 'selectAll', label: 'Selecionar tudo' } ] },
    { label: 'Janela', submenu: [
      { role: 'minimize', label: 'Minimizar' }, { role: 'zoom', label: 'Zoom' }, { type: 'separator' },
      { role: 'close', label: 'Fechar janela' }, { role: 'front', label: 'Trazer tudo para a frente' } ] }
  ]);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1024, minHeight: 680,
    title: 'TP E-mails', backgroundColor: '#040C26', show: false,
    icon: MAC ? undefined : path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      devTools: false, spellcheck: false
    }
  });
  Menu.setApplicationMenu(menuMac());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); if (!OCULTO) win.show(); });
  win.on('close', e => {
    if (saindo) return;
    e.preventDefault(); win.hide();
    const c = readCfg();
    if (!c.avisoBandeja) { c.avisoBandeja = true; writeCfg(c); notificar('O TP E-mails continua aberto', MAC ? 'Ele fica no menu do topo e no Dock, recebendo os recados. Para sair, use TP E-mails › Sair.' : 'Ele fica perto do relógio, recebendo os recados. Para sair de verdade, clique com o botão direito no ícone › Sair.'); }
  });

  /* links (WhatsApp, Google Maps, site) abrem no navegador padrão; a janela nunca sai do gerador */
  win.webContents.setWindowOpenHandler(({ url }) => { if (isExternal(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { e.preventDefault(); if (isExternal(url)) shell.openExternal(url); });

  /* sem ferramentas de desenvolvedor, sem "ver código" */
  win.webContents.on('before-input-event', (e, i) => {
    const k = (i.key || '').toLowerCase();
    if (k === 'f12' || ((i.control || i.meta) && (i.shift || i.alt) && ['i', 'j', 'c'].includes(k)) || ((i.control || i.meta) && k === 'u')) e.preventDefault();
  });
  win.webContents.on('devtools-opened', () => win.webContents.closeDevTools());

  /* menu do botão direito só nos campos de texto (recortar, copiar, colar) */
  win.webContents.on('context-menu', (e, p) => {
    if (!p.isEditable) return;
    Menu.buildFromTemplate([
      { role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' },
      { type: 'separator' }, { role: 'selectAll', label: 'Selecionar tudo' }
    ]).popup();
  });
}

/* ponte com a página: copiar para o Outlook, abrir com o Windows, versão */
ipcMain.handle('copy', (e, html, text) => { try { html ? clipboard.write({ html, text }) : clipboard.writeText(text); return true; } catch { return false; } });
ipcMain.handle('version', () => app.getVersion());
ipcMain.handle('get-startup', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('set-startup', (e, on) => ligarAoIniciar(on));
ipcMain.on('avisos', (e, n) => marcarAvisos(n));
/* demanda passou do prazo: a página detecta e avisa uma vez por demanda */
ipcMain.on('atrasada', (e, titulo) => { trazerParaFrente(); notificar('Demanda atrasada', titulo, 'abrir_atrasadas'); });

/* base central: login, clientes, envios, fila e recados */
function avisar(tipo, dados) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('tp:evento', tipo, dados);
  if (tipo === 'recado') {
    /* recado é urgente: a janela aparece na frente, mesmo se estava escondida */
    trazerParaFrente();
    notificar('TP E-mails · novo recado', dados && dados.texto, 'abrir_recados');
  }
  const longe = !win.isVisible() || !win.isFocused();
  if (tipo === 'mensagem' && dados && dados.autor_nome && longe) notificar('Mensagem de ' + dados.autor_nome, dados.texto, 'abrir_chat', true);
  if (tipo === 'demanda_nova' && dados && dados.urgencia === 'urgente') { trazerParaFrente(); notificar('Demanda urgente do Comercial', dados.titulo, 'abrir_fila'); }
  else if (tipo === 'demanda_nova' && longe) notificar('Nova demanda do Comercial', dados && dados.titulo, 'abrir_fila', true);
  if (tipo === 'demanda_status' && longe) notificar(dados.status === 'feita' ? 'Demanda concluída pela ADM' : 'Atualização na sua demanda', dados.titulo, 'abrir_demandas', true);
  if (tipo === 'demanda_resposta' && longe) notificar('O Comercial respondeu na demanda', dados.titulo, 'abrir_fila', true);
}
for (const [nome, fn] of Object.entries(base.api)) {
  ipcMain.handle('sys:' + nome, async (e, ...a) => { if (!base.ativo() && nome !== 'sessao') return { erro: 'Base não configurada.' }; try { return await fn(...a); } catch (x) { return { erro: String((x && x.message) || x) }; } });
}

/* atualização automática: baixa em segundo plano e instala ao fechar (ou na hora, se a pessoa quiser) */
function setupUpdates() {
  if (!app.isPackaged) return;
  if (MAC) {
    autoUpdater.autoDownload = false;
    let avisada = '';
    autoUpdater.on('update-available', info => {
      if (avisada === info.version) return; avisada = info.version;
      dialog.showMessageBox(win, {
        type: 'info', buttons: ['Baixar agora', 'Depois'], defaultId: 0, cancelId: 1,
        title: 'TP E-mails', message: `Nova versão ${info.version} disponível`,
        detail: 'No Mac, a atualização é manual: baixe o arquivo .dmg da versão nova, abra e arraste o TP E-mails para Aplicativos, substituindo o antigo. Os seus dados e o login continuam.'
      }).then(r => { if (r.response === 0) shell.openExternal(RELEASES); });
    });
    autoUpdater.on('error', () => {});
    const checkMac = () => autoUpdater.checkForUpdates().catch(() => {});
    checkMac(); setInterval(checkMac, 6 * 60 * 60 * 1000);
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', info => {
    dialog.showMessageBox(win, {
      type: 'info', buttons: ['Reiniciar agora', 'Depois'], defaultId: 0, cancelId: 1,
      title: 'TP E-mails', message: `Nova versão ${info.version} pronta`,
      detail: 'Os modelos foram atualizados. Reinicie para usar a versão nova, ou ela entra sozinha da próxima vez que você abrir o programa.'
    }).then(r => { if (r.response === 0) { saindo = true; autoUpdater.quitAndInstall(); } });
  });
  autoUpdater.on('error', () => {});
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check(); setInterval(check, 2 * 60 * 60 * 1000);
}

app.on('second-instance', () => mostrar());
app.on('before-quit', () => { saindo = true; });
app.whenReady().then(() => {
  const c = readCfg();
  if (app.isPackaged && !MAC && (!c.startupSet || !c.startupOculto)) { if (!c.startupSet || app.getLoginItemSettings().openAtLogin) app.setLoginItemSettings({ openAtLogin: true, args: ['--oculto'] }); const c2 = readCfg(); c2.startupSet = true; c2.startupOculto = true; writeCfg(c2); }
  if (MAC) app.setAboutPanelOptions({ applicationName: 'TP E-mails', applicationVersion: app.getVersion(), copyright: '© TP Consultoria em Gestão de Benefícios' });
  base.iniciar(avisar);
  createWindow(); criarBandeja(); setupUpdates();
  win.on('focus', () => win.flashFrame(false));
});
app.on('window-all-closed', () => { if (saindo) app.quit(); });
app.on('activate', () => mostrar());
