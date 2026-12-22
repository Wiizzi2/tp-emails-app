'use strict';
const { app, BrowserWindow, WebContentsView, Menu, Tray, nativeImage, shell, ipcMain, clipboard, dialog, Notification, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const base = require('./backend');
const arquivos = require('./arquivos');
const estouros = require('./estouros');
const PAG = require('./pagar');

/* o programa mudou de nome, mas a pasta de dados é a mesma: login e preferências continuam */
app.setPath('userData', path.join(app.getPath('appData'), 'TP E-mails'));
if (!app.requestSingleInstanceLock()) { app.quit(); }
app.setAppUserModelId('br.com.tpconsultoria.emails');

/* duas telas na mesma janela: a do Ecossistema (menu, painel e RD) e a do E-mails, ao lado do menu */
let win = null, mail = null, tela = 'inicio';
const MENU = 72;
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
  if (evento === 'abrir_rd') irPara('rd');
  else if (evento === 'abrir_fila') irPara('adm');
  else if (evento === 'abrir_pag') irPara('pag');
  else if (evento === 'abrir_chat' && tela !== 'email') win.webContents.send('tp:evento', evento, null);
  else if (evento) { irPara('email'); if (mail) mail.webContents.send('tp:evento', evento, null); }
}
function arrumar() {
  if (!win || win.isDestroyed() || !mail) return;
  const [w, h] = win.getContentSize();
  mail.setBounds({ x: MENU, y: 0, width: Math.max(0, w - MENU), height: h });
  mail.setVisible(tela === 'email');
}
function irPara(t) {
  tela = t;
  if (t === 'email') criarMail();
  arrumar();
  if (win && !win.isDestroyed()) win.webContents.send('tp:evento', 'tela', { tela: t });
  if (t === 'email' && mail) mail.webContents.focus(); else if (win && !win.isDestroyed()) win.webContents.focus();
}
function criarMail() {
  if (mail || !win || win.isDestroyed()) return mail;
  mail = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false, spellcheck: false, backgroundThrottling: false } });
  mail.setBackgroundColor('#040C26');
  win.contentView.addChildView(mail);
  proteger(mail.webContents);
  mail.webContents.loadFile(path.join(__dirname, 'app', 'index.html'));
  arrumar();
  return mail;
}
function fecharMail() {
  if (!mail) return; const m = mail; mail = null;
  try { win.contentView.removeChildView(m); m.webContents.close(); } catch {}
}
function sairDeVez() { saindo = true; app.quit(); }
function criarBandeja() {
  if (tray) return;
  const img = MAC ? nativeImage.createFromPath(path.join(__dirname, 'trayTemplate.png')) : nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
  if (MAC) img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('Ecossistema TP');
  const menu = () => Menu.buildFromTemplate([
    { label: 'Abrir o Ecossistema TP', click: () => mostrar() },
    { label: 'Abrir o RD', click: () => mostrar('abrir_rd') },
    { label: 'Abrir o chat', click: () => mostrar('abrir_chat') },
    { type: 'separator' },
    { label: MAC ? 'Abrir ao ligar o Mac' : 'Abrir com o Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: it => ligarAoIniciar(it.checked) },
    { type: 'separator' },
    { label: 'Sair do Ecossistema TP', click: sairDeVez }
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
  if (tray) tray.setToolTip(alerta ? `Ecossistema TP · ${alerta} ${alerta > 1 ? 'itens pedem atenção' : 'item pede atenção'}` : avisos ? `Ecossistema TP · ${avisos} ${avisos > 1 ? 'novidades' : 'novidade'}` : 'Ecossistema TP');
  if (MAC) app.setBadgeCount(avisos);
  else if (win && !win.isDestroyed()) win.setOverlayIcon(avisos ? nativeImage.createFromPath(path.join(__dirname, alerta ? 'badge-red.png' : 'badge.png')) : null, alerta ? `${alerta} atrasada(s)` : avisos ? `${avisos} novas` : '');
}
function trazerParaFrente() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show(); win.focus(); if (MAC && app.dock) app.dock.bounce('critical'); else win.flashFrame(true);
}
function notificar(titulo, corpo, evento, silenciosa, fica) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: titulo, body: String(corpo || '').slice(0, 160), icon: path.join(__dirname, 'icon.png'), silent: !!silenciosa, ...(fica ? { timeoutType: 'never' } : {}) });
  n.on('click', () => mostrar(evento));
  n.show();
}
const RELEASES = 'https://github.com/Wiizzi2/tp-emails-app/releases/latest';

