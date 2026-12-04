import { app, BrowserWindow, clipboard, nativeTheme, session, shell } from 'electron';
import path from 'node:path';
import { createLogger } from '../core/log';
import { THEMES } from '../core/palettes';
import type { AppInfo } from '../ipc-types';
import { Controller } from './controller';
import { registerIpc } from './ipc';
import { createTray } from './tray';

app.setPath('userData', path.join(app.getPath('appData'), 'ClaudeProfileSwitcher'));
if (!app.requestSingleInstanceLock()) app.exit(0);

// Acrylic needs Windows 11 22H2 (build 22621)+. Older builds get the CSS-only glass.
const material = Number(process.getSystemVersion().split('.')[2] ?? 0) >= 22621;

let win: BrowserWindow | null = null;
let quitting = false;

function createWindow(ctl: Controller): BrowserWindow {
  const dark = nativeTheme.shouldUseDarkColors;
  const w = new BrowserWindow({
    width: 1120, height: 760, minWidth: 720, minHeight: 520, show: false,
    title: 'Claude Profile Switcher',
    ...(material ? { backgroundMaterial: 'acrylic' as const, backgroundColor: '#00000000' } : { backgroundColor: dark ? '#14151b' : '#f4f2ed' }),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: dark ? THEMES.dark.text : THEMES.light.text, height: 44 },
    webPreferences: { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  w.once('ready-to-show', () => w.show());
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.on('close', (e) => { if (!quitting) { e.preventDefault(); w.hide(); } });
  nativeTheme.on('updated', () => w.setTitleBarOverlay({ symbolColor: nativeTheme.shouldUseDarkColors ? THEMES.dark.text : THEMES.light.text }));
  if (process.env['ELECTRON_RENDERER_URL']) void w.loadURL(process.env['ELECTRON_RENDERER_URL']);
  else void w.loadFile(path.join(__dirname, '../renderer/index.html'));
  ctl.onChange(() => { if (!w.isDestroyed()) w.webContents.send('state:changed'); });
  return w;
}

function show(): void {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

void app.whenReady().then(() => {
  const userData = app.getPath('userData');
  const log = createLogger(path.join(userData, 'logs', 'app.jsonl'));
  const ctl = new Controller(path.join(userData, 'store.json'), log, {
    writeShortcut: (file, o) => shell.writeShortcutLink(file, 'create', { target: o.target, args: o.args, description: o.description, ...(o.icon && { icon: o.icon, iconIndex: 0 }) }),
    writeClipboard: (text) => clipboard.writeText(text),
    desktopDir: app.getPath('desktop'),
    startMenuDir: path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Claude Profiles'),
  });

  // No network, no permissions: the renderer only ever loads our own files.
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  nativeTheme.themeSource = ctl.settings.theme;
  ctl.onChange(() => { nativeTheme.themeSource = ctl.settings.theme; });

  const info = (): AppInfo => ({
    material, installKind: ctl.install?.kind ?? null, profilesRoot: ctl.root,
    cliFound: ctl.cliPath !== null, storeProblem: ctl.storeProblem,
  });
  win = createWindow(ctl);
  registerIpc(ctl, () => win?.webContents ?? null, info);
  ctl.start();
  ctl.primeExpiries();
  createTray(ctl, show, () => { quitting = true; app.quit(); });
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; ctl.stop(); });
  log('info', 'started', { material });
});

app.on('window-all-closed', () => { /* stays in the tray; Quit from the tray menu */ });
