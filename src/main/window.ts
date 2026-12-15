import path from 'node:path';
import {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  nativeImage,
  powerMonitor,
  shell,
} from 'electron';
import { translate, type TranslationKey } from '../shared/i18n';
import { getPaths } from './paths';
import { getSettings } from './settings';
import { log } from './logger';
import { killAllChildren } from './media-tools';
import { closeDb } from './db';
import { queue } from './queue';
import { services } from './services';
import {
  setBroadcaster,
  setOsNotifier,
  setTrayRefresher,
  broadcast,
} from './events';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let trayHintShown = false;
let pendingNavigation: string | null = null;

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

export function isAppQuitting(): boolean {
  return quitting;
}

export function showMainWindow(page?: string): void {
  const win = getMainWindow();
  if (!win) return;
  if (page) pendingNavigation = page;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (pendingNavigation) {
    const target = pendingNavigation;
    pendingNavigation = null;
    const send = () => {
      const w = getMainWindow();
      if (w) w.webContents.send('navigate', { page: target });
    };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
    else setTimeout(send, 60);
  }
}

function showBackgroundHint(): void {
  if (trayHintShown) return;
  trayHintShown = true;
  const title = tr('titlebar.continueInBackground');
  const body = tr('toast.progressBody');
  if (getSettings().notifications && Notification.isSupported()) {
    const n = new Notification({ title, body, icon: getPaths().appIcon, silent: true });
    n.on('click', () => showMainWindow());
    n.show();
  }
  broadcast('toast', { kind: 'info', title, message: body });
}

export function createMainWindow(options: { hidden?: boolean } = {}): BrowserWindow {
  const p = getPaths();
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1060,
    minHeight: 700,
    show: false,
    backgroundColor: '#08070d',
    title: 'ClipForge',
    icon: p.appIcon,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#08070d',
      symbolColor: '#c9c4dd',
      height: 44,
    },
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => {
    if (!options.hidden) {
      win.show();
    }
  });

  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
    showBackgroundHint();
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  // Open external links (target=_blank) in the default browser, never in Electron.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Prevent navigation away from the app UI.
  win.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl && url.startsWith(devUrl)) return;
    if (url.startsWith('file://')) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }
  return win;
}

function buildTrayMenu(): Menu {
  const tasks = queue.list();
  const active = tasks.find((t) => t.status === 'running');
  const queuedCount = tasks.filter((t) => t.status === 'queued').length;
  const items: Electron.MenuItemConstructorOptions[] = [];

  if (active) {
    const stepLabel = tr(`step.${Math.max(0, Math.min(7, active.step))}` as TranslationKey);
    let line = `${active.projectTitle.slice(0, 34)} — ${stepLabel} · ${Math.round(active.progress)} %`;
    if (queuedCount > 0) line += ` (+${queuedCount})`;
    items.push({ label: line, enabled: false });
    items.push({ type: 'separator' });
  } else {
    const paused = tasks.filter((t) => t.status === 'paused' || t.status === 'awaiting_review');
    if (paused.length > 0) {
      items.push({
        label: `${tr('status.paused')} : ${paused.length}`,
        enabled: false,
      });
      items.push({ type: 'separator' });
    }
  }

  items.push(
    {
      label: tr('tray.open'),
      click: () => showMainWindow(),
    },
    {
      label: tr('tray.progress'),
      click: () => showMainWindow('projects'),
    },
    { type: 'separator' },
    {
      label: tr('tray.quit'),
      click: () => {
        void requestQuit();
      },
    },
  );
  return Menu.buildFromTemplate(items);
}

export function refreshTray(): void {
  if (!tray) return;
  try {
    tray.setContextMenu(buildTrayMenu());
    const tasks = queue.list();
    const active = tasks.find((t) => t.status === 'running');
    const queuedCount = tasks.filter((t) => t.status === 'queued').length;
    if (active) {
      const stepLabel = tr(`step.${Math.max(0, Math.min(7, active.step))}` as TranslationKey);
      tray.setToolTip(`ClipForge — ${stepLabel} · ${Math.round(active.progress)} %${queuedCount ? ` (+${queuedCount})` : ''}`);
    } else {
      tray.setToolTip('ClipForge');
    }
  } catch (err) {
    log('warn', 'tray', 'Could not refresh tray menu', err);
  }
}

export function createTray(): void {
  const p = getPaths();
  try {
    const image = nativeImage.createFromPath(p.trayIcon);
    tray = new Tray(image.isEmpty() ? nativeImage.createFromPath(p.appIcon) : image);
    tray.setToolTip('ClipForge');
    tray.on('click', () => showMainWindow());
    tray.on('double-click', () => showMainWindow());
    refreshTray();
  } catch (err) {
    log('warn', 'tray', 'Could not create tray icon', err);
  }
}

export function setupOsIntegration(): void {
  const p = getPaths();

  setBroadcaster((channel, payload) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(channel as string, payload);
      }
    }
  });

  setOsNotifier((title, body) => {
    if (!getSettings().notifications) return;
    const win = getMainWindow();
    const focused = !!win && win.isVisible() && win.isFocused();
    if (focused) return;
    if (!Notification.isSupported()) return;
    try {
      const n = new Notification({ title, body, icon: p.appIcon });
      n.on('click', () => showMainWindow('projects'));
      n.show();
    } catch (err) {
      log('warn', 'notify', 'Notification failed', err);
    }
  });

  setTrayRefresher(() => refreshTray());

  powerMonitor.on('shutdown', () => {
    try {
      log('info', 'app', 'System shutdown detected: preserving queue state');
      queue.prepareForShutdownSync();
    } catch {
      // ignore
    }
  });
}

export async function requestQuit(force = false): Promise<void> {
  if (quitting) return;
  if (!force && queue.hasActiveWork()) {
    const win = getMainWindow();
    const options: Electron.MessageBoxOptions = {
      type: 'question',
      title: tr('notify.quitTitle'),
      message: tr('notify.quitTitle'),
      detail: tr('notify.quitBody'),
      buttons: [tr('notify.quitPause'), tr('notify.quitCancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    };
    const result = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
    if (result.response !== 0) return;
  }
  quitting = true;
  try {
    await queue.shutdown();
  } catch (err) {
    log('warn', 'app', 'Error while pausing tasks during shutdown', err);
  }
  try {
    services.stopAll();
  } catch {
    // ignore
  }
  try {
    killAllChildren();
  } catch {
    // ignore
  }
  try {
    closeDb();
  } catch {
    // ignore
  }
  if (tray) {
    try {
      tray.destroy();
    } catch {
      // ignore
    }
    tray = null;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.removeAllListeners('close');
      mainWindow.close();
    } catch {
      // ignore
    }
  }
  app.quit();
}

export function markQuitting(): void {
  quitting = true;
}

export function refreshTraySafe(): void {
  try {
    refreshTray();
  } catch {
    // ignore
  }
}

export { refreshTray as rebuildTray };
