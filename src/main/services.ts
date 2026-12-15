import fs from 'node:fs';
import path from 'node:path';
import { translate, type TranslationKey } from '../shared/i18n';
import type { ServiceComponent, ServicesState } from '../shared/types';
import { getPaths } from './paths';
import { getSettings } from './settings';
import { log } from './logger';
import { runProcess, hwDetector } from './media-tools';
import { deps, isWhisperModelInstalled } from './deps';
import {
  ensureOllamaServer,
  isOllamaModelInstalled,
  listOllamaModels,
  stopOllamaServer,
} from './ollama-runtime';

function idle(): ServiceComponent {
  return { state: 'idle', detail: '' };
}

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

function initialState(): ServicesState {
  return {
    status: 'stopped',
    message: null,
    currentAction: null,
    ffmpeg: { state: 'idle', detail: '' },
    whisper: { state: 'idle', detail: '' },
    ollama: { state: 'idle', detail: '' },
    ytdlp: { state: 'idle', detail: '' },
    hwEncoder: null,
    updatedAt: Date.now(),
  };
}

export class ServicesManager {
  private state: ServicesState = initialState();
  private onUpdate: ((state: ServicesState) => void) | null = null;
  private starting: Promise<ServicesState> | null = null;

  setCallback(cb: (state: ServicesState) => void): void {
    this.onUpdate = cb;
  }

  getState(): ServicesState {
    return this.state;
  }

  private update(patch: Partial<ServicesState>, emit = true): void {
    this.state = { ...this.state, ...patch, updatedAt: Date.now() };
    if (emit) this.onUpdate?.(this.state);
  }

