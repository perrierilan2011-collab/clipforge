import fs from 'node:fs';
import path from 'node:path';
import catalogJson from './font-catalog.json';
import { getPaths, ensureDir } from './paths';
import { log } from './logger';
import type {
  FontInstallSelection,
  FontInstallState,
  FontLibrarySnapshot,
  InstalledFontInfo,
} from '../shared/types';

export interface FontCatalogEntry {
  id: string;
  family: string;
  category: string;
  file: string;
  size: number;
  popularity: number;
  styles: number;
}

export const FONT_CATALOG = catalogJson as FontCatalogEntry[];
const CATALOG_BY_ID = new Map(FONT_CATALOG.map((entry) => [entry.id.toLowerCase(), entry]));
const INDEX_FILE = 'fonts-index.json';
const POPULAR_COUNT = 100;

interface FontIndexEntry {
  id: string;
  family: string;
  category: string;
  fileName: string;
  sizeBytes: number;
  installedAt: number;
}

function emptyState(): FontInstallState {
  return {
    installing: false,
    total: 0,
    completed: 0,
    failed: 0,
    currentFamily: null,
    downloadedBytes: 0,
    totalBytes: 0,
  };
}

function rawUrlFor(entry: FontCatalogEntry): string {
  const encoded = entry.file
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(/%5B/g, '[').replace(/%5D/g, ']'),
    )
    .join('/');
  return `https://raw.githubusercontent.com/google/fonts/main/${encoded}`;
}

function normalizeIdList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((value) => String(value ?? '').trim().toLowerCase())
    .filter((id) => /^[a-z0-9-]{1,80}$/.test(id));
}

class FontLibrary {
  private index = new Map<string, FontIndexEntry>();
  private state: FontInstallState = emptyState();
  private loading = false;
  private cancelRequested = false;
  private abort: AbortController | null = null;
  private pendingSelections: FontInstallSelection[] = [];
  private onUpdate: ((snapshot: FontLibrarySnapshot) => void) | null = null;
  private onFinished: ((info: { completed: number; failed: number; cancelled: boolean }) => void) | null = null;
  private emitTimer: NodeJS.Timeout | null = null;
  private initialized = false;

  setCallbacks(
    onUpdate: (snapshot: FontLibrarySnapshot) => void,
    onFinished: (info: { completed: number; failed: number; cancelled: boolean }) => void,
  ): void {
    this.onUpdate = onUpdate;
    this.onFinished = onFinished;
  }

