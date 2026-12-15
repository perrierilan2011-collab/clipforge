import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { translate, type TranslationKey } from '../shared/i18n';
import type { GenerationParams, Project, SourceMeta, SourceValidation } from '../shared/types';
import { getPaths, ensureDir } from './paths';
import { getSettings } from './settings';
import { log } from './logger';
import { probeMedia, runProcess, extractThumbnail, type MediaInfo } from './media-tools';
import { downloadFile } from './download';

function tr(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(getSettings().language, key, vars);
}

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.mts', '.m2ts', '.wmv', '.flv', '.mpg', '.mpeg']);

export class SourceError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function incomingThumbPath(key: string): string {
  const dir = path.join(getPaths().thumbnails, 'incoming');
  ensureDir(dir);
  const hash = crypto.createHash('sha1').update(key).digest('hex').slice(0, 20);
  return path.join(dir, `${hash}.jpg`);
}

async function cacheRemoteThumbnail(url: string | undefined, key: string, signal?: AbortSignal): Promise<string | undefined> {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return undefined;
  const dest = incomingThumbPath(key);
  try {
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return dest;
    await downloadFile(url, dest, { signal, retries: 0 });
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return dest;
  } catch (err) {
    log('warn', 'source', 'Could not cache thumbnail', err);
    try {
      fs.rmSync(dest, { force: true });
    } catch {
      // ignore
    }
  }
  return undefined;
}

export function normalizeYoutubeUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!/^https?:$/i.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0];
    if (!id) return null;
    return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  }
  if (host !== 'youtube.com' && host !== 'music.youtube.com') return null;
  if (url.pathname === '/watch') {
    const v = url.searchParams.get('v');
    if (!v) return null;
    // Keep the video id only: never pass playlist / tracking parameters to yt-dlp.
    return `https://www.youtube.com/watch?v=${encodeURIComponent(v)}`;
  }
  const shorts = /^\/shorts\/([^/?#]+)/.exec(url.pathname);
  if (shorts) return `https://www.youtube.com/shorts/${encodeURIComponent(shorts[1])}`;
  const embed = /^\/embed\/([^/?#]+)/.exec(url.pathname);
  if (embed) return `https://www.youtube.com/watch?v=${encodeURIComponent(embed[1])}`;
  return null;
}

function ytdlpErrorToValidation(stderr: string): SourceValidation {
  const s = stderr.toLowerCase();
  if (s.includes('drm') || s.includes('premium') || s.includes('subscriber')) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.drm'), needsLocalFile: true };
  }
  if (s.includes('age') && (s.includes('confirm') || s.includes('sign in') || s.includes('authenticate'))) {
    return { ok: false, sourceType: 'youtube', error: tr('err.ytdlpAuth'), needsLocalFile: true };
  }
  if (s.includes('private video') || s.includes('private')) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.private'), needsLocalFile: true };
  }
  if (s.includes('live event') || s.includes('is live') || s.includes('live stream')) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.live') };
  }
  if (
    s.includes('requires authentication') ||
    s.includes('sign in') ||
    s.includes('login') ||
    s.includes('cookies') ||
    s.includes('members-only')
  ) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.login'), needsLocalFile: true };
  }
  if (s.includes('unavailable') || s.includes('removed') || s.includes('not available') || s.includes('does not exist')) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.unavailable'), needsLocalFile: true };
  }
  if (s.includes('enoent') || s.includes('yt-dlp.exe')) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.tool') };
  }
  return { ok: false, sourceType: 'youtube', error: tr('source.err.network'), needsLocalFile: true };
}