/* no Mac, o menu do topo é o que faz Cmd+C, Cmd+V, Cmd+A e Cmd+Q funcionarem */
function menuMac() {
  if (!MAC) return null;
  return Menu.buildFromTemplate([
    { label: 'Ecossistema TP', submenu: [
      { role: 'about', label: 'Sobre o Ecossistema TP' }, { type: 'separator' },
      { role: 'hide', label: 'Ocultar o Ecossistema TP' }, { role: 'hideOthers', label: 'Ocultar os outros' }, { role: 'unhide', label: 'Mostrar tudo' },
      { type: 'separator' }, { role: 'quit', label: 'Sair do Ecossistema TP' } ] },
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
    width: 1440, height: 920, minWidth: 1120, minHeight: 680,
    title: 'Ecossistema TP', backgroundColor: '#040C26', show: false,
    icon: MAC ? undefined : path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'eco-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      devTools: false, spellcheck: false
    }
  });
  Menu.setApplicationMenu(menuMac());
  win.loadFile(path.join(__dirname, 'eco', 'index.html'));
  win.on('resize', arrumar);
  proteger(win.webContents);
  win.once('ready-to-show', () => { win.maximize(); if (!OCULTO) win.show(); });
  win.on('close', e => {
    if (saindo) return;
    e.preventDefault(); win.hide();
    const c = readCfg();
    if (!c.avisoBandeja) { c.avisoBandeja = true; writeCfg(c); notificar('O Ecossistema TP continua aberto', MAC ? 'Ele fica no menu do topo e no Dock, recebendo os recados. Para sair, use Ecossistema TP › Sair.' : 'Ele fica perto do relógio, recebendo os recados. Para sair de verdade, clique com o botão direito no ícone › Sair.'); }
  });
}

/* microfone só para a janela do Ecossistema (telefone); câmera, tela e o resto das permissões, nunca */
const doEco = wc => !!(wc && win && !win.isDestroyed() && wc === win.webContents);
function permissoes() {
  const s = session.defaultSession;
  s.setPermissionRequestHandler((wc, perm, cb, d) => cb(perm === 'media' ? doEco(wc) && !((d && d.mediaTypes) || []).includes('video') : perm === 'clipboard-sanitized-write'));
  s.setPermissionCheckHandler((wc, perm, origem, d) => perm === 'media' ? doEco(wc) && (!d || !d.mediaType || d.mediaType === 'audio') : true);
}

