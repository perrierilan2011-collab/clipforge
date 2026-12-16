import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import {
  OLLAMA_MODELS,
  WHISPER_MODELS,
  formatBytes,
  type OllamaModelDef,
  type WhisperModelDef,
} from '../shared/catalog';
import { translate } from '../shared/i18n';
import type {
  DepId,
  DepStatus,
  DepsSnapshot,
  InstallTask,
  Locale,
  ModelInfo,
  WhisperModelId,
} from '../shared/types';
import { getPaths, ensureDir } from './paths';
import { log } from './logger';
import { downloadFile, fetchJson, isAbortError } from './download';
import { runProcess } from './media-tools';
import { getSettings } from './settings';
import { deleteOllamaModel, ensureOllamaServer, isOllamaModelInstalled, ollamaBaseUrl, pullOllamaModel } from './ollama-runtime';

export const FFMPEG_URL = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip';
export const YTDLP_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
export const PYTHON_URL = 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip';
export const GET_PIP_URL = 'https://bootstrap.pypa.io/get-pip.py';
export const OLLAMA_URL = 'https://github.com/ollama/ollama/releases/latest/download/ollama-windows-amd64.zip';
export const YUNET_URL =
  'https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx';

const COMPONENTS: { id: DepId; required: boolean }[] = [
  { id: 'ffmpeg', required: true },
  { id: 'ytdlp', required: true },
  { id: 'python', required: true },
  { id: 'whisper', required: true },
  { id: 'ollama', required: false },
];

export function parseDepKey(key: string): { type: 'component'; id: DepId } | { type: 'whisperModel'; id: WhisperModelId } | { type: 'ollamaModel'; id: string } | null {
  if (COMPONENTS.some((c) => c.id === key)) return { type: 'component', id: key as DepId };
  if (key.startsWith('whisperModel:')) {
    const id = key.slice('whisperModel:'.length);
    if (WHISPER_MODELS.some((m) => m.id === id)) return { type: 'whisperModel', id: id as WhisperModelId };
  }
  if (key.startsWith('ollamaModel:')) {
    const id = key.slice('ollamaModel:'.length);
    if (id) return { type: 'ollamaModel', id };
  }
  return null;
}

export function requiredKeysFor(settings: { whisperModel: WhisperModelId; ollamaPort: number; ollamaModel: string; ollamaEnabled: boolean }, includeOptional: boolean): string[] {
  const keys = ['ffmpeg', 'ytdlp', 'python', 'whisper', `whisperModel:${settings.whisperModel}`];
  if (includeOptional && settings.ollamaEnabled) {
    keys.push('ollama', `ollamaModel:${settings.ollamaModel}`);
  }
  return keys;
}

function isReadyById(id: DepId): boolean {
  const p = getPaths();
  switch (id) {
    case 'ffmpeg':
      return fs.existsSync(p.ffmpeg) && fs.existsSync(p.ffprobe);
    case 'ytdlp':
      return fs.existsSync(p.ytdlp);
    case 'python':
      return fs.existsSync(p.python);
    case 'whisper': {
      const sp = path.join(p.pythonDir, 'Lib', 'site-packages');
      return fs.existsSync(path.join(sp, 'faster_whisper')) && fs.existsSync(path.join(sp, 'cv2'));
    }
    case 'ollama':
      return fs.existsSync(p.ollama);
  }
}

export function isWhisperModelInstalled(id: WhisperModelId): boolean {
  const dir = path.join(getPaths().whisperModels, id);
  return (
    fs.existsSync(path.join(dir, 'model.bin')) &&
    fs.existsSync(path.join(dir, 'config.json')) &&
    (fs.existsSync(path.join(dir, 'tokenizer.json')) || fs.existsSync(path.join(dir, 'vocabulary.txt')))
  );
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop()!;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else out.push(full);
    }
  }
  return out;
}

