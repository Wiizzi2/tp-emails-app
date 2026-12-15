'use strict';
const { app, BrowserWindow, Menu, shell, ipcMain, clipboard, dialog, Notification } = require('electron');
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
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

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
ipcMain.handle('set-startup', (e, on) => { app.setLoginItemSettings({ openAtLogin: !!on }); const c = readCfg(); c.startupSet = true; writeCfg(c); return !!on; });

/* base central: login, clientes, envios, fila e recados */
function avisar(tipo, dados) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('tp:evento', tipo, dados);
  if (tipo === 'recado') {
    if (win.isMinimized()) win.restore();
    win.show(); win.focus(); if (MAC && app.dock) app.dock.bounce('critical'); else win.flashFrame(true);
    if (Notification.isSupported()) new Notification({ title: 'TP E-mails · novo recado', body: String((dados && dados.texto) || '').slice(0, 140), icon: path.join(__dirname, 'icon.png') }).show();
  }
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
    }).then(r => { if (r.response === 0) autoUpdater.quitAndInstall(); });
  });
  autoUpdater.on('error', () => {});
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check(); setInterval(check, 2 * 60 * 60 * 1000);
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  const c = readCfg();
  if (!c.startupSet && app.isPackaged && !MAC) { app.setLoginItemSettings({ openAtLogin: true }); c.startupSet = true; writeCfg(c); }
  if (MAC) app.setAboutPanelOptions({ applicationName: 'TP E-mails', applicationVersion: app.getVersion(), copyright: '© TP Consultoria em Gestão de Benefícios' });
  base.iniciar(avisar);
  createWindow(); setupUpdates();
  win.on('focus', () => win.flashFrame(false));
});
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(); else win.show(); });
