import { app } from 'electron';
import type { UpdateResult } from '../shared/types';
import { getSettings } from './settings';
import { fetchJson } from './download';
import { log } from './logger';

function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] =>
    v
      .replace(/^v/i, '')
      .split(/[.\-+]/)
      .map((part) => parseInt(part, 10))
      .map((n) => (Number.isFinite(n) ? n : 0));
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

interface UpdateFeed {
  version?: string;
  downloadUrl?: string;
  notes?: string;
}

export async function checkForUpdates(): Promise<UpdateResult> {
  const currentVersion = app.getVersion();
  const url = getSettings().updateFeedUrl.trim();
  if (!url) {
    return { status: 'disabled', currentVersion };
  }
  if (!/^https?:\/\//i.test(url)) {
    return { status: 'error', currentVersion, message: 'Invalid update feed URL' };
  }
  try {
    const feed = await fetchJson<UpdateFeed>(url, { timeoutMs: 20_000 });
    const latest = typeof feed?.version === 'string' ? feed.version.trim() : '';
    if (!latest) {
      return { status: 'error', currentVersion, message: 'Invalid update feed (missing version)' };
    }
    const downloadUrl = typeof feed.downloadUrl === 'string' ? feed.downloadUrl.trim() : undefined;
    const notes = typeof feed.notes === 'string' ? feed.notes : undefined;
    if (compareVersions(latest, currentVersion) > 0) {
      return { status: 'available', currentVersion, latestVersion: latest, downloadUrl, notes };
    }
    return { status: 'up-to-date', currentVersion, latestVersion: latest };
  } catch (err) {
    log('warn', 'updater', 'Update check failed', err);
    return {
      status: 'error',
      currentVersion,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
