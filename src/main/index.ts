import path from 'node:path';
import { app, dialog } from 'electron';
import { translate, type TranslationKey } from '../shared/i18n';
import { registerMediaScheme, registerMediaProtocol } from './protocol';
import { initPaths, getPaths } from './paths';
import { initDb } from './db';
import { getSettings } from './settings';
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

const gotLock = app.requestSingleInstanceLock();

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function bootstrap(): void {
  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(() => {
    initPaths();
    initDb();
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

    registerIpcHandlers();
    registerMediaProtocol();

    const startHidden = process.argv.includes('--hidden');
    createMainWindow({ hidden: startHidden });
    createTray();

    queue.init();
    publishing.init();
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