  async startAll(): Promise<ServicesState> {
    if (this.starting) return this.starting;
    this.starting = this.doStart().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private async doStart(): Promise<ServicesState> {
    const p = getPaths();
    const settings = getSettings();
    log('info', 'services', 'Starting services…');
    this.state = {
      ...initialState(),
      status: 'starting',
      currentAction: tr('services.action.ffmpeg'),
      ffmpeg: { state: 'starting', detail: tr('services.state.starting') },
      whisper: { state: 'idle', detail: tr('services.idle') },
      ollama: { state: 'idle', detail: tr('services.idle') },
      ytdlp: { state: 'idle', detail: tr('services.idle') },
      hwEncoder: this.state.hwEncoder,
    };
    this.update({});
    await deps.ensureVersions().catch(() => undefined);

    const fail = (message: string, patch: Partial<ServicesState>): ServicesState => {
      this.update({ status: 'error', message, currentAction: null, ...patch });
      log('warn', 'services', `Services error: ${message}`);
      return this.state;
    };

    // 1. FFmpeg
    const ffmpegOk = fs.existsSync(p.ffmpeg) && fs.existsSync(p.ffprobe);
    if (!ffmpegOk) {
      return fail(tr('err.noFfmpeg'), {
        ffmpeg: { state: 'error', detail: tr('services.ffmpegMissing') },
      });
    }
    const ffmpegVersion = deps.getVersion('ffmpeg');

    // 2. yt-dlp (non fatal)
    const ytdlpOk = fs.existsSync(p.ytdlp);
    const ytdlpComponent: ServiceComponent = ytdlpOk
      ? { state: 'ready', detail: tr('services.ready') }
      : { state: 'warning', detail: tr('services.ytdlpMissing') };
    this.update({ ytdlp: ytdlpComponent, currentAction: tr('services.action.whisper') });

    // 3. Python + Faster-Whisper
    const pythonOk = fs.existsSync(p.python);
    const site = path.join(p.pythonDir, 'Lib', 'site-packages');
    const libsPresent = fs.existsSync(path.join(site, 'faster_whisper'));
    if (!pythonOk || !libsPresent) {
      return fail(tr('err.noWhisper'), {
        ffmpeg: { state: 'ready', detail: ffmpegVersion ? `FFmpeg ${ffmpegVersion}` : 'FFmpeg' },
        whisper: { state: 'error', detail: tr('services.whisperMissing') },
      });
    }
    this.update({ whisper: { state: 'starting', detail: tr('services.state.starting') } });
    const importCheck = await runProcess({
      cmd: p.python,
      args: ['-u', '-c', 'import faster_whisper, cv2; print("CF_OK")'],
      timeoutMs: 120_000,
    });
    if (importCheck.code !== 0 || !importCheck.stdout.includes('CF_OK')) {
      const detail = (importCheck.stderr || importCheck.spawnError || '').trim().split(/\r?\n/).slice(-2).join(' ');
      log('warn', 'services', 'Whisper import check failed', detail);
      return fail(tr('err.noWhisper'), {
        ffmpeg: { state: 'ready', detail: ffmpegVersion ? `FFmpeg ${ffmpegVersion}` : 'FFmpeg' },
        whisper: { state: 'error', detail: `${tr('services.state.error')}: ${detail.slice(0, 160)}` },
      });
    }
    const modelOk = isWhisperModelInstalled(settings.whisperModel);
    if (!modelOk) {
      const msg = tr('err.noWhisperModel', { model: settings.whisperModel });
      return fail(msg, {
        ffmpeg: { state: 'ready', detail: ffmpegVersion ? `FFmpeg ${ffmpegVersion}` : 'FFmpeg' },
        whisper: { state: 'error', detail: tr('services.whisperModelMissing', { model: settings.whisperModel }) },
      });
    }
    const whisperVersion = deps.getVersion('whisper');
    const whisperComponent: ServiceComponent = {
      state: 'ready',
      detail: `Whisper ${settings.whisperModel}${whisperVersion ? ` · ${whisperVersion}` : ''}`,
    };
    this.update({ whisper: whisperComponent, currentAction: tr('services.action.ollama') });

    // 4. Ollama (optional, degraded mode if missing)
    let ollamaComponent: ServiceComponent = { state: 'warning', detail: tr('services.ollamaOptional') };
    if (settings.ollamaEnabled && fs.existsSync(p.ollama)) {
      this.update({ ollama: { state: 'starting', detail: tr('services.state.starting') } });
      let serverOk = false;
      try {
        serverOk = await ensureOllamaServer(settings.ollamaPort);
      } catch (err) {
        log('warn', 'services', 'Ollama start error', err);
      }
      if (!serverOk) {
        ollamaComponent = { state: 'warning', detail: tr('services.ollamaFailed') };
      } else {
        const installed = isOllamaModelInstalled(settings.ollamaModel) ||
          (await listOllamaModels(settings.ollamaPort)).includes(settings.ollamaModel);
        if (installed) {
          ollamaComponent = { state: 'ready', detail: `Ollama · ${settings.ollamaModel}` };
        } else {
          ollamaComponent = {
            state: 'warning',
            detail: tr('services.ollamaModelMissing', { model: settings.ollamaModel }),
          };
        }
      }
    } else if (!settings.ollamaEnabled) {
      ollamaComponent = { state: 'warning', detail: tr('services.fallbackHeuristic') };
    }
    this.update({ ollama: ollamaComponent, currentAction: tr('services.action.ready') });

    // 5. Hardware encoder detection
    let hwEncoder: string | null = null;
    try {
      const hw = await hwDetector.resolve(settings.hwAccel);
      hwEncoder = hw.name;
    } catch (err) {
      log('warn', 'services', 'Hardware detection failed', err);
    }

    this.update({
      status: 'running',
      message: null,
      currentAction: null,
      ffmpeg: {
        state: 'ready',
        detail: `${ffmpegVersion ? `FFmpeg ${ffmpegVersion}` : 'FFmpeg'}${hwEncoder ? ` · ${hwEncoder}` : ''}`,
      },
      whisper: whisperComponent,
      ollama: ollamaComponent,
      ytdlp: ytdlpComponent,
      hwEncoder,
    });
    log('info', 'services', `Services operational (hw: ${hwEncoder ?? 'unknown'})`);
    return this.state;
  }

  async ensureOperational(): Promise<void> {
    if (this.state.status === 'running') return;
    const state = await this.startAll();
    if (state.status !== 'running') {
      throw new Error(state.message ?? tr('err.servicesNotRunning'));
    }
  }

  async refresh(): Promise<ServicesState> {
    if (this.starting) return this.starting;
    if (this.state.status === 'stopped') return this.state;
    return this.startAll();
  }

  stopAll(): ServicesState {
    stopOllamaServer();
    this.state = initialState();
    this.update({});
    log('info', 'services', 'Services stopped');
    return this.state;
  }

  async detectHw(force = false): Promise<string> {
    await hwDetector.detect(force);
    const settings = getSettings();
    const hw = await hwDetector.resolve(settings.hwAccel);
    if (this.state.status === 'running') {
      const detail = `${deps.getVersion('ffmpeg') ? `FFmpeg ${deps.getVersion('ffmpeg')}` : 'FFmpeg'} · ${hw.name}`;
      this.update({ hwEncoder: hw.name, ffmpeg: { state: 'ready', detail } });
    }
    return hw.name;
  }
}

export const services = new ServicesManager();