export async function validateYoutubeUrl(input: string, signal?: AbortSignal): Promise<SourceValidation> {
  const normalized = normalizeYoutubeUrl(input);
  if (!normalized) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.invalidUrl') };
  }
  const p = getPaths();
  if (!fs.existsSync(p.ytdlp)) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.tool'), sourceUrl: normalized, needsLocalFile: true };
  }
  log('info', 'source', `Validating URL ${normalized}`);
  const res = await runProcess({
    cmd: p.ytdlp,
    args: [
      '--no-playlist',
      '--no-warnings',
      '--skip-download',
      '--no-progress',
      '-J',
      normalized,
    ],
    signal,
    timeoutMs: 150_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  if (res.aborted) throw new Error('ABORTED');
  if (res.code !== 0 || res.spawnError) {
    log('warn', 'source', 'yt-dlp validation failed', (res.stderr || res.spawnError || '').slice(-800));
    const v = ytdlpErrorToValidation(res.stderr || res.spawnError || '');
    return { ...v, sourceUrl: normalized };
  }
  let data: any;
  try {
    data = JSON.parse(res.stdout);
  } catch {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.network'), sourceUrl: normalized };
  }
  if (data.is_live || ['is_live', 'is_upcoming', 'post_live'].includes(String(data.live_status ?? ''))) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.live'), sourceUrl: normalized };
  }
  const formats: any[] = Array.isArray(data.formats) ? data.formats : [];
  const hasDrm = !!data._has_drm || formats.some((f) => f?.has_drm);
  if (hasDrm) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.drm'), sourceUrl: normalized, needsLocalFile: true };
  }
  const availability = String(data.availability ?? 'public');
  if (['private', 'premium_only', 'subscriber_only', 'needs_auth', 'unavailable', 'needs_subscription'].includes(availability)) {
    const error =
      availability === 'private'
        ? tr('source.err.private')
        : availability === 'unavailable'
          ? tr('source.err.unavailable')
          : availability === 'needs_auth'
            ? tr('source.err.login')
            : tr('source.err.drm');
    return { ok: false, sourceType: 'youtube', error, sourceUrl: normalized, needsLocalFile: true };
  }
  const duration = Number(data.duration) || 0;
  if (duration > 0 && duration < 8) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.tooShort'), sourceUrl: normalized };
  }
  const hasAudio = formats.length
    ? formats.some((f) => f?.acodec && f.acodec !== 'none')
    : true;
  if (!hasAudio) {
    return { ok: false, sourceType: 'youtube', error: tr('source.err.noAudio'), sourceUrl: normalized };
  }
  const videoFormats = formats.filter((f) => f?.vcodec && f.vcodec !== 'none' && Number(f.height) > 0);
  videoFormats.sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0));
  const best = videoFormats[0];
  const thumbnailPath = await cacheRemoteThumbnail(data.thumbnail, `youtube:${normalized}`, signal);
  const meta: SourceMeta = {
    title: String(data.title ?? 'Vidéo YouTube').trim() || 'Vidéo YouTube',
    duration,
    uploader: data.uploader ? String(data.uploader) : undefined,
    thumbnailUrl: data.thumbnail ? String(data.thumbnail) : undefined,
    thumbnailPath,
    webpageUrl: normalized,
    width: best ? Number(best.width) || undefined : undefined,
    height: best ? Number(best.height) || undefined : undefined,
    fps: best?.fps ? Number(best.fps) : undefined,
    hasAudio: true,
    videoCodec: best?.vcodec ? String(best.vcodec) : undefined,
    sourceType: 'youtube',
    availability,
  };
  return { ok: true, sourceType: 'youtube', sourceUrl: normalized, meta };
}

function errorMessageForFile(err: unknown): SourceValidation {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('No video stream')) {
    return { ok: false, sourceType: 'file', error: tr('source.err.fileUnsupported') };
  }
  if (message === 'FFPROBE_MISSING') {
    return { ok: false, sourceType: 'file', error: tr('source.err.fileUnsupported') };
  }
  return { ok: false, sourceType: 'file', error: tr('source.err.fileUnsupported') };
}

