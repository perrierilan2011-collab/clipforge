import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface AppPaths {
  userData: string;
  clipsDefault: string;
  runtime: string;
  models: string;
  whisperModels: string;
  ollamaModels: string;
  workspace: string;
  fonts: string;
  logs: string;
  tmp: string;
  thumbnails: string;
  cache: string;
  resources: string;
  pyScripts: string;
  icons: string;
  music: string;
  ffmpegDir: string;
  ffmpeg: string;
  ffprobe: string;
  ytdlpDir: string;
  ytdlp: string;
  pythonDir: string;
  python: string;
  ollamaDir: string;
  ollama: string;
  dbFile: string;
  trayIcon: string;
  appIcon: string;
  yunetModel: string;
}

let cached: AppPaths | null = null;

export function getPaths(): AppPaths {
  if (cached) return cached;
  const userData = app.getPath('userData');
  const resources = app.isPackaged
    ? process.resourcesPath
    : path.join(app.getAppPath(), 'resources');
  const runtime = path.join(userData, 'runtime');
  const models = path.join(userData, 'models');
  const p: AppPaths = {
    userData,
    clipsDefault: path.join(userData, 'clips'),
    runtime,
    models,
    whisperModels: path.join(models, 'whisper'),
    ollamaModels: path.join(models, 'ollama'),
    workspace: path.join(userData, 'workspace'),
    fonts: path.join(userData, 'fonts'),
    logs: path.join(userData, 'logs'),
    tmp: path.join(userData, 'tmp'),
    thumbnails: path.join(userData, 'thumbnails'),
    cache: path.join(userData, 'cache'),
    resources,
    pyScripts: app.isPackaged ? path.join(resources, 'python') : path.join(resources, 'python'),
    icons: path.join(resources, 'icons'),
    music: path.join(resources, 'music'),
    ffmpegDir: path.join(runtime, 'ffmpeg'),
    ffmpeg: path.join(runtime, 'ffmpeg', 'bin', 'ffmpeg.exe'),
    ffprobe: path.join(runtime, 'ffmpeg', 'bin', 'ffprobe.exe'),
    ytdlpDir: path.join(runtime, 'yt-dlp'),
    ytdlp: path.join(runtime, 'yt-dlp', 'yt-dlp.exe'),
    pythonDir: path.join(runtime, 'python'),
    python: path.join(runtime, 'python', 'python.exe'),
    ollamaDir: path.join(runtime, 'ollama'),
    ollama: path.join(runtime, 'ollama', 'ollama.exe'),
    dbFile: path.join(userData, 'clipforge.db'),
    trayIcon: path.join(resources, 'icons', 'tray.png'),
    appIcon: path.join(resources, 'icons', 'icon-256.png'),
    yunetModel: path.join(models, 'face_detection_yunet_2023mar.onnx'),
  };
  cached = p;
  return p;
}

export function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Copy bundled fonts into userData (external FFmpeg cannot read inside asar archives). */
function ensureFonts(p: AppPaths): void {
  ensureDir(p.fonts);
  const bundled = path.join(p.resources, 'fonts');
  try {
    if (!fs.existsSync(bundled)) return;
    for (const file of fs.readdirSync(bundled)) {
      if (!/\.(ttf|otf)$/i.test(file)) continue;
      const src = path.join(bundled, file);
      const dest = path.join(p.fonts, file);
      const srcStat = fs.statSync(src);
      const destStat = fs.existsSync(dest) ? fs.statSync(dest) : null;
      if (!destStat || destStat.size !== srcStat.size) {
        fs.copyFileSync(src, dest);
      }
    }
  } catch (err) {
    // Fonts are non-essential for startup; log lazily to avoid import cycles.
    console.warn('Failed to copy fonts', err);
  }
}

export function initPaths(): AppPaths {
  const p = getPaths();
  for (const dir of [
    p.userData,
    p.runtime,
    p.models,
    p.whisperModels,
    p.ollamaModels,
    p.workspace,
    p.logs,
    p.tmp,
    p.thumbnails,
    p.cache,
    p.ffmpegDir,
    p.ytdlpDir,
    p.pythonDir,
    p.ollamaDir,
    p.clipsDefault,
  ]) {
    ensureDir(dir);
  }
  ensureFonts(p);
  return p;
}

export function isPathInside(parent: string, child: string): boolean {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function projectWorkspace(id: string): string {
  return path.join(getPaths().workspace, id);
}

export function toolsPresent(): {
  ffmpeg: boolean;
  ffprobe: boolean;
  ytdlp: boolean;
  python: boolean;
  ollama: boolean;
} {
  const p = getPaths();
  return {
    ffmpeg: fs.existsSync(p.ffmpeg),
    ffprobe: fs.existsSync(p.ffprobe),
    ytdlp: fs.existsSync(p.ytdlp),
    python: fs.existsSync(p.python),
    ollama: fs.existsSync(p.ollama),
  };
}