async function extractZip(zipFile: string, dest: string, signal?: AbortSignal): Promise<void> {
  ensureDir(dest);
  // Windows 11 ships bsdtar which handles zip archives natively and streams them.
  const res = await runProcess({
    cmd: 'tar',
    args: ['-xf', zipFile, '-C', dest],
    signal,
    timeoutMs: 20 * 60 * 1000,
  });
  if (res.aborted) throw new Error('ABORTED');
  if (res.code !== 0 || res.spawnError) {
    log('warn', 'deps', 'tar extraction failed, falling back to adm-zip', res.stderr || res.spawnError);
    const zip = new AdmZip(zipFile);
    zip.extractAllTo(dest, true);
  }
}

function copyDirRecursive(src: string, dest: string): void {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(from, to);
    else fs.copyFileSync(from, to);
  }
}

export interface InstallOutcome {
  key: string;
  ok: boolean;
  error?: string;
}

export class DependencyManager {
  private installQueue: InstallTask[] = [];
  private installing = false;
  private cancelRequested = false;
  private currentAbort: AbortController | null = null;
  private onUpdate: ((snap: DepsSnapshot) => void) | null = null;
  private onFinished: ((outcomes: InstallOutcome[], cancelled: boolean) => void) | null = null;
  private emitTimer: NodeJS.Timeout | null = null;
  private versions: Partial<Record<DepId, string | null>> = {};
  private versionsLoaded = false;
  private refreshPromise: Promise<void> | null = null;

  setCallbacks(onUpdate: (snap: DepsSnapshot) => void, onFinished: (outcomes: InstallOutcome[], cancelled: boolean) => void): void {
    this.onUpdate = onUpdate;
    this.onFinished = onFinished;
  }

  private t(key: Parameters<typeof translate>[1], vars?: Record<string, string | number>): string {
    return translate(getSettings().language, key, vars);
  }

  labelFor(key: string): string {
    const parsed = parseDepKey(key);
    if (!parsed) return key;
    if (parsed.type === 'component') return this.t(`dep.${parsed.id}` as any);
    if (parsed.type === 'whisperModel') {
      const m = WHISPER_MODELS.find((x) => x.id === parsed.id);
      return `${this.t('dep.whisperModel')} · ${m?.label ?? parsed.id}`;
    }
    const om = OLLAMA_MODELS.find((x) => x.id === parsed.id);
    return `${this.t('dep.ollamaModel')} · ${om?.label ?? parsed.id}`;
  }

  private buildComponents(): DepStatus[] {
    const out: DepStatus[] = [];
    for (const c of COMPONENTS) {
      const ready = isReadyById(c.id);
      out.push({
        id: c.id,
        status: ready ? 'ready' : 'missing',
        version: ready ? this.versions[c.id] ?? null : null,
        detail: null,
        error: null,
        required: c.required,
      });
    }
    return out;
  }

  snapshot(): DepsSnapshot {
    const whisperModels: ModelInfo[] = WHISPER_MODELS.map((m) => ({
      id: m.id,
      label: m.label,
      sizeBytes: m.sizeBytes,
      installed: isWhisperModelInstalled(m.id),
      description: m.descKey,
      recommended: m.recommended,
    }));
    const ollamaModels: ModelInfo[] = OLLAMA_MODELS.map((m) => ({
      id: m.id,
      label: m.label,
      sizeBytes: m.sizeBytes,
      installed: isOllamaModelInstalled(m.id),
      description: m.descKey,
      recommended: m.recommended,
    }));
    return {
      components: this.buildComponents(),
      whisperModels,
      ollamaModels,
      installQueue: this.installQueue.map((task) => ({ ...task })),
      installing: this.installing,
    };
  }

