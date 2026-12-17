import path from 'node:path';
import { app, dialog } from 'electron';
import { translate, type TranslationKey } from '../shared/i18n';
import { registerMediaScheme, registerMediaProtocol } from './protocol';
import { account } from './account';
import { parseFontDeepLink } from '../shared/fonts-link';
import { fontLibrary } from './fonts';
import { initPaths, getPaths } from './paths';
import { initDb } from './db';
import { applyInstallerPreferences, getSettings } from './settings';
import { log } from './logger';
import { deps } from './deps';
import { services } from './services';
import { queue } from './queue';
import { publishing } from './social/publishing';
import { broadcast, appToast } from './events';
import { killAllChildren } from './media-tools';
import { stopOllamaServer } from './ollama-runtime';
import { registerIpcHandlers } from './ipc';
import {
  createMainWindow,
  createTray,
  isAppQuitting,
  markQuitting,
  requestQuit,
  setupOsIntegration,
  showMainWindow,
} from './window';

app.setName('ClipForge');
const userDataOverride = process.env.CLIPFORGE_USER_DATA?.trim();
app.setPath(
  'userData',
  userDataOverride ? path.resolve(userDataOverride) : path.join(app.getPath('appData'), 'ClipForge'),
);
if (process.platform === 'win32') {
  app.setAppUserModelId('com.clipforge.app');
}
registerMediaScheme();

function registerDeepLinkProtocol(): void {
  try {
    if (process.defaultApp) {
      if (process.argv.length >= 2) {
        app.setAsDefaultProtocolClient('clipforge', process.execPath, [path.resolve(process.argv[1])]);
      }
    } else {
      app.setAsDefaultProtocolClient('clipforge');
    }
  } catch (err) {
    log('warn', 'app', 'Could not register clipforge:// protocol', err);
  }
}

function extractDeepLink(argv: string[]): string | null {
  return argv.find((arg) => /^clipforge:\/\//i.test(arg)) ?? null;
}

const gotLock = app.requestSingleInstanceLock();

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

let servicesReady = false;

function handleDeepLink(url: string): void {
  const selection = parseFontDeepLink(url);
  if (!selection) {
    log('warn', 'fonts', `Ignored unsupported deep link: ${url.slice(0, 200)}`);
    return;
  }
  fontLibrary.init();
  log('info', 'fonts', `Deep link font install: ${JSON.stringify(selection).slice(0, 240)}`);
  fontLibrary.installSelection(selection);
  broadcast('navigate', { page: 'settings' });
  if (servicesReady) {
    appToast('info', tr('toast.fontsQueued'), tr('toast.fontsQueuedBody'));
  }
}

function bootstrap(): void {
  app.on('second-instance', (_event, argv) => {
    const link = extractDeepLink(argv);
    if (link) handleDeepLink(link);
    showMainWindow();
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    const link = extractDeepLink([url]);
    if (link) handleDeepLink(link);
    showMainWindow();
  });

  registerDeepLinkProtocol();

  app.whenReady().then(() => {
    initPaths();
    initDb();
    applyInstallerPreferences();
    const settings = getSettings();
    log('info', 'app', `ClipForge ${app.getVersion()} starting (packaged=${app.isPackaged}, userData=${getPaths().userData})`);
    if (process.platform === 'win32' && app.isPackaged) {
      // Keep the AppUserModelID aligned with the installer shortcut for Windows notifications.
      app.setAppUserModelId('com.clipforge.app');
    }

    setupOsIntegration();

    deps.setCallbacks(
      (snap) => broadcast('deps:update', snap),
      (outcomes, cancelled) => {
        const failed = outcomes.filter((o) => !o.ok);
        broadcast('install:done', { ok: !cancelled && failed.length === 0 });
        if (!cancelled) {
          if (failed.length === 0) {
            appToast('success', tr('toast.installDone'), tr('toast.installDoneBody'));
          } else {
            appToast('warning', tr('toast.installFailed'), tr('toast.installFailedBody'));
          }
        }
        if (services.getState().status === 'running' || services.getState().status === 'error') {
          void services.refresh();
        }
      },
    );

    services.setCallback((state) => {
      broadcast('services:update', state);
    });

    fontLibrary.init();
    fontLibrary.setCallbacks(
      (snap) => broadcast('fonts:update', snap),
      (info) => {
        if (info.cancelled) {
          appToast('info', tr('toast.fontsCancelled'), tr('toast.fontsCancelledBody'));
        } else if (info.failed > 0) {
          appToast(
            'warning',
            tr('toast.fontsPartial'),
            tr('toast.fontsPartialBody', { completed: info.completed, failed: info.failed }),
          );
        } else if (info.completed > 0) {
          appToast('success', tr('toast.fontsInstalled'), tr('toast.fontsInstalledBody', { count: info.completed }));
        }
      },
    );

    registerIpcHandlers();
    registerMediaProtocol();

    const startHidden = process.argv.includes('--hidden');
    createMainWindow({ hidden: startHidden });
    createTray();
    servicesReady = true;
    const initialLink = extractDeepLink(process.argv);
    if (initialLink) {
      setTimeout(() => handleDeepLink(initialLink), 600);
    }

    queue.init();
    publishing.init();
    account.init();
    const initialAccountState = account.state();
    log(
      'info',
      'account',
      `Account system ${initialAccountState.configured ? 'configured' : 'not configured'} (signedIn=${initialAccountState.signedIn})`,
    );
    deps.refresh().catch((err) => log('warn', 'app', 'Dependency refresh failed', err));
    if (!settings.setupCompleted) {
      log('info', 'app', 'First launch: setup assistant not completed yet');
    }

    app.on('activate', () => {
      showMainWindow();
    });
  }).catch((err) => {
    log('error', 'app', 'Fatal startup error', err);
    dialog.showErrorBox('ClipForge', `Impossible de démarrer ClipForge :\n${err instanceof Error ? err.message : String(err)}`);
    app.quit();
  });

  app.on('window-all-closed', () => {
    // Keep ClipForge running in the tray so background processing can continue.
  });

  app.on('before-quit', (event) => {
    if (!isAppQuitting()) {
      if (queue.hasActiveWork()) {
        event.preventDefault();
        void requestQuit();
      } else {
        markQuitting();
      }
    }
  });

  app.on('will-quit', () => {
    try {
      publishing.shutdown();
      account.shutdown();
      killAllChildren();
      stopOllamaServer();
    } catch {
      // ignore
    }
  });

  process.on('uncaughtException', (err) => {
    log('error', 'app', 'Uncaught exception', err);
  });
  process.on('unhandledRejection', (reason) => {
    log('error', 'app', 'Unhandled rejection', reason);
  });
}

if (!gotLock) {
  app.quit();
} else {
  bootstrap();
}