export async function inspectLocalFile(filePath: string, signal?: AbortSignal): Promise<SourceValidation> {
  if (!filePath || !fs.existsSync(filePath)) {
    return { ok: false, sourceType: 'file', error: tr('source.err.fileMissing'), filePath };
  }
  const ext = path.extname(filePath).toLowerCase();
  if (!VIDEO_EXTENSIONS.has(ext)) {
    return { ok: false, sourceType: 'file', error: tr('source.err.fileUnsupported'), filePath };
  }
  let info: MediaInfo;
  try {
    info = await probeMedia(filePath, signal);
  } catch (err) {
    if (signal?.aborted) throw new Error('ABORTED');
    return errorMessageForFile(err);
  }
  if (!info.width || !info.height) {
    return { ok: false, sourceType: 'file', error: tr('source.err.fileUnsupported'), filePath };
  }
  if (info.duration > 0 && info.duration < 8) {
    return { ok: false, sourceType: 'file', error: tr('source.err.tooShort'), filePath };
  }
  if (!info.hasAudio) {
    return { ok: false, sourceType: 'file', error: tr('source.err.noAudio'), filePath };
  }
  const thumb = incomingThumbPath(filePath);
  try {
    if (!fs.existsSync(thumb)) {
      await extractThumbnail(filePath, thumb, Math.min(10, Math.max(0.5, info.duration * 0.1)), signal, 640);
    }
  } catch (err) {
    log('warn', 'source', 'Local thumbnail extraction failed', err);
  }
  const title = path
    .basename(filePath, path.extname(filePath))
    .replace(/[_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const meta: SourceMeta = {
    title: title || path.basename(filePath),
    duration: info.duration,
    width: info.width,
    height: info.height,
    fps: info.fps,
    hasAudio: info.hasAudio,
    videoCodec: info.videoCodec,
    fileSize: info.fileSize,
    sourceType: 'file',
    thumbnailPath: fs.existsSync(thumb) ? thumb : undefined,
  };
  return { ok: true, sourceType: 'file', filePath, meta };
}

/* ------------------------------------------------------------------ */
/* Download                                                            */
/* ------------------------------------------------------------------ */

function formatSelectorForQuality(quality: GenerationParams['quality']): string {
  const maxHeight = quality === '720p' ? 720 : quality === '1080p' ? 1080 : null;
  if (maxHeight) {
    return [
      `bv*[height<=${maxHeight}][ext=mp4]+ba[ext=m4a]`,
      `b[height<=${maxHeight}][ext=mp4]`,
      `bv*[height<=${maxHeight}]+ba`,
      `b[height<=${maxHeight}]`,
      `bv*+ba/b`,
    ].join('/');
  }
  return 'bv*+ba/b';
}

export interface DownloadResult {
  filePath: string;
  info: MediaInfo;
}

export async function downloadYoutubeSource(opts: {
  project: Project;
  params: GenerationParams;
  signal?: AbortSignal;
  onProgress?: (percent: number, label?: string) => void;
}): Promise<DownloadResult> {
  const p = getPaths();
  if (!fs.existsSync(p.ytdlp)) throw new SourceError('NO_YTDLP', tr('err.noYtdlp'));
  const workspace = opts.project.workspaceDir;
  ensureDir(workspace);
  const existing = fs
    .readdirSync(workspace)
    .filter((f) => /^source\.(mp4|mkv|webm|mov)$/i.test(f) && !f.endsWith('.part'))
    .map((f) => path.join(workspace, f))
    .sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
  if (existing) {
    try {
      const info = await probeMedia(existing, opts.signal);
      return { filePath: existing, info };
    } catch {
      // Redownload below
    }
  }
  for (const file of fs.readdirSync(workspace)) {
    if (/^source\..*\.part$/i.test(file) || file.endsWith('.part')) {
      try {
        fs.rmSync(path.join(workspace, file), { force: true });
      } catch {
        // ignore
      }
    }
  }
  const url = opts.project.sourceUrl;
  if (!url) throw new SourceError('NO_SOURCE', tr('err.noSource'));
  log('info', 'source', `Downloading ${url}`);
  let lastPercent = -1;
  const args = [
    '--no-playlist',
    '--no-warnings',
    '--newline',
    '--progress',
    '--progress-template',
    'download:CFPROG %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s',
    '--merge-output-format',
    'mp4',
    '--ffmpeg-location',
    path.dirname(p.ffmpeg),
    '-f',
    formatSelectorForQuality(opts.params.quality),
    '-o',
    path.join(workspace, 'source.%(ext)s'),
    url,
  ];
  const res = await runProcess({
    cmd: p.ytdlp,
    args,
    cwd: workspace,
    signal: opts.signal,
    maxBuffer: 2 * 1024 * 1024,
    onStdoutLine: (line) => {
      const m = /^CFPROG\s+(\d+)\s+(\S+)\s+(\S+)/.exec(line.trim());
      if (m) {
        const downloaded = Number(m[1]);
        const totalRaw = m[2] !== 'NA' && m[2] !== 'None' ? Number(m[2]) : Number(m[3]);
        if (Number.isFinite(totalRaw) && totalRaw > 0) {
          const percent = Math.min(99, (downloaded / totalRaw) * 100);
          if (percent >= lastPercent + 0.5) {
            lastPercent = percent;
            opts.onProgress?.(percent, `${(downloaded / 1024 / 1024).toFixed(1)} Mo / ${(totalRaw / 1024 / 1024).toFixed(1)} Mo`);
          }
        }
      }
    },
  });
  if (res.aborted) throw new Error('ABORTED');
  if (res.code !== 0) {
    const detail = (res.stderr || res.spawnError || '').trim().split(/\r?\n/).slice(-2).join(' ');
    log('warn', 'source', 'yt-dlp download failed', detail);
    throw new SourceError('DOWNLOAD_FAILED', tr('err.youtubeBlocked', { detail: detail.slice(0, 280) }));
  }
  const files = fs
    .readdirSync(workspace)
    .filter((f) => /^source\.(mp4|mkv|webm|mov)$/i.test(f))
    .map((f) => path.join(workspace, f));
  if (!files.length) throw new SourceError('DOWNLOAD_FAILED', tr('err.downloadFailed', { detail: 'no output file' }));
  const filePath = files.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
  const info = await probeMedia(filePath, opts.signal);
  opts.onProgress?.(100);
  return { filePath, info };
}
