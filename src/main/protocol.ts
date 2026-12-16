import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import { getPaths, isPathInside } from './paths';
import { getSettings } from './settings';
import { log } from './logger';

export const MEDIA_SCHEME = 'cfmedia';

export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        bypassCSP: false,
      },
    },
  ]);
}

function mimeFor(file: string): string {
  const ext = path.extname(file).toLowerCase();
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4';
    case '.mov':
      return 'video/quicktime';
    case '.webm':
      return 'video/webm';
    case '.mkv':
      return 'video/x-matroska';
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.m4a':
      return 'audio/mp4';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.ass':
    case '.srt':
      return 'text/plain; charset=utf-8';
    case '.ttf':
      return 'font/ttf';
    case '.otf':
      return 'font/otf';
    case '.woff':
      return 'font/woff';
    case '.woff2':
      return 'font/woff2';
    default:
      return 'application/octet-stream';
  }
}

function isAllowedPath(file: string): boolean {
  const p = getPaths();
  const clipsDir = getSettings().clipsDir;
  return (
    isPathInside(p.userData, file) ||
    isPathInside(clipsDir, file) ||
    isPathInside(p.workspace, file) ||
    isPathInside(p.tmp, file)
  );
}

export function registerMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      const rawPath = url.searchParams.get('path');
      if (!rawPath) return new Response('Missing path', { status: 400 });
      const file = path.resolve(decodeURIComponent(rawPath));
      if (!isAllowedPath(file)) {
        return new Response('Forbidden', { status: 403 });
      }
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(file);
      } catch {
        return new Response('Not found', { status: 404 });
      }
      if (!stat.isFile()) return new Response('Not found', { status: 404 });
      const total = stat.size;
      const mime = mimeFor(file);
      const range = request.headers.get('Range') || request.headers.get('range');
      const baseHeaders: Record<string, string> = {
        'Content-Type': mime,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
      };
      if (range) {
        const match = /bytes=(\d*)-(\d*)/i.exec(range);
        if (match) {
          let start = match[1] ? Number(match[1]) : 0;
          let end = match[2] ? Number(match[2]) : total - 1;
          if (!Number.isFinite(start) || start < 0) start = 0;
          if (!Number.isFinite(end) || end >= total) end = total - 1;
          if (start > end || start >= total) {
            return new Response('', {
              status: 416,
              headers: { ...baseHeaders, 'Content-Range': `bytes */${total}` },
            });
          }
          const stream = fs.createReadStream(file, { start, end });
          return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Content-Length': String(end - start + 1),
            },
          });
        }
      }
      const stream = fs.createReadStream(file);
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 200,
        headers: { ...baseHeaders, 'Content-Length': String(total) },
      });
    } catch (err) {
      log('warn', 'protocol', 'Media request failed', err);
      return new Response('Internal error', { status: 500 });
    }
  });
}