function proteger(wc) {
  /* links (WhatsApp, Google Maps, site) abrem no navegador padrão; a janela nunca sai do gerador */
  wc.setWindowOpenHandler(({ url }) => { if (isExternal(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { e.preventDefault(); if (isExternal(url)) shell.openExternal(url); });

  /* sem ferramentas de desenvolvedor, sem "ver código" */
  wc.on('before-input-event', (e, i) => {
    const k = (i.key || '').toLowerCase();
    if (k === 'f12' || ((i.control || i.meta) && (i.shift || i.alt) && ['i', 'j', 'c'].includes(k)) || ((i.control || i.meta) && k === 'u')) e.preventDefault();
  });
  wc.on('devtools-opened', () => wc.closeDevTools());

  /* menu do botão direito só nos campos de texto (recortar, copiar, colar) */
  wc.on('context-menu', (e, p) => {
    if (!p.isEditable) return;
    Menu.buildFromTemplate([
      { role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' },
      { type: 'separator' }, { role: 'selectAll', label: 'Selecionar tudo' }
    ]).popup();
  });
}

/* ponte com a página: copiar para o Outlook, abrir com o Windows, versão */
ipcMain.handle('copy', (e, html, text) => { try { html ? clipboard.write({ html, text }) : clipboard.writeText(text); if (html && mail && e.sender === mail.webContents) separarAnexo(); return true; } catch { return false; } });
ipcMain.handle('version', () => app.getVersion());
ipcMain.handle('get-startup', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('set-startup', (e, on) => ligarAoIniciar(on));
ipcMain.on('avisos', (e, n) => { marcarAvisos(n); if (win && !win.isDestroyed()) win.webContents.send('tp:evento', 'avisos', n && typeof n === 'object' ? n : { total: n | 0, alerta: 0 }); });
/* demanda passou do prazo: a página detecta e avisa uma vez por demanda */
ipcMain.on('atrasada', async (e, titulo) => { const s = await base.api.sessao().catch(() => null), adm = !!(s && s.perfil && (s.perfil.master || ['adm', 'select'].includes(s.perfil.papel))); trazerParaFrente(); irPara(adm ? 'adm' : 'email'); notificar('Pedido atrasado', titulo, adm ? 'abrir_fila' : 'abrir_atrasadas'); })

/* ---------- RD e E-mails conversando ---------- */
/* recado obrigatório não lido: volta para ele */
async function sair(t) {
  const saiu = tela === 'email' && t !== 'email'; irPara(t);
  if (saiu && base.ativo()) { const r = await base.api.pendentes(); if (r && r.dados && r.dados.length && tela !== 'email') { irPara('email'); return 'recado'; } }
  return true;
}
const ID = /^[0-9a-f-]{36}$/i;
ipcMain.handle('eco:ir', (e, t) => ['inicio', 'rd', 'adm', 'email', 'pag', 'ganhos', 'cli'].includes(t) ? sair(t) : false);
/* do E-mails para o RD: no cartão do cliente ou no cadastro */
ipcMain.handle('eco:rd', async (e, id) => { const r = await sair('rd'); if (r === true && (id === 'novo' || ID.test(id || ''))) win.webContents.send('tp:evento', 'abrir_cartao', { id }); return r; });
/* documento: abre no navegador por um link que vale 1 minuto */
ipcMain.handle('eco:doc', async (e, id) => {
  if (!base.ativo() || !ID.test(id || '')) return { erro: 'Documento não encontrado.' };
  const r = await base.api.docLink(id); if (r.erro) return r;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\//.test(r.dados || '')) return { erro: 'Link inválido.' };
  shell.openExternal(r.dados); return { dados: true };
});
/* comprovante de pagamento: mesmo caminho, link de 1 minuto */
ipcMain.handle('eco:comprovante', async (e, arq) => {
  if (!base.ativo() || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|png|jpe?g|webp)$/i.test(arq || '')) return { erro: 'Comprovante não encontrado.' };
  const r = await base.api.compLink(arq); if (r.erro) return r;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/storage\//.test(r.dados || '')) return { erro: 'Link inválido.' };
  shell.openExternal(r.dados); return { dados: true };
});
/* arquivos: tudo cai na pasta Downloads. A página recebe só um número e o nome, nunca o caminho no computador */
const prontos = new Map(), soltos = new Map(); let conta = 0, anexo = null;
const guardado = f => { const k = String(++conta); prontos.set(k, f); return { dados: { k, nome: path.basename(f), pasta: 'Downloads' } }; };
const pastaBaixar = () => app.getPath('downloads');
async function juntar(ids) { const l = []; for (const id of ids) { const r = await base.api.docBytes(id); if (r.erro) return r; l.push(r.dados); } return { dados: l }; }
const semDisco = x => ({ erro: x && x.code === 'ENOSPC' ? 'Não há espaço no computador.' : 'O arquivo não foi salvo na pasta Downloads.' });
ipcMain.handle('eco:baixar', async (e, id) => {
  if (!base.ativo() || !ID.test(id || '')) return { erro: 'Documento não encontrado.' };
  try { const r = await base.api.docBytes(id); return r.erro ? r : guardado(await arquivos.gravar(pastaBaixar(), r.dados.nome, r.dados.bytes)); } catch (x) { return semDisco(x); }
});
ipcMain.handle('eco:baixar-tudo', async (e, cli) => {
  if (!base.ativo() || !ID.test(cli || '')) return { erro: 'Cliente não encontrado.' };
  try {
    const l = await base.api.docLista(cli); if (l.erro) return l; if (!l.dados.length) return { erro: 'Este cliente não tem arquivos.' };
    const r = await juntar(l.dados.map(d => d.id)); if (r.erro) return r;
    return guardado(await arquivos.gravar(pastaBaixar(), arquivos.nomeZip(r.dados[0].cliente, 'Documentos'), await arquivos.zipar(r.dados)));
  } catch (x) { return semDisco(x); }
});
ipcMain.handle('eco:mostrar', (e, k) => { const f = prontos.get(String(k)); if (!f || !fs.existsSync(f)) return false; shell.showItemInFolder(f); return true; });
/* arrastar o .zip do programa direto para o Outlook */
ipcMain.on('eco:arrastar', (e, k) => { const f = prontos.get(String(k)); if (f && fs.existsSync(f)) e.sender.startDrag({ file: f, icon: nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 48, height: 48 }) }); });
/* anexo do e-mail: a página diz quais são; o .zip só nasce quando o e-mail é copiado */
ipcMain.handle('anexo:solto', (e, nome, bytes) => { const b = Buffer.from(bytes || []); if (!b.length) return { erro: 'O arquivo está vazio.' }; if (b.length > 20971520) return { erro: 'O arquivo passa de 20 MB.' }; const k = 's' + (++conta); soltos.set(k, { nome: arquivos.limpo(nome), bytes: b }); return { dados: k }; });
ipcMain.handle('anexo:preparar', (e, p) => { anexo = p && Array.isArray(p.docs) && p.docs.length ? { em: Date.now(), n: String(p.n || ''), que: String(p.que || 'E-mail').slice(0, 60), cli: { nome: String((p.cli || {}).nome || ''), codigo: String((p.cli || {}).codigo || '') }, docs: p.docs.slice(0, 40).map(String) } : null; return true; });
async function separarAnexo() {
  const a = anexo; anexo = null; if (!a || Date.now() - a.em > 20000) return; const diz = d => { if (mail) mail.webContents.send('tp:evento', 'anexo', { n: a.n, ...d }); };
  try {
    const l = []; for (const k of a.docs) { if (soltos.has(k)) { l.push(soltos.get(k)); continue; } if (!ID.test(k)) continue; const r = await base.api.docBytes(k); if (r.erro) return diz(r); l.push(r.dados); }
    if (!l.length) return; const z = await arquivos.zipar(l); diz({ ...guardado(await arquivos.gravar(pastaBaixar(), arquivos.nomeZip(a.cli, a.que), z)).dados, peso: z.length });
  } catch (x) { diz(semDisco(x)); }
}
ipcMain.handle('eco:chat', () => { if (mail && tela === 'email') mail.webContents.send('tp:evento', 'abrir_chat', null); return true; });
ipcMain.handle('eco:zap', (e, t) => { let n = String(t || '').replace(/\D/g, '').replace(/^0+/, ''); if (n.length < 10 || n.length > 13) return false; if (n.length < 12) n = '55' + n; shell.openExternal('https://wa.me/' + n); return true; });
ipcMain.handle('eco:preparar', () => { criarMail(); return true; });
ipcMain.on('eco:aviso', (e, t, c) => notificar(String(t || '').slice(0, 80), c, 'abrir_rd', true));
/* do RD para o E-mails: a própria tela busca o cartão e preenche (src/app/ponte.js) */
ipcMain.handle('eco:abrir-email', async (e, p) => {
  if (!p || !ID.test(p.id || '')) return 'erro';
  const m = /^[a-z]{3,20}$/.test(p.modelo || '') ? p.modelo : null;
  irPara('email');
  const wc = mail.webContents;
  if (wc.isLoading()) await new Promise(r => wc.once('did-finish-load', r));
  try { return await wc.executeJavaScript(`tpPonte.abrir(${JSON.stringify(p.id)},${JSON.stringify(m)})`, true); } catch { return 'erro'; }
});

/* base central: login, clientes, envios, fila e recados */
function avisar(tipo, dados) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('tp:evento', tipo, dados);
  if (mail && !/^rd_/.test(tipo)) mail.webContents.send('tp:evento', tipo, dados);
  if (tipo === 'sessao' && !dados) { prontos.clear(); soltos.clear(); anexo = null; irPara('inicio'); fecharMail(); }
  if (tipo === 'rd_recebi') notificar('Novo cliente para você', 'Um cliente foi entregue para você. Abra o RD para falar com ele.', 'abrir_rd');
  if (tipo === 'rd_duplicado') notificar('Cadastro repetido', (dados && dados.quem ? dados.quem.split(' ')[0] : 'Alguém') + ' tentou cadastrar um cliente que já está na TP. Abra o RD para ver.', 'abrir_rd');
  if (tipo === 'rd_devolvido') notificar('Cliente voltou para você', 'Abra o RD para ver o motivo e enviar de novo.', 'abrir_rd');
  if (tipo === 'rd_distribuir') notificar('Cliente para distribuir', 'Um cliente qualificado espera um consultor.', 'abrir_rd', true);
  if (tipo === 'recado') {
    irPara('email');
    /* recado é urgente: a janela aparece na frente, mesmo se estava escondida */
    trazerParaFrente();
    notificar('Ecossistema TP · novo recado', dados && dados.texto, 'abrir_recados');
  }
  const longe = !win.isVisible() || !win.isFocused();
  if (tipo === 'mensagem' && dados && dados.autor_nome && longe) notificar('Mensagem de ' + dados.autor_nome, dados.texto, 'abrir_chat', true);
  if (tipo === 'demanda_nova' && dados && dados.urgencia === 'urgente') { trazerParaFrente(); irPara('adm'); notificar('Pedido urgente do Comercial', dados.titulo, 'abrir_fila'); }
  else if (tipo === 'demanda_nova' && longe) notificar('Nova demanda do Comercial', dados && dados.titulo, 'abrir_fila', true);
  if (tipo === 'demanda_status' && longe) notificar(dados.status === 'feita' ? 'Demanda concluída pela ADM' : 'Atualização na sua demanda', dados.titulo, 'abrir_demandas', true);
  if (tipo === 'demanda_resposta' && longe) notificar('O Comercial respondeu na demanda', dados.titulo, 'abrir_fila', true);
}
/* telefone, listas e painel de ligações: só a janela do Ecossistema (a do e-mail não chama) */
const SO_ECO = /^(tel[A-Z]|ligac|lig[A-Z]|lista|listas[A-Z]|painel)/;
for (const [nome, fn] of Object.entries(base.api)) {
  if (nome === 'docLink' || nome === 'docBytes' || nome === 'compLink') continue;
  ipcMain.handle('sys:' + nome, async (e, ...a) => { if (!base.ativo() && nome !== 'sessao') return { erro: 'Base não configurada.' }; if (SO_ECO.test(nome) && !doEco(e.sender)) return { erro: 'Sem acesso.' }; try {
    const r = await fn(...a);
    if (nome === 'registrarEnvio' && r && r.dados && r.dados.cliente && win && !win.isDestroyed()) { const d = { cliente_id: r.dados.cliente.id, modelo: a[1] }; win.webContents.send('tp:evento', 'envio', d); if (mail) mail.webContents.send('tp:evento', 'rd_envio', d); }
    return r;
  } catch (x) { return { erro: String((x && x.message) || x) }; } });
}

/* de minuto em minuto: pedido da ADM com mais de 1 hora de atraso avisa o Tom, uma vez por pedido */
let conferindo = false;
async function conferirEstouros() {
  if (conferindo || !base.ativo()) return; conferindo = true;
  try {
    const eu = base.quem(); if (!eu || !eu.ativo || !estouros.RECEBE.includes(eu.membro)) return;
    const r = await base.api.fila(); if (!r || r.erro || !r.dados) return;
    const c = readCfg(), x = estouros.conferir(r.dados, c.estouros); if (JSON.stringify(x.vistos) !== JSON.stringify(c.estouros || {})) { const c2 = readCfg(); c2.estouros = x.vistos; writeCfg(c2); }
    if (x.aviso) { notificar(x.aviso.titulo, x.aviso.texto, 'abrir_fila', false, true); if (win && !win.isDestroyed()) { if (!win.isFocused()) win.flashFrame(true); win.webContents.send('tp:evento', 'estouro', x.aviso); } }
  } catch {} finally { conferindo = false; }
}

/* dia de pagamento: o Tom é lembrado uma vez por dia, a partir das 9:00, até marcar como pago */
let pagando = 0;
async function conferirPagamentos() {
  const eu = base.ativo() && base.quem(); if (!eu || !eu.ativo || !estouros.RECEBE.includes(eu.membro) || new Date().getHours() < 9) return;
  const dia = PAG.dataSP(Date.now()); if (readCfg().pagDia === dia || Date.now() - pagando < 600000) return; pagando = Date.now();
  try {
    const r = await base.api.pagQuadro(); if (!r || r.erro || !r.dados) return; const a = PAG.aviso(r.dados, dia); if (!a) return;
    const c = readCfg(); c.pagDia = dia; writeCfg(c); notificar(a.titulo, a.texto, 'abrir_pag', false, true);
    if (win && !win.isDestroyed()) { if (!win.isFocused()) win.flashFrame(true); win.webContents.send('tp:evento', 'pagar', a); }
  } catch {}
}

/* 1º boleto do cliente: um dia depois do vencimento, sem comprovante, avisa quem vendeu e a Administração, uma vez por dia */
let boletando = 0;
async function conferirBoletos() {
  const eu = base.ativo() && base.quem(); if (!eu || !eu.ativo || new Date().getHours() < 9) return;
  const dia = PAG.dataSP(Date.now()); if (readCfg().bolDia === dia || Date.now() - boletando < 600000) return; boletando = Date.now();
  try {
    const r = await base.api.vendasLista(); if (!r || r.erro || !r.dados) return; const adm = ['adm', 'select'].includes(eu.papel), tom = eu.membro === 'tom', atr = v => PAG.entre(v.vence, dia), aberto = r.dados.l.filter(v => !v.boleto && !v.cancelou && v.vence < dia);
    /* consultor e ADM: no 1º, 7º e 15º dia de atraso. Tom: a partir do 30º, até decidir */
    const dec = tom ? aberto.filter(v => atr(v) >= 30) : [], l = aberto.filter(v => [1, 7, 15].includes(atr(v)) && (adm || v.consultor === eu.id));
    if (dec.length) { const c0 = readCfg(); c0.bolDia = dia; writeCfg(c0); notificar(dec.length === 1 ? 'Boleto sem pagar há 30 dias' : dec.length + ' boletos sem pagar há 30 dias', dec.slice(0, 3).map(v => v.nome).join(', ') + '. Abra o cliente e decida: cancelar a venda ou dar novo vencimento.', 'abrir_rd', true, true); return; }
    if (!l.length) return;
    const c = readCfg(); c.bolDia = dia; writeCfg(c); notificar(l.length === 1 ? 'Boleto do cliente venceu' : l.length + ' boletos de clientes venceram', l.slice(0, 3).map(v => v.nome).join(', ') + (l.length > 3 ? ' e outros' : '') + '. Confira se pagou e anexe o comprovante.', 'abrir_rd', false, true);
  } catch {}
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
        title: 'Ecossistema TP', message: `Nova versão ${info.version} disponível`,
        detail: 'No Mac, a atualização é manual: baixe o arquivo .dmg da versão nova, abra e arraste o Ecossistema TP para Aplicativos. Se o TP E-mails antigo ainda estiver lá, pode apagar. Os seus dados e o login continuam.'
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
      title: 'Ecossistema TP', message: `Nova versão ${info.version} pronta`,
      detail: 'O programa foi atualizado. Reinicie para usar a versão nova, ou ela entra sozinha da próxima vez que você abrir o programa.'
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
  if (MAC) app.setAboutPanelOptions({ applicationName: 'Ecossistema TP', applicationVersion: app.getVersion(), copyright: '© TP Consultoria em Gestão de Benefícios' });
  base.iniciar(avisar); permissoes();
  createWindow(); criarBandeja(); setupUpdates();
  setTimeout(conferirEstouros, 15000); setInterval(conferirEstouros, 60000); setTimeout(conferirPagamentos, 20000); setTimeout(conferirBoletos, 25000); setInterval(conferirBoletos, 60000); setInterval(conferirPagamentos, 60000);
  win.on('focus', () => win.flashFrame(false));
});
app.on('window-all-closed', () => { if (saindo) app.quit(); });
app.on('activate', () => mostrar());
