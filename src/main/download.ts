import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { log } from './logger';

export const USER_AGENT = 'ClipForge/1.0 (Windows desktop application)';

export interface DownloadProgress {
  downloaded: number;
  total: number | null;
  percent: number | null;
  speedBps: number;
}

export interface DownloadOptions {
  signal?: AbortSignal;
  onProgress?: (p: DownloadProgress) => void;
  headers?: Record<string, string>;
  retries?: number;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function isAbortError(err: unknown): boolean {
  return (
    err instanceof DOMException && err.name === 'AbortError' ||
    (err instanceof Error && (err.name === 'AbortError' || err.message === 'ABORTED' || err.message === 'Aborted'))
  );
}

export async function downloadFile(url: string, dest: string, opts: DownloadOptions = {}): Promise<void> {
  const retries = opts.retries ?? 1;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      await downloadOnce(url, dest, opts);
      return;
    } catch (err) {
      lastError = err;
      try {
        fs.rmSync(`${dest}.part`, { force: true });
      } catch {
        // ignore
      }
      if (opts.signal?.aborted || isAbortError(err)) throw err;
      log('warn', 'download', `Attempt ${attempt + 1} failed for ${url}`, err instanceof Error ? err.message : err);
      if (attempt < retries) await sleep(1200, opts.signal);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function downloadOnce(url: string, dest: string, opts: DownloadOptions): Promise<void> {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, ...(opts.headers ?? {}) },
    redirect: 'follow',
    signal: opts.signal,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
  }
  if (!res.body) throw new Error('Empty response body');
  const encoding = res.headers.get('content-encoding');
  const lenHeader = res.headers.get('content-length');
  const total = !encoding && lenHeader ? Number(lenHeader) : null;
  const part = `${dest}.part`;
  const out = fs.createWriteStream(part);
  const stream = Readable.fromWeb(res.body as any);
  let downloaded = 0;
  let lastEmit = 0;
  let lastBytes = 0;
  let lastTime = Date.now();
  let speed = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        stream.destroy(new DOMException('Aborted', 'AbortError'));
      };
      opts.signal?.addEventListener('abort', onAbort, { once: true });
      const cleanup = () => opts.signal?.removeEventListener('abort', onAbort);
      stream.on('data', (chunk: Buffer) => {
        downloaded += chunk.length;
        const now = Date.now();
        if (now - lastEmit > 150) {
          const dt = (now - lastTime) / 1000;
          if (dt > 0) {
            const instant = (downloaded - lastBytes) / dt;
            speed = speed === 0 ? instant : speed * 0.7 + instant * 0.3;
          }
          lastTime = now;
          lastBytes = downloaded;
          lastEmit = now;
          opts.onProgress?.({
            downloaded,
            total: total && total > 0 ? total : null,
            percent: total && total > 0 ? Math.min(100, (downloaded / total) * 100) : null,
            speedBps: speed,
          });
        }
      });
      stream.on('error', (err) => {
        cleanup();
        reject(err);
      });
      out.on('error', (err) => {
        cleanup();
        stream.destroy();
        reject(err);
      });
      out.on('finish', () => {
        cleanup();
        resolve();
      });
      stream.pipe(out);
    });
  } catch (err) {
    out.destroy();
    throw err;
  }

  const stat = fs.statSync(part);
  if (total && total > 0 && Math.abs(stat.size - total) > 1024) {
    throw new Error(`Incomplete download (${stat.size}/${total} bytes)`);
  }
  if (stat.size === 0) throw new Error('Downloaded file is empty');
  if (fs.existsSync(dest)) fs.rmSync(dest, { force: true });
  fs.renameSync(part, dest);
  opts.onProgress?.({ downloaded: stat.size, total: stat.size, percent: 100, speedBps: speed });
}

export interface FetchJsonOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
}

export async function fetchJson<T>(url: string, opts: FetchJsonOptions = {}): Promise<T> {
  const signals: AbortSignal[] = [];
  if (opts.signal) signals.push(opts.signal);
  if (opts.timeoutMs) signals.push(AbortSignal.timeout(opts.timeoutMs));
  const signal = signals.length > 1 ? AbortSignal.any(signals) : signals[0];
  const res = await fetch(url, {
    method: opts.method ?? 'GET',
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(opts.headers ?? {}) },
    body: opts.body,
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} ${res.statusText}${text ? ` — ${text.slice(0, 200)}` : ''}`);
  }
  return (await res.json()) as T;
}
