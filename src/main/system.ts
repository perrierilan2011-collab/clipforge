import fs from 'node:fs';
import path from 'node:path';
import { app, shell } from 'electron';
import type { AppInfo, Stats } from '../shared/types';
import { checkForUpdates } from './updater';
import {
  countClips,
  countCompletedProjects,
  listClips,
  listProjects,
  listQueueTasks,
} from './db';
import { getPaths, ensureDir, isPathInside } from './paths';
import { getSettings } from './settings';
import { log, getLogFile } from './logger';

function dirSize(dir: string, depth = 0): number {
  if (depth > 8) return 0;
  let total = 0;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    try {
      if (entry.isDirectory()) total += dirSize(full, depth + 1);
      else if (entry.isFile()) total += fs.statSync(full).size;
    } catch {
      // ignore locked/inaccessible files
    }
  }
  return total;
}

function diskSpace(target: string): { free: number; total: number } {
  try {
    let probe = target;
    while (probe && !fs.existsSync(probe)) {
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
    const stat = fs.statfsSync(probe);
    return { free: Number(stat.bavail) * Number(stat.bsize), total: Number(stat.blocks) * Number(stat.bsize) };
  } catch {
    return { free: 0, total: 0 };
  }
}

export function getStats(): Stats {
  const p = getPaths();
  const settings = getSettings();
  ensureDir(settings.clipsDir);
  const tasks = listQueueTasks();
  const activeJobs = tasks.filter((t) => t.status === 'running').length;
  const queuedJobs = tasks.filter((t) => t.status === 'queued').length;
  const clipsBytes = dirSize(settings.clipsDir);
  const dataDirBytes = dirSize(p.userData);
  const clipsInsideData = isPathInside(p.userData, settings.clipsDir);
  const tmpSize = dirSize(p.tmp);
  const space = diskSpace(settings.clipsDir);
  return {
    videosProcessed: countCompletedProjects(),
    clipsGenerated: countClips(),
    activeJobs,
    queuedJobs,
    diskUsedBytes: dataDirBytes + (clipsInsideData ? 0 : clipsBytes),
    diskFreeBytes: space.free,
    diskTotalBytes: space.total,
    tempBytes: tmpSize,
    dataDirBytes: dataDirBytes + (clipsInsideData ? 0 : clipsBytes),
    clipsDir: settings.clipsDir,
  };
}

function removeWithSize(target: string, freed: { bytes: number }): void {
  try {
    if (!fs.existsSync(target)) return;
    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      freed.bytes += dirSize(target);
      fs.rmSync(target, { recursive: true, force: true });
    } else {
      freed.bytes += stat.size;
      fs.rmSync(target, { force: true });
    }
  } catch (err) {
    log('warn', 'system', `Cleanup could not remove ${target}`, err);
  }
}

export function cleanupTemporaryFiles(): { freed: number } {
  const p = getPaths();
  const freed = { bytes: 0 };

  // 1. Temporary directory (previews, download temp, etc.)
  try {
    if (fs.existsSync(p.tmp)) {
      for (const entry of fs.readdirSync(p.tmp)) {
        removeWithSize(path.join(p.tmp, entry), freed);
      }
    }
  } catch (err) {
    log('warn', 'system', 'Cleanup of tmp directory failed', err);
  }

  // 2. Leftovers in project workspaces: partial downloads, aborted renders, backups, audio extracts, face caches.
  try {
    if (fs.existsSync(p.workspace)) {
      for (const projectId of fs.readdirSync(p.workspace)) {
        const ws = path.join(p.workspace, projectId);
        let stat: fs.Stats;
        try {
          stat = fs.statSync(ws);
        } catch {
          continue;
        }
        if (!stat.isDirectory()) continue;
        let entries: string[] = [];
        try {
          entries = fs.readdirSync(ws);
        } catch {
          continue;
        }
        for (const name of entries) {
          const full = path.join(ws, name);
          const isTempFile =
            name.endsWith('.rendering.mp4') ||
            name.endsWith('.bak.mp4') ||
            name.endsWith('.part') ||
            /\.part$/i.test(name) ||
            name === 'audio.wav' ||
            name === 'audio.m4a';
          if (isTempFile) removeWithSize(full, freed);
          else if (name === 'faces') removeWithSize(full, freed);
        }
        // subtitle preview files that are not referenced by any clip
      }
    }
  } catch (err) {
    log('warn', 'system', 'Cleanup of workspaces failed', err);
  }

  // 3. Cache of remote thumbnails (safe to re-download).
  removeWithSize(p.cache, freed);

  // 4. Make sure clips of completed projects that are missing a thumbnail still have one? Not part of cleanup.

  log('info', 'system', `Cleanup freed ${freed.bytes} bytes`);
  return { freed: freed.bytes };
}

export function getAppInfo(): AppInfo {
  const p = getPaths();
  return {
    version: app.getVersion(),
    userData: p.userData,
    clipsDir: getSettings().clipsDir,
    fontsDir: p.fonts,
    runtimeDir: p.runtime,
    modelsDir: p.models,
    logsDir: p.logs,
    isPackaged: app.isPackaged,
    platform: process.platform,
  };
}

export function openLogsFolder(): void {
  try {
    const file = getLogFile();
    if (fs.existsSync(file)) shell.showItemInFolder(file);
    else shell.openPath(path.dirname(file));
  } catch {
    // ignore
  }
}

export function findClipForProject(projectId: string): number {
  return listClips().filter((c) => c.projectId === projectId).length;
}

export function getProjectCount(): number {
  return listProjects().length;
}

export { checkForUpdates };