  emit(immediate = false): void {
    if (!this.onUpdate) return;
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer);
        this.emitTimer = null;
      }
      this.onUpdate(this.snapshot());
      return;
    }
    if (this.emitTimer) return;
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null;
      this.onUpdate?.(this.snapshot());
    }, 200);
  }

  getVersion(id: DepId): string | null {
    return this.versions[id] ?? null;
  }

  async ensureVersions(): Promise<void> {
    await this.loadVersions(false);
  }

  private async loadVersions(force = false): Promise<void> {
    if (this.versionsLoaded && !force) return;
    this.versionsLoaded = true;
    const p = getPaths();
    const fetchVersion = async (id: DepId, cmd: string, args: string[], parser: (out: string) => string | null) => {
      if (!isReadyById(id)) {
        this.versions[id] = null;
        return;
      }
      if (!force && this.versions[id]) return;
      try {
        const res = await runProcess({ cmd, args, timeoutMs: 12_000 });
        const text = `${res.stdout}\n${res.stderr}`;
        this.versions[id] = res.code === 0 ? parser(text) : null;
      } catch {
        this.versions[id] = null;
      }
    };
    await Promise.all([
      fetchVersion('ffmpeg', p.ffmpeg, ['-hide_banner', '-version'], (t) => {
        const m = /ffmpeg version (\S+)/i.exec(t);
        return m ? m[1].split('-')[0] : null;
      }),
      fetchVersion('ytdlp', p.ytdlp, ['--version'], (t) => t.trim().split(/\r?\n/)[0] || null),
      fetchVersion('python', p.python, ['--version'], (t) => t.trim().split(/\r?\n/)[0] || null),
      fetchVersion('ollama', p.ollama, ['--version'], (t) => {
        const m = /(?:ollama|client) version is (\S+)/i.exec(t);
        return m ? m[1] : null;
      }),
    ]);
    // Whisper libs version from dist-info folders
    try {
      const sp = path.join(p.pythonDir, 'Lib', 'site-packages');
      if (fs.existsSync(sp)) {
        const dirs = fs.readdirSync(sp);
        const fw = dirs.find((d) => d.startsWith('faster_whisper-') && d.endsWith('.dist-info'));
        const cv = dirs.find((d) => d.startsWith('opencv_python_headless-') && d.endsWith('.dist-info'));
        if (fw) {
          const fwv = fw.split('-')[1];
          const cvv = cv ? cv.split('-')[1] : null;
          this.versions.whisper = cvv ? `faster-whisper ${fwv} · OpenCV ${cvv}` : `faster-whisper ${fwv}`;
        } else this.versions.whisper = null;
      } else this.versions.whisper = null;
    } catch {
      this.versions.whisper = null;
    }
  }

  async refresh(forceVersions = false): Promise<void> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      await this.loadVersions(forceVersions);
      this.emit(true);
    })();
    try {
      await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  /* ---------------- Installation queue ---------------- */

  async install(keys: string[]): Promise<void> {
    const valid: string[] = [];
    for (const key of keys) {
      if (!parseDepKey(key)) continue;
      if (!valid.includes(key)) valid.push(key);
    }
    if (!valid.length) return;
    if (!this.installing) {
      this.cancelRequested = false;
      this.installQueue = valid.map((key) => ({
        key,
        label: this.labelFor(key),
        status: 'pending',
        progress: 0,
        progressLabel: null,
        error: null,
      }));
      this.installing = true;
      this.emit(true);
      void this.runQueue();
    } else {
      for (const key of valid) {
        if (this.installQueue.some((t) => t.key === key && (t.status === 'pending' || t.status === 'running'))) continue;
        this.installQueue.push({
          key,
          label: this.labelFor(key),
          status: 'pending',
          progress: 0,
          progressLabel: null,
          error: null,
        });
      }
      this.emit(true);
    }
  }

  cancel(): void {
    if (!this.installing) return;
    this.cancelRequested = true;
    this.currentAbort?.abort();
  }

  private async runQueue(): Promise<void> {
    const outcomes: InstallOutcome[] = [];
    try {
      for (;;) {
        if (this.cancelRequested) break;
        const task = this.installQueue.find((t) => t.status === 'pending');
        if (!task) break;
        task.status = 'running';
        task.progress = 0;
        task.progressLabel = this.t('install.downloading');
        this.currentAbort = new AbortController();
        this.emit(true);
        try {
          await this.installKey(task.key, task, this.currentAbort.signal);
          if (this.cancelRequested) throw new DOMException('Aborted', 'AbortError');
          task.status = 'done';
          task.progress = 100;
          task.progressLabel = null;
          outcomes.push({ key: task.key, ok: true });
        } catch (err) {
          if (this.cancelRequested || isAbortError(err)) {
            task.status = 'cancelled';
            task.error = this.t('install.cancelled');
            task.progressLabel = null;
          } else {
            const message = err instanceof Error ? err.message : String(err);
            task.status = 'error';
            task.error = message;
            task.progressLabel = null;
            outcomes.push({ key: task.key, ok: false, error: message });
            log('error', 'deps', `Install failed for ${task.key}`, err);
          }
        }
        this.currentAbort = null;
        this.emit(true);
      }
      if (this.cancelRequested) {
        for (const t of this.installQueue) {
          if (t.status === 'pending' || t.status === 'running') {
            t.status = 'cancelled';
            t.error = this.t('install.cancelled');
            t.progressLabel = null;
          }
        }
      }
    } finally {
      this.installing = false;
      this.currentAbort = null;
      const cancelled = this.cancelRequested;
      this.cancelRequested = false;
      this.versionsLoaded = false;
      await this.loadVersions(true).catch(() => undefined);
      this.emit(true);
      this.onFinished?.(outcomes, cancelled);
    }
  }

  private async installKey(key: string, task: InstallTask, signal: AbortSignal): Promise<void> {
    const parsed = parseDepKey(key);
    if (!parsed) throw new Error(`Unknown component: ${key}`);
    if (parsed.type === 'component') {
      switch (parsed.id) {
        case 'ffmpeg':
          await this.installFfmpeg(task, signal);
          break;
        case 'ytdlp':
          await this.installYtdlp(task, signal);
          break;
        case 'python':
          await this.installPython(task, signal);
          break;
        case 'whisper':
          await this.installWhisper(task, signal);
          break;
        case 'ollama':
          await this.installOllama(task, signal);
          break;
      }
    } else if (parsed.type === 'whisperModel') {
      await this.installWhisperModel(parsed.id, task, signal);
    } else {
      await this.installOllamaModel(parsed.id, task, signal);
    }
  }

  private progress(task: InstallTask, progress: number, label?: string): void {
    task.progress = Math.max(-1, Math.min(100, progress));
    if (label !== undefined) task.progressLabel = label;
    this.emit(false);
  }

  private downloadProgress(task: InstallTask, start: number, end: number, prefix?: string) {
    return (p: { downloaded: number; total: number | null; percent: number | null }) => {
      const pct = p.percent ?? null;
      const value = pct === null ? -1 : start + ((end - start) * pct) / 100;
      const base = this.t('install.downloading');
      const details = p.total
        ? `${formatBytes(p.downloaded, getSettings().language)} / ${formatBytes(p.total, getSettings().language)}`
        : formatBytes(p.downloaded, getSettings().language);
      this.progress(task, value, `${prefix ? `${prefix} · ` : ''}${base} ${pct !== null ? `${Math.round(pct)}% · ` : ''}${details}`);
    };
  }

  /* ---------------- FFmpeg ---------------- */

  private async installFfmpeg(task: InstallTask, signal: AbortSignal): Promise<void> {
    const p = getPaths();
    const tmpRoot = path.join(p.tmp, `ffmpeg-${Date.now()}`);
    const zipFile = path.join(tmpRoot, 'ffmpeg.zip');
    const extractDir = path.join(tmpRoot, 'extracted');
    try {
      ensureDir(tmpRoot);
      await downloadFile(FFMPEG_URL, zipFile, {
        signal,
        onProgress: this.downloadProgress(task, 0, 78),
      });
      this.progress(task, 80, this.t('install.extracting'));
      await extractZip(zipFile, extractDir, signal);
      this.progress(task, 92, this.t('install.extracting'));
      const files = walkFiles(extractDir);
      const ffmpegSrc = files.find((f) => f.toLowerCase().endsWith('ffmpeg.exe'));
      const ffprobeSrc = files.find((f) => f.toLowerCase().endsWith('ffprobe.exe'));
      if (!ffmpegSrc || !ffprobeSrc) throw new Error('ffmpeg.exe / ffprobe.exe not found in archive');
      const binDir = path.join(p.ffmpegDir, 'bin');
      ensureDir(binDir);
      fs.copyFileSync(ffmpegSrc, p.ffmpeg);
      fs.copyFileSync(ffprobeSrc, p.ffprobe);
      this.progress(task, 98, this.t('install.verify'));
      const res = await runProcess({ cmd: p.ffmpeg, args: ['-hide_banner', '-version'], signal, timeoutMs: 15_000 });
      if (res.code !== 0) throw new Error('FFmpeg verification failed');
      this.progress(task, 100);
    } finally {
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  /* ---------------- yt-dlp ---------------- */

  private async installYtdlp(task: InstallTask, signal: AbortSignal): Promise<void> {
    const p = getPaths();
    ensureDir(p.ytdlpDir);
    await downloadFile(YTDLP_URL, p.ytdlp, {
      signal,
      onProgress: this.downloadProgress(task, 0, 92),
    });
    this.progress(task, 96, this.t('install.verify'));
    const res = await runProcess({ cmd: p.ytdlp, args: ['--version'], signal, timeoutMs: 20_000 });
    if (res.code !== 0) throw new Error('yt-dlp verification failed');
    this.progress(task, 100);
  }

  /* ---------------- Python ---------------- */

  private async installPython(task: InstallTask, signal: AbortSignal): Promise<void> {
    const p = getPaths();
    const tmpRoot = path.join(p.tmp, `python-${Date.now()}`);
    const zipFile = path.join(tmpRoot, 'python.zip');
    const extractDir = path.join(tmpRoot, 'extracted');
    try {
      ensureDir(tmpRoot);
      await downloadFile(PYTHON_URL, zipFile, {
        signal,
        onProgress: this.downloadProgress(task, 0, 45),
      });
      this.progress(task, 48, this.t('install.extracting'));
      await extractZip(zipFile, extractDir, signal);
      this.progress(task, 55, this.t('install.configuring'));
      // Replace runtime/python with fresh files (preserve nothing if interpreter was missing/corrupt)
      const siteBackup = path.join(tmpRoot, 'site-packages-backup');
      const siteDir = path.join(p.pythonDir, 'Lib', 'site-packages');
      let hadSite = false;
      if (fs.existsSync(siteDir)) {
        try {
          fs.renameSync(siteDir, siteBackup);
          hadSite = true;
        } catch {
          hadSite = false;
        }
      }
      try {
        if (fs.existsSync(p.pythonDir)) {
          for (const entry of fs.readdirSync(p.pythonDir)) {
            if (entry === 'Lib') continue;
            fs.rmSync(path.join(p.pythonDir, entry), { recursive: true, force: true });
          }
        }
        copyDirRecursive(extractDir, p.pythonDir);
        ensureDir(siteDir);
        if (hadSite && fs.existsSync(siteBackup)) {
          // restore packages not overwritten by the interpreter files
          copyDirRecursive(siteBackup, siteDir);
        }
      } finally {
        // cleanup backup later with tmpRoot
      }
      // Enable site-packages in the embeddable distribution
      const pthFile = fs.readdirSync(p.pythonDir).find((f) => /^python\d+\._pth$/i.test(f));
      if (!pthFile) throw new Error('Python ._pth file not found');
      const pthPath = path.join(p.pythonDir, pthFile);
      const lines = fs
        .readFileSync(pthPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => (l.trim() === '#import site' ? 'import site' : l));
      if (!lines.some((l) => l.trim() === 'import site')) lines.push('import site');
      if (!lines.some((l) => l.toLowerCase().includes('lib\\site-packages') || l.toLowerCase().includes('lib/site-packages'))) {
        lines.push('Lib\\site-packages');
      }
      fs.writeFileSync(pthPath, lines.join('\r\n'), 'utf8');
      this.progress(task, 65, this.t('install.configuring'));
      const getPip = path.join(p.pythonDir, 'get-pip.py');
      await downloadFile(GET_PIP_URL, getPip, { signal });
      const pipRes = await runProcess({
        cmd: p.python,
        args: ['-u', getPip, '--no-warn-script-location', '--disable-pip-version-check', '--no-input'],
        cwd: p.pythonDir,
        signal,
        timeoutMs: 10 * 60 * 1000,
      });
      try {
        fs.rmSync(getPip, { force: true });
      } catch {
        // ignore
      }
      if (pipRes.aborted) throw new Error('ABORTED');
      if (pipRes.code !== 0) {
        throw new Error(`pip bootstrap failed: ${(pipRes.stderr || pipRes.stdout).trim().split('\n').slice(-3).join(' ')}`);
      }
      this.progress(task, 95, this.t('install.verify'));
      const ver = await runProcess({ cmd: p.python, args: ['-m', 'pip', '--version'], signal, timeoutMs: 30_000 });
      if (ver.code !== 0) throw new Error('pip is not available after bootstrap');
      this.progress(task, 100);
    } finally {
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  /* ---------------- Faster-Whisper + OpenCV ---------------- */

  private async installWhisper(task: InstallTask, signal: AbortSignal): Promise<void> {
    const p = getPaths();
    if (!fs.existsSync(p.python)) {
      this.progress(task, 0, this.t('install.configuring'));
      await this.installPython(task, signal);
    }
    this.progress(task, -1, this.t('install.pythonLibs'));
    let stage = 0;
    let lastLine = '';
    const res = await runProcess({
      cmd: p.python,
      args: [
        '-u',
        '-m',
        'pip',
        'install',
        '--no-warn-script-location',
        '--disable-pip-version-check',
        '--no-input',
        'faster-whisper',
        // faster-whisper 1.2.1 passes the removed `metadata_errors` kwarg to
        // PyAV 19, so keep the last compatible major until upstream releases
        // the fix. pip will downgrade an existing av 19 automatically.
        'av<19',
        'opencv-python-headless',
      ],
      cwd: p.pythonDir,
      signal,
      timeoutMs: 30 * 60 * 1000,
      onStdoutLine: (line) => {
        const trimmed = line.trim();
        if (trimmed) lastLine = trimmed.slice(0, 180);
        if (/^Installing collected packages/i.test(trimmed) && stage < 1) {
          stage = 1;
          this.progress(task, 80, this.t('install.pythonLibs'));
        }
        this.emit(false);
      },
      onStderrLine: (line) => {
        const trimmed = line.replace(/\s+/g, ' ').trim();
        if (!trimmed) return;
        lastLine = trimmed.slice(-180);
        if (/^Collecting |^Downloading |^Using cached |^Building wheels/i.test(trimmed)) {
          this.progress(task, -1, trimmed.slice(0, 140));
        } else if (/^Installing collected packages/i.test(trimmed)) {
          stage = 1;
          this.progress(task, 82, this.t('install.pythonLibs'));
        } else if (/^Successfully installed/i.test(trimmed)) {
          this.progress(task, 95, this.t('install.verify'));
        }
      },
    });
    if (res.aborted) throw new Error('ABORTED');
    if (res.code !== 0) {
      const tail = (res.stderr || res.stdout || lastLine).trim().split(/\r?\n/).slice(-3).join(' ');
      throw new Error(`pip install failed: ${tail.slice(0, 500)}`);
    }
    // Optional YuNet face detection model (falls back to Haar cascade if missing)
    try {
      this.progress(task, 97, this.t('install.verify'));
      if (!fs.existsSync(p.yunetModel)) {
        await downloadFile(YUNET_URL, p.yunetModel, { signal, retries: 0 });
      }
    } catch (err) {
      if (signal.aborted) throw err;
      log('warn', 'deps', 'YuNet model download failed (Haar cascade fallback will be used)', err);
    }
    this.progress(task, 99, this.t('install.verify'));
    const verifyScript = [
      'import os, tempfile, wave',
      'import av, cv2, faster_whisper',
      'from faster_whisper.audio import decode_audio',
      'wav = os.path.join(tempfile.gettempdir(), "clipforge-verify.wav")',
      'w = wave.open(wav, "wb")',
      'w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)',
      'w.writeframes(b"\\x00\\x00" * 1600); w.close()',
      'try:',
      '    samples = decode_audio(wav)',
      'finally:',
      '    try: os.remove(wav)',
      '    except OSError: pass',
      'print("OK", av.__version__, samples.shape[0])',
    ].join('\n');
    const test = await runProcess({
      cmd: p.python,
      args: ['-c', verifyScript],
      signal,
      timeoutMs: 90_000,
    });
    if (test.code !== 0 || !test.stdout.includes('OK')) {
      throw new Error(`Python libraries verification failed: ${(test.stderr || test.stdout).trim().slice(-300)}`);
    }
    this.progress(task, 100);
  }

  /* ---------------- Ollama ---------------- */

  private async installOllama(task: InstallTask, signal: AbortSignal): Promise<void> {
    const p = getPaths();
    const tmpRoot = path.join(p.tmp, `ollama-${Date.now()}`);
    const zipFile = path.join(tmpRoot, 'ollama.zip');
    const extractDir = path.join(tmpRoot, 'extracted');
    try {
      ensureDir(tmpRoot);
      await downloadFile(OLLAMA_URL, zipFile, {
        signal,
        retries: 1,
        onProgress: this.downloadProgress(task, 0, 82),
      });
      this.progress(task, 83, this.t('install.extracting'));
      await extractZip(zipFile, extractDir, signal);
      this.progress(task, 92, this.t('install.extracting'));
      const files = walkFiles(extractDir);
      const exeSrc = files.find((f) => path.basename(f).toLowerCase() === 'ollama.exe');
      if (!exeSrc) throw new Error('ollama.exe not found in archive');
      const root = path.dirname(exeSrc);
      ensureDir(p.ollamaDir);
      // Remove previous runtime files except keep nothing stale
      for (const entry of fs.readdirSync(p.ollamaDir)) {
        fs.rmSync(path.join(p.ollamaDir, entry), { recursive: true, force: true });
      }
      for (const entry of fs.readdirSync(root)) {
        const from = path.join(root, entry);
        const to = path.join(p.ollamaDir, entry);
        try {
          fs.renameSync(from, to);
        } catch {
          copyDirRecursive(from, to);
        }
      }
      this.progress(task, 97, this.t('install.verify'));
      if (!fs.existsSync(p.ollama)) throw new Error('ollama.exe was not installed');
      const res = await runProcess({ cmd: p.ollama, args: ['--version'], signal, timeoutMs: 30_000 });
      if (res.code !== 0) throw new Error('Ollama verification failed');
      // Remove the downloaded archive right away to save disk space
      fs.rmSync(zipFile, { force: true });
      this.progress(task, 100);
    } finally {
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  /* ---------------- Whisper models ---------------- */

  private async installWhisperModel(id: WhisperModelId, task: InstallTask, signal: AbortSignal): Promise<void> {
    const model = WHISPER_MODELS.find((m) => m.id === id);
    if (!model) throw new Error(`Unknown Whisper model: ${id}`);
    const p = getPaths();
    const dest = path.join(p.whisperModels, id);
    const tmpDir = path.join(p.tmp, `whisper-${id}-${Date.now()}`);
    ensureDir(tmpDir);
    ensureDir(p.whisperModels);
    interface RemoteFile {
      rfilename: string;
      size?: number;
    }
    let files: RemoteFile[] = [];
    try {
      const info = await fetchJson<{ siblings?: RemoteFile[] }>(
        `https://huggingface.co/api/models/${model.repo}?blobs=true`,
        { timeoutMs: 30_000, signal },
      );
      files = (info.siblings ?? []).filter(
        (f) => !/\.(md|png|jpg|jpeg|gif|gitattributes)$/i.test(f.rfilename) && !f.rfilename.startsWith('.'),
      );
    } catch (err) {
      if (signal.aborted) throw err;
      log('warn', 'deps', 'Hugging Face API listing failed, using static file list', err);
      files = [
        { rfilename: 'config.json' },
        { rfilename: 'model.bin' },
        { rfilename: 'tokenizer.json' },
        { rfilename: 'vocabulary.txt' },
      ];
    }
    if (!files.some((f) => f.rfilename === 'model.bin')) {
      files.push({ rfilename: 'model.bin' });
    }
    const knownTotal = files.reduce((sum, f) => sum + (f.size ?? 0), 0);
    const total = knownTotal > 0 ? knownTotal : model.sizeBytes;
    let doneBytes = 0;
    let lastPercent = 0;
    try {
      for (const file of files) {
        const fileDest = path.join(tmpDir, file.rfilename.split('/').pop()!);
        const known = file.size ?? 0;
        await downloadFile(
          `https://huggingface.co/${model.repo}/resolve/main/${file.rfilename}?download=true`,
          fileDest,
          {
            signal,
            retries: 1,
            onProgress: (pr) => {
              const overall = known
                ? (doneBytes + Math.min(pr.downloaded, known)) / total
                : Math.min(1, (doneBytes + pr.downloaded) / total);
              const percent = Math.min(99, overall * 100);
              if (percent >= lastPercent + 0.2 || pr.percent === 100) {
                lastPercent = percent;
                this.progress(
                  task,
                  percent,
                  `${this.t('install.modelFiles')} ${Math.round(percent)}% · ${formatBytes(
                    Math.min(total, doneBytes + pr.downloaded),
                    getSettings().language,
                  )} / ${formatBytes(total, getSettings().language)}`,
                );
              }
            },
          },
        );
        doneBytes += fs.statSync(fileDest).size;
        // Update total if our estimate was low
        if (doneBytes > total) {
          // keep percent below 99
          lastPercent = Math.min(99, (doneBytes / total) * 99);
        }
      }
      this.progress(task, 99, this.t('install.verify'));
      const hasModel = fs.existsSync(path.join(tmpDir, 'model.bin'));
      const hasConfig = fs.existsSync(path.join(tmpDir, 'config.json'));
      if (!hasModel || !hasConfig) throw new Error('Model files are incomplete');
      const old = `${dest}.old-${Date.now()}`;
      if (fs.existsSync(dest)) fs.renameSync(dest, old);
      fs.renameSync(tmpDir, dest);
      fs.rmSync(old, { recursive: true, force: true });
      this.progress(task, 100);
    } catch (err) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      throw err;
    }
  }

  /* ---------------- Ollama models ---------------- */

  /** Remove an installed model (Whisper or Ollama) from disk. */
  removeModel(key: string): DepsSnapshot {
    const parsed = parseDepKey(key);
    if (!parsed || parsed.type === 'component') throw new Error('Unknown model');
    const settings = getSettings();
    if (parsed.type === 'whisperModel') {
      if (settings.whisperModel === parsed.id) throw new Error(this.t('err.modelInUse'));
      const dir = path.join(getPaths().whisperModels, parsed.id);
      if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      log('info', 'deps', `Removed Whisper model ${parsed.id}`);
    } else {
      if (settings.ollamaModel === parsed.id) throw new Error(this.t('err.modelInUse'));
      deleteOllamaModel(parsed.id);
      log('info', 'deps', `Removed Ollama model ${parsed.id}`);
    }
    const snap = this.snapshot();
    this.emit(true);
    return snap;
  }

  private async installOllamaModel(name: string, task: InstallTask, signal: AbortSignal): Promise<void> {
    const p = getPaths();
    if (!fs.existsSync(p.ollama)) {
      this.progress(task, 0, this.t('install.configuring'));
      await this.installOllama(task, signal);
    }
    const settings = getSettings();
    this.progress(task, -1, this.t('install.startingServer'));
    const ok = await ensureOllamaServer(settings.ollamaPort, signal);
    if (!ok) throw new Error('Ollama server is not available');
    this.progress(task, 0, this.t('install.downloading'));
    let lastStatus = '';
    await pullOllamaModel(
      settings.ollamaPort,
      name,
      (pr) => {
        const statusText = pr.status || lastStatus;
        lastStatus = statusText;
        if (pr.percent !== null && pr.percent !== undefined && pr.total) {
          this.progress(
            task,
            pr.percent,
            `${statusText} · ${Math.round(pr.percent)}% · ${formatBytes(pr.completed ?? 0, getSettings().language)} / ${formatBytes(
              pr.total,
              getSettings().language,
            )}`,
          );
        } else {
          this.progress(task, -1, statusText);
        }
      },
      signal,
    );
    this.progress(task, 100);
  }
}

export const deps = new DependencyManager();

export function makeModelLabel(def: WhisperModelDef | OllamaModelDef, locale: Locale): string {
  return def.label;
}

export function ollamaHealthCheck(port: number): Promise<boolean> {
  return fetch(`${ollamaBaseUrl(port)}/api/tags`, { signal: AbortSignal.timeout(1500) })
    .then((r) => r.ok)
    .catch(() => false);
}

export { getSettings };
