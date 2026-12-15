import fs from 'node:fs';
import path from 'node:path';
import { getPaths } from './paths';

type Level = 'info' | 'warn' | 'error' | 'debug';

let logPathCache: string | null = null;

function logPath(): string {
  if (!logPathCache) logPathCache = path.join(getPaths().logs, 'clipforge.log');
  return logPathCache;
}

function rotateIfNeeded(file: string): void {
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 5 * 1024 * 1024) {
      const old = `${file}.1`;
      if (fs.existsSync(old)) fs.rmSync(old, { force: true });
      fs.renameSync(file, old);
    }
  } catch {
    // ignore rotation errors
  }
}

function serialize(value: unknown): string {
  if (value instanceof Error) return `${value.message}\n${value.stack ?? ''}`;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function log(level: Level, scope: string, message: string, extra?: unknown): void {
  try {
    const file = logPath();
    rotateIfNeeded(file);
    const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${message}${
      extra !== undefined ? ` :: ${serialize(extra)}` : ''
    }\n`;
    fs.appendFile(file, line, () => undefined);
    if (level === 'error') console.error(line.trimEnd());
    else if (level === 'warn') console.warn(line.trimEnd());
    else if (process.env.CLIPFORGE_DEBUG) console.log(line.trimEnd());
  } catch {
    // never crash because of logging
  }
}

export function getLogFile(): string {
  return logPath();
}