  /** Loads the installed-font index from userData/fonts. */
  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    const p = getPaths();
    ensureDir(p.fonts);
    const indexFile = path.join(p.fonts, INDEX_FILE);
    let changed = false;
    try {
      if (fs.existsSync(indexFile)) {
        const parsed = JSON.parse(fs.readFileSync(indexFile, 'utf8')) as unknown;
        const entries = Array.isArray(parsed) ? parsed : [];
        for (const raw of entries) {
          if (!raw || typeof raw !== 'object') continue;
          const item = raw as Partial<FontIndexEntry>;
          const id = typeof item.id === 'string' ? item.id : '';
          const fileName = typeof item.fileName === 'string' ? item.fileName : '';
          if (!id || !fileName || !/^[a-z0-9-]+\.(ttf|otf)$/i.test(fileName)) continue;
          const full = path.join(p.fonts, fileName);
          if (!fs.existsSync(full)) {
            changed = true;
            continue;
          }
          this.index.set(id.toLowerCase(), {
            id: id.toLowerCase(),
            family: typeof item.family === 'string' ? item.family : id,
            category: typeof item.category === 'string' ? item.category : 'Sans Serif',
            fileName,
            sizeBytes: fs.statSync(full).size,
            installedAt: typeof item.installedAt === 'number' ? item.installedAt : Date.now(),
          });
        }
      }
      // Drop leftover partial downloads from interrupted batches.
      for (const file of fs.readdirSync(p.fonts)) {
        if (/\.part$/i.test(file)) {
          try {
            fs.rmSync(path.join(p.fonts, file), { force: true });
          } catch {
            // ignore
          }
        }
      }
    } catch (err) {
      log('warn', 'fonts', 'Could not read font index', err);
    }
    if (changed) this.persistIndex();
  }

  private persistIndex(): void {
    const p = getPaths();
    try {
      ensureDir(p.fonts);
      const file = path.join(p.fonts, INDEX_FILE);
      fs.writeFileSync(file, JSON.stringify([...this.index.values()], null, 2), 'utf8');
    } catch (err) {
      log('warn', 'fonts', 'Could not write font index', err);
    }
  }

  private installedList(): InstalledFontInfo[] {
    const p = getPaths();
    return [...this.index.values()]
      .map((entry) => ({
        id: entry.id,
        family: entry.family,
        category: entry.category,
        filePath: path.join(p.fonts, entry.fileName),
        sizeBytes: entry.sizeBytes,
        installedAt: entry.installedAt,
      }))
      .filter((entry) => fs.existsSync(entry.filePath))
      .sort((a, b) => a.family.localeCompare(b.family));
  }

  snapshot(): FontLibrarySnapshot {
    return {
      installed: this.installedList(),
      state: { ...this.state },
      catalogCount: FONT_CATALOG.length,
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
    }, 180);
  }

  private entriesForSelection(selection: FontInstallSelection): FontCatalogEntry[] {
    const group = (selection.group ?? '').trim();
    if (selection.ids?.length) {
      return normalizeIdList(selection.ids)
        .map((id) => CATALOG_BY_ID.get(id))
        .filter((entry): entry is FontCatalogEntry => !!entry);
    }
    if (!group) return [];
    if (group === 'all') return [...FONT_CATALOG];
    if (group === 'popular' || group === 'top' || group === 'popular100') {
      return [...FONT_CATALOG].sort((a, b) => a.popularity - b.popularity).slice(0, POPULAR_COUNT);
    }
    if (/^category:/i.test(group)) {
      const category = group.slice('category:'.length).trim().toLowerCase();
      return FONT_CATALOG.filter((entry) => entry.category.toLowerCase() === category);
    }
    return [];
  }

  installSelection(selection: FontInstallSelection): void {
    if (this.loading) {
      this.pendingSelections.push(selection);
      return;
    }
    const entries = this.entriesForSelection(selection);
    if (!entries.length) return;
    const toInstall = entries.filter((entry) => !this.index.has(entry.id.toLowerCase()));
    if (!toInstall.length) {
      this.state = {
        installing: false,
        total: entries.length,
        completed: entries.length,
        failed: 0,
        currentFamily: null,
        downloadedBytes: 0,
        totalBytes: 0,
      };
      this.emit(true);
      this.onFinished?.({ completed: entries.length, failed: 0, cancelled: false });
      return;
    }
    this.startBatch(toInstall);
  }

  private async startBatch(entries: FontCatalogEntry[]): Promise<void> {
    this.loading = true;
    this.cancelRequested = false;
    this.abort = new AbortController();
    this.state = {
      installing: true,
      total: entries.length,
      completed: 0,
      failed: 0,
      currentFamily: null,
      downloadedBytes: 0,
      totalBytes: entries.reduce((sum, entry) => sum + entry.size, 0),
    };
    log('info', 'fonts', `Installing ${entries.length} fonts (${Math.round(this.state.totalBytes / 1e6)} MB)`);
    this.emit(true);

    const p = getPaths();
    ensureDir(p.fonts);
    let cursor = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        if (this.cancelRequested || this.abort?.signal.aborted) return;
        const index = cursor++;
        if (index >= entries.length) return;
        const entry = entries[index];
        this.state.currentFamily = entry.family;
        this.emit(false);
        try {
          const buffer = await this.downloadFont(entry, this.abort!.signal);
          const ext = entry.file.toLowerCase().endsWith('.otf') ? 'otf' : 'ttf';
          const fileName = `${entry.id}.${ext}`;
          const dest = path.join(p.fonts, fileName);
          const tmp = `${dest}.part`;
          await fs.promises.writeFile(tmp, buffer);
          await fs.promises.rename(tmp, dest);
          this.index.set(entry.id.toLowerCase(), {
            id: entry.id.toLowerCase(),
            family: entry.family,
            category: entry.category,
            fileName,
            sizeBytes: buffer.length,
            installedAt: Date.now(),
          });
          this.persistIndex();
          this.state.completed += 1;
          this.state.downloadedBytes += buffer.length;
        } catch (err) {
          if (this.cancelRequested) return;
          this.state.failed += 1;
          log('warn', 'fonts', `Font download failed: ${entry.family}`, err);
        }
        this.emit(false);
      }
    };

    try {
      const workers = Array.from({ length: Math.min(4, entries.length) }, () => worker());
      await Promise.all(workers);
    } finally {
      const cancelled = this.cancelRequested;
      this.state.installing = false;
      this.state.currentFamily = null;
      this.loading = false;
      this.abort = null;
      this.cancelRequested = false;
      const finished = {
        completed: this.state.completed,
        failed: this.state.failed,
        cancelled,
      };
      log('info', 'fonts', `Font batch finished: ${finished.completed} ok, ${finished.failed} failed, cancelled=${cancelled}`);
      this.emit(true);
      this.onFinished?.(finished);
      const next = this.pendingSelections.shift();
      if (next) this.installSelection(next);
    }
  }

  private async downloadFont(entry: FontCatalogEntry, signal: AbortSignal): Promise<Buffer> {
    const url = rawUrlFor(entry);
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      try {
        const res = await fetch(url, {
          signal,
          headers: { 'User-Agent': 'ClipForge/1.4 (font library)' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrayBuffer = await res.arrayBuffer();
        if (arrayBuffer.byteLength < 1000) throw new Error('Invalid font file');
        return Buffer.from(arrayBuffer);
      } catch (err) {
        lastError = err;
        if (signal.aborted) throw err;
        await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Download failed');
  }

  cancel(): void {
    if (!this.loading) return;
    this.cancelRequested = true;
    this.abort?.abort();
  }

  removeFont(id: string): FontLibrarySnapshot {
    const p = getPaths();
    const key = String(id ?? '').trim().toLowerCase();
    const entry = this.index.get(key);
    if (entry) {
      try {
        const full = path.join(p.fonts, entry.fileName);
        if (fs.existsSync(full)) fs.rmSync(full, { force: true });
      } catch (err) {
        log('warn', 'fonts', 'Could not remove font file', err);
      }
      this.index.delete(key);
      this.persistIndex();
      this.emit(true);
    }
    return this.snapshot();
  }
}

export const fontLibrary = new FontLibrary();
