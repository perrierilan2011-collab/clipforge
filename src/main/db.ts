import Database from 'better-sqlite3';
import { getPaths } from './paths';
import { log } from './logger';
import type {
  AspectRatio,
  Clip,
  ClipEdit,
  GenerationParams,
  JobStatus,
  Passage,
  PassageAlternatives,
  Project,
  ProjectStatus,
  SourceMeta,
  SourceType,
  QueueTask,
  WordTiming,
  RenderParams,
} from '../shared/types';

type DB = Database.Database;

let db: DB | null = null;

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

export function initDb(): DB {
  if (db) return db;
  const file = getPaths().dbFile;
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_url TEXT,
      source_path TEXT,
      thumbnail_path TEXT,
      duration REAL NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      fps REAL NOT NULL DEFAULT 30,
      status TEXT NOT NULL,
      current_step INTEGER NOT NULL DEFAULT 0,
      progress REAL NOT NULL DEFAULT 0,
      error TEXT,
      params_json TEXT NOT NULL,
      source_meta_json TEXT,
      workspace_dir TEXT NOT NULL,
      transcript_path TEXT,
      analysis_engine TEXT,
      clip_count INTEGER NOT NULL DEFAULT 0,
      folder_id TEXT,
      rights_confirmed INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      completed_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS passages (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      idx INTEGER NOT NULL,
      start REAL NOT NULL,
      end REAL NOT NULL,
      title TEXT NOT NULL,
      hook TEXT NOT NULL,
      score REAL NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      alternatives_json TEXT NOT NULL DEFAULT '{}',
      selected INTEGER NOT NULL DEFAULT 1,
      edited INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'ai',
      edit_json TEXT,
      montage_json TEXT
    );

    CREATE TABLE IF NOT EXISTS clips (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      passage_id TEXT,
      name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      thumbnail_path TEXT,
      duration REAL NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      aspect TEXT NOT NULL,
      quality TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'mp4',
      title TEXT NOT NULL DEFAULT '',
      hook TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ready',
      error TEXT,
      analysis_engine TEXT,
      style_preset TEXT,
      captions_json TEXT,
      render_params_json TEXT
    );

    CREATE TABLE IF NOT EXISTS queue_tasks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      step INTEGER NOT NULL DEFAULT 0,
      progress REAL NOT NULL DEFAULT 0,
      step_detail TEXT,
      error TEXT,
      options_json TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      started_at INTEGER,
      finished_at INTEGER,
      interrupted INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_passages_project ON passages(project_id, idx);
    CREATE INDEX IF NOT EXISTS idx_clips_project ON clips(project_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_clips_created ON clips(created_at);
    CREATE INDEX IF NOT EXISTS idx_queue_status ON queue_tasks(status, created_at);
  `);
  // Lightweight migrations for databases created by earlier versions.
  const passageColumns = db.prepare('PRAGMA table_info(passages)').all() as { name: string }[];
  if (!passageColumns.some((column) => column.name === 'edit_json')) {
    db.exec('ALTER TABLE passages ADD COLUMN edit_json TEXT');
  }
  if (!passageColumns.some((column) => column.name === 'montage_json')) {
    db.exec('ALTER TABLE passages ADD COLUMN montage_json TEXT');
  }
  const projectColumns = db.prepare('PRAGMA table_info(projects)').all() as { name: string }[];
  if (!projectColumns.some((column) => column.name === 'folder_id')) {
    db.exec('ALTER TABLE projects ADD COLUMN folder_id TEXT');
  }
  return db;
}

function getDb(): DB {
  if (!db) return initDb();
  return db;
}

/** Shared connection used by the social publishing store. */
export function database(): DB {
  return getDb();
}

export function closeDb(): void {
  try {
    db?.close();
  } catch (err) {
    log('warn', 'db', 'Error closing database', err);
  }
  db = null;
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export function getSettingRaw(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSettingRaw(key: string, value: unknown): void {
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function getAllSettingRaws(): Record<string, unknown> {
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
  const out: Record<string, unknown> = {};
  for (const row of rows) out[row.key] = parseJson(row.value, null);
  return out;
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

interface ProjectRow {
  id: string;
  title: string;
  source_type: string;
  source_url: string | null;
  source_path: string | null;
  thumbnail_path: string | null;
  duration: number;
  width: number;
  height: number;
  fps: number;
  status: string;
  current_step: number;
  progress: number;
  error: string | null;
  params_json: string;
  source_meta_json: string | null;
  workspace_dir: string;
  transcript_path: string | null;
  analysis_engine: string | null;
  clip_count: number;
  folder_id: string | null;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
}

function rowToProject(row: ProjectRow): Project {
  return {
    id: row.id,
    title: row.title,
    sourceType: row.source_type as SourceType,
    sourceUrl: row.source_url,
    sourcePath: row.source_path,
    thumbnailPath: row.thumbnail_path,
    duration: row.duration,
    width: row.width,
    height: row.height,
    fps: row.fps,
    status: row.status as ProjectStatus,
    currentStep: row.current_step,
    progress: row.progress,
    error: row.error,
    params: parseJson<GenerationParams>(row.params_json, {} as GenerationParams),
    sourceMeta: parseJson<SourceMeta | null>(row.source_meta_json, null),
    workspaceDir: row.workspace_dir,
    transcriptPath: row.transcript_path,
    analysisEngine: row.analysis_engine,
    clipCount: row.clip_count,
    folderId: row.folder_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

export function insertProject(project: Project, rightsConfirmed: boolean): void {
  getDb()
    .prepare(
      `INSERT INTO projects (
        id, title, source_type, source_url, source_path, thumbnail_path, duration, width, height, fps,
        status, current_step, progress, error, params_json, source_meta_json, workspace_dir, transcript_path,
        analysis_engine, clip_count, folder_id, rights_confirmed, created_at, updated_at, completed_at
      ) VALUES (
        @id, @title, @sourceType, @sourceUrl, @sourcePath, @thumbnailPath, @duration, @width, @height, @fps,
        @status, @currentStep, @progress, @error, @paramsJson, @sourceMetaJson, @workspaceDir, @transcriptPath,
        @analysisEngine, @clipCount, @folderId, @rightsConfirmed, @createdAt, @updatedAt, @completedAt
      )`,
    )
    .run({
      id: project.id,
      title: project.title,
      sourceType: project.sourceType,
      sourceUrl: project.sourceUrl,
      sourcePath: project.sourcePath,
      thumbnailPath: project.thumbnailPath,
      duration: project.duration,
      width: project.width,
      height: project.height,
      fps: project.fps,
      status: project.status,
      currentStep: project.currentStep,
      progress: project.progress,
      error: project.error,
      paramsJson: JSON.stringify(project.params),
      sourceMetaJson: project.sourceMeta ? JSON.stringify(project.sourceMeta) : null,
      workspaceDir: project.workspaceDir,
      transcriptPath: project.transcriptPath,
      analysisEngine: project.analysisEngine,
      clipCount: project.clipCount,
      folderId: project.folderId ?? null,
      rightsConfirmed: rightsConfirmed ? 1 : 0,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      completedAt: project.completedAt,
    });
}

export function updateProject(id: string, patch: Partial<Project>): void {
  const current = getProject(id);
  if (!current) return;
  const next = { ...current, ...patch, updatedAt: Date.now() };
  getDb()
    .prepare(
      `UPDATE projects SET
        title=@title, source_type=@sourceType, source_url=@sourceUrl, source_path=@sourcePath,
        thumbnail_path=@thumbnailPath, duration=@duration, width=@width, height=@height, fps=@fps,
        status=@status, current_step=@currentStep, progress=@progress, error=@error, params_json=@paramsJson,
        source_meta_json=@sourceMetaJson, workspace_dir=@workspaceDir, transcript_path=@transcriptPath,
        analysis_engine=@analysisEngine, clip_count=@clipCount, folder_id=@folderId, created_at=@createdAt,
        updated_at=@updatedAt, completed_at=@completedAt
      WHERE id=@id`,
    )
    .run({
      id,
      title: next.title,
      sourceType: next.sourceType,
      sourceUrl: next.sourceUrl,
      sourcePath: next.sourcePath,
      thumbnailPath: next.thumbnailPath,
      duration: next.duration,
      width: next.width,
      height: next.height,
      fps: next.fps,
      status: next.status,
      currentStep: next.currentStep,
      progress: next.progress,
      error: next.error,
      paramsJson: JSON.stringify(next.params),
      sourceMetaJson: next.sourceMeta ? JSON.stringify(next.sourceMeta) : null,
      workspaceDir: next.workspaceDir,
      transcriptPath: next.transcriptPath,
      analysisEngine: next.analysisEngine,
      clipCount: next.clipCount,
      folderId: next.folderId ?? null,
      createdAt: next.createdAt,
      updatedAt: next.updatedAt,
      completedAt: next.completedAt,
    });
}

export function getProject(id: string): Project | null {
  const row = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow | undefined;
  return row ? rowToProject(row) : null;
}

export function listProjects(): Project[] {
  const rows = getDb().prepare('SELECT * FROM projects ORDER BY created_at DESC').all() as ProjectRow[];
  return rows.map(rowToProject);
}

export function deleteProjectRow(id: string): void {
  getDb().prepare('DELETE FROM projects WHERE id = ?').run(id);
}

export function countCompletedProjects(): number {
  const row = getDb().prepare("SELECT COUNT(*) AS n FROM projects WHERE status = 'completed'").get() as { n: number };
  return row.n;
}

export function countAllProjects(): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM projects').get() as { n: number };
  return row.n;
}

/* ------------------------------------------------------------------ */
/* Passages                                                            */
/* ------------------------------------------------------------------ */

interface PassageRow {
  id: string;
  project_id: string;
  idx: number;
  start: number;
  end: number;
  title: string;
  hook: string;
  score: number;
  reason: string;
  description: string;
  hashtags_json: string;
  alternatives_json: string;
  selected: number;
  edited: number;
  source: string;
  edit_json: string | null;
  montage_json?: string | null;
}

const EMPTY_ALTERNATIVES: PassageAlternatives = { titles: [], hooks: [], descriptions: [], hashtags: [] };

function rowToPassage(row: PassageRow): Passage {
  return {
    id: row.id,
    projectId: row.project_id,
    index: row.idx,
    start: row.start,
    end: row.end,
    title: row.title,
    hook: row.hook,
    score: row.score,
    reason: row.reason,
    description: row.description,
    hashtags: parseJson<string[]>(row.hashtags_json, []),
    alternatives: { ...EMPTY_ALTERNATIVES, ...parseJson<Partial<PassageAlternatives>>(row.alternatives_json, {}) },
    selected: !!row.selected,
    edited: !!row.edited,
    source: row.source === 'heuristic' ? 'heuristic' : 'ai',
    edit: parseJson<ClipEdit | null>(row.edit_json, null),
    montage: rowsafeParseMontage(row.montage_json),
  };
}

function rowsafeParseMontage(raw: string | null | undefined): Passage['montage'] {
  const parsed = parseJson<unknown>(raw ?? null, null);
  if (!parsed || typeof parsed !== 'object') return null;
  const m = parsed as Record<string, unknown>;
  if (!m.layout && !m.pacing && !m.transition && !Array.isArray(m.cuts)) return null;
  return parsed as Passage['montage'];
}

export function replacePassages(projectId: string, passages: Passage[]): void {
  const dbh = getDb();
  const insert = dbh.prepare(
    `INSERT INTO passages (id, project_id, idx, start, end, title, hook, score, reason, description,
      hashtags_json, alternatives_json, selected, edited, source, edit_json, montage_json)
     VALUES (@id, @projectId, @idx, @start, @end, @title, @hook, @score, @reason, @description,
      @hashtags, @alternatives, @selected, @edited, @source, @edit, @montage)`,
  );
  const tx = dbh.transaction((items: Passage[]) => {
    dbh.prepare('DELETE FROM passages WHERE project_id = ?').run(projectId);
    for (const p of items) {
      insert.run({
        id: p.id,
        projectId: p.projectId,
        idx: p.index,
        start: p.start,
        end: p.end,
        title: p.title,
        hook: p.hook,
        score: p.score,
        reason: p.reason,
        description: p.description,
        hashtags: JSON.stringify(p.hashtags),
        alternatives: JSON.stringify(p.alternatives),
        selected: p.selected ? 1 : 0,
        edited: p.edited ? 1 : 0,
        source: p.source,
        edit: p.edit ? JSON.stringify(p.edit) : null,
        montage: p.montage ? JSON.stringify(p.montage) : null,
      });
    }
  });
  tx(passages);
}

export function listPassages(projectId: string): Passage[] {
  const rows = getDb()
    .prepare('SELECT * FROM passages WHERE project_id = ? ORDER BY idx ASC')
    .all(projectId) as PassageRow[];
  return rows.map(rowToPassage);
}

export function getPassage(id: string): Passage | null {
  const row = getDb().prepare('SELECT * FROM passages WHERE id = ?').get(id) as PassageRow | undefined;
  return row ? rowToPassage(row) : null;
}

export function updatePassage(
  id: string,
  patch: Partial<Pick<Passage, 'start' | 'end' | 'title' | 'hook' | 'description' | 'hashtags' | 'selected' | 'edited' | 'edit' | 'montage'>>,
): Passage | null {
  const current = getPassage(id);
  if (!current) return null;
  const next = { ...current, ...patch };
  getDb()
    .prepare(
      `UPDATE passages SET start=@start, end=@end, title=@title, hook=@hook, description=@description,
        hashtags_json=@hashtags, selected=@selected, edited=@edited, edit_json=@edit, montage_json=@montage WHERE id=@id`,
    )
    .run({
      id,
      start: next.start,
      end: next.end,
      title: next.title,
      hook: next.hook,
      description: next.description,
      hashtags: JSON.stringify(next.hashtags),
      selected: next.selected ? 1 : 0,
      edited: next.edited ? 1 : 0,
      edit: next.edit ? JSON.stringify(next.edit) : null,
      montage: next.montage ? JSON.stringify(next.montage) : null,
    });
  return getPassage(id);
}

/* ------------------------------------------------------------------ */
/* Clips                                                               */
/* ------------------------------------------------------------------ */

interface ClipRow {
  id: string;
  project_id: string;
  passage_id: string | null;
  name: string;
  file_path: string;
  thumbnail_path: string | null;
  duration: number;
  width: number;
  height: number;
  aspect: string;
  quality: string;
  format: string;
  title: string;
  hook: string;
  description: string;
  hashtags_json: string;
  created_at: number;
  size_bytes: number;
  status: string;
  error: string | null;
  analysis_engine: string | null;
  style_preset: string | null;
  captions_json?: string | null;
  render_params_json?: string | null;
}

function rowToClip(row: ClipRow): Clip {
  return {
    id: row.id,
    projectId: row.project_id,
    passageId: row.passage_id,
    name: row.name,
    filePath: row.file_path,
    thumbnailPath: row.thumbnail_path,
    duration: row.duration,
    width: row.width,
    height: row.height,
    aspect: row.aspect as AspectRatio,
    quality: row.quality as Clip['quality'],
    format: 'mp4',
    title: row.title,
    hook: row.hook,
    description: row.description,
    hashtags: parseJson<string[]>(row.hashtags_json, []),
    createdAt: row.created_at,
    sizeBytes: row.size_bytes,
    status: (row.status as Clip['status']) ?? 'ready',
    error: row.error,
    analysisEngine: row.analysis_engine,
    stylePreset: row.style_preset,
  };
}

export function getClipRow(id: string): (Clip & { captions: WordTiming[]; renderParams: RenderParams | null; createdAt: number }) | null {
  const row = getDb().prepare('SELECT * FROM clips WHERE id = ?').get(id) as ClipRow | undefined;
  if (!row) return null;
  const clip = rowToClip(row);
  return {
    ...clip,
    captions: parseJson<WordTiming[]>(row.captions_json, []),
    renderParams: parseJson<RenderParams | null>(row.render_params_json, null),
  };
}

export function listClips(): Clip[] {
  const rows = getDb().prepare('SELECT * FROM clips ORDER BY created_at DESC').all() as ClipRow[];
  return rows.map(rowToClip);
}

export function listClipsByProject(projectId: string): Clip[] {
  const rows = getDb()
    .prepare('SELECT * FROM clips WHERE project_id = ? ORDER BY created_at DESC')
    .all(projectId) as ClipRow[];
  return rows.map(rowToClip);
}

export function countClips(): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM clips').get() as { n: number };
  return row.n;
}

export function insertClip(
  clip: Clip & { captions: WordTiming[]; renderParams: RenderParams | null },
): void {
  getDb()
    .prepare(
      `INSERT INTO clips (id, project_id, passage_id, name, file_path, thumbnail_path, duration, width, height,
        aspect, quality, format, title, hook, description, hashtags_json, created_at, size_bytes, status, error,
        analysis_engine, style_preset, captions_json, render_params_json)
       VALUES (@id, @projectId, @passageId, @name, @filePath, @thumbnailPath, @duration, @width, @height,
        @aspect, @quality, @format, @title, @hook, @description, @hashtags, @createdAt, @sizeBytes, @status, @error,
        @analysisEngine, @stylePreset, @captions, @renderParams)`,
    )
    .run({
      id: clip.id,
      projectId: clip.projectId,
      passageId: clip.passageId,
      name: clip.name,
      filePath: clip.filePath,
      thumbnailPath: clip.thumbnailPath,
      duration: clip.duration,
      width: clip.width,
      height: clip.height,
      aspect: clip.aspect,
      quality: clip.quality,
      format: 'mp4',
      title: clip.title,
      hook: clip.hook,
      description: clip.description,
      hashtags: JSON.stringify(clip.hashtags),
      createdAt: clip.createdAt,
      sizeBytes: clip.sizeBytes,
      status: clip.status,
      error: clip.error,
      analysisEngine: clip.analysisEngine,
      stylePreset: clip.stylePreset,
      captions: JSON.stringify(clip.captions),
      renderParams: clip.renderParams ? JSON.stringify(clip.renderParams) : null,
    });
}

export function updateClip(
  id: string,
  patch: Partial<Clip> & { captions?: WordTiming[]; renderParams?: RenderParams | null },
): void {
  const current = getClipRow(id);
  if (!current) return;
  const next = { ...current, ...patch };
  getDb()
    .prepare(
      `UPDATE clips SET name=@name, file_path=@filePath, thumbnail_path=@thumbnailPath, duration=@duration,
        width=@width, height=@height, aspect=@aspect, quality=@quality, title=@title, hook=@hook,
        description=@description, hashtags_json=@hashtags, size_bytes=@sizeBytes, status=@status, error=@error,
        analysis_engine=@analysisEngine, style_preset=@stylePreset, captions_json=@captions,
        render_params_json=@renderParams
       WHERE id=@id`,
    )
    .run({
      id,
      name: next.name,
      filePath: next.filePath,
      thumbnailPath: next.thumbnailPath,
      duration: next.duration,
      width: next.width,
      height: next.height,
      aspect: next.aspect,
      quality: next.quality,
      title: next.title,
      hook: next.hook,
      description: next.description,
      hashtags: JSON.stringify(next.hashtags),
      sizeBytes: next.sizeBytes,
      status: next.status,
      error: next.error,
      analysisEngine: next.analysisEngine,
      stylePreset: next.stylePreset,
      captions: JSON.stringify(next.captions ?? current.captions),
      renderParams: next.renderParams !== undefined
        ? next.renderParams
          ? JSON.stringify(next.renderParams)
          : null
        : current.renderParams
          ? JSON.stringify(current.renderParams)
          : null,
    });
}

export function deleteClipRow(id: string): void {
  getDb().prepare('DELETE FROM clips WHERE id = ?').run(id);
}

export function countClipsByProject(projectId: string): number {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM clips WHERE project_id = ?').get(projectId) as { n: number };
  return row.n;
}

export function getCompletedClipForPassage(projectId: string, passageId: string): (Clip & { renderParams: RenderParams | null; captions: WordTiming[] }) | null {
  const row = getDb()
    .prepare("SELECT * FROM clips WHERE project_id = ? AND passage_id = ? AND status = 'ready' ORDER BY created_at DESC LIMIT 1")
    .get(projectId, passageId) as ClipRow | undefined;
  if (!row) return null;
  return {
    ...rowToClip(row),
    captions: parseJson<WordTiming[]>(row.captions_json, []),
    renderParams: parseJson<RenderParams | null>(row.render_params_json, null),
  };
}

/* ------------------------------------------------------------------ */
/* Queue                                                               */
/* ------------------------------------------------------------------ */

interface QueueRow {
  id: string;
  project_id: string;
  status: string;
  step: number;
  progress: number;
  step_detail: string | null;
  error: string | null;
  options_json: string | null;
  created_at: number;
  updated_at: number;
  started_at: number | null;
  finished_at: number | null;
  interrupted: number;
  project_title?: string;
  source_type?: string;
  thumbnail_path?: string | null;
}

function rowToQueueTask(row: QueueRow): QueueTask {
  return {
    id: row.id,
    projectId: row.project_id,
    projectTitle: row.project_title ?? '',
    sourceType: (row.source_type as SourceType) ?? 'file',
    thumbnailPath: row.thumbnail_path ?? null,
    status: row.status as JobStatus,
    step: row.step,
    progress: row.progress,
    stepDetail: row.step_detail,
    error: row.error,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    interrupted: !!row.interrupted,
  };
}

export function insertQueueTask(task: QueueTask, options: Record<string, unknown> = {}): void {
  getDb()
    .prepare(
      `INSERT INTO queue_tasks (id, project_id, status, step, progress, step_detail, error, options_json,
        created_at, updated_at, started_at, finished_at, interrupted)
       VALUES (@id, @projectId, @status, @step, @progress, @stepDetail, @error, @options,
        @createdAt, @updatedAt, @startedAt, @finishedAt, @interrupted)`,
    )
    .run({
      id: task.id,
      projectId: task.projectId,
      status: task.status,
      step: task.step,
      progress: task.progress,
      stepDetail: task.stepDetail,
      error: task.error,
      options: JSON.stringify(options),
      createdAt: task.createdAt,
      updatedAt: task.createdAt,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt,
      interrupted: task.interrupted ? 1 : 0,
    });
}

export function updateQueueTask(
  id: string,
  patch: Partial<Pick<QueueTask, 'status' | 'step' | 'progress' | 'stepDetail' | 'error' | 'startedAt' | 'finishedAt' | 'interrupted'>>,
  options?: Record<string, unknown>,
): void {
  const current = getQueueTask(id);
  if (!current) return;
  const next = { ...current, ...patch };
  const currentOptionsRow = getDb().prepare('SELECT options_json FROM queue_tasks WHERE id = ?').get(id) as
    | { options_json: string | null }
    | undefined;
  const nextOptions = options !== undefined
    ? JSON.stringify(options)
    : currentOptionsRow?.options_json ?? '{}';
  getDb()
    .prepare(
      `UPDATE queue_tasks SET status=@status, step=@step, progress=@progress, step_detail=@stepDetail,
        error=@error, options_json=@options, updated_at=@updatedAt, started_at=@startedAt, finished_at=@finishedAt,
        interrupted=@interrupted WHERE id=@id`,
    )
    .run({
      id,
      status: next.status,
      step: next.step,
      progress: next.progress,
      stepDetail: next.stepDetail,
      error: next.error,
      options: nextOptions,
      updatedAt: Date.now(),
      startedAt: next.startedAt,
      finishedAt: next.finishedAt,
      interrupted: next.interrupted ? 1 : 0,
    });
}

export function getQueueTask(id: string): QueueTask | null {
  const row = getDb()
    .prepare(
      `SELECT q.*, p.title AS project_title, p.source_type, p.thumbnail_path
       FROM queue_tasks q JOIN projects p ON p.id = q.project_id WHERE q.id = ?`,
    )
    .get(id) as QueueRow | undefined;
  return row ? rowToQueueTask(row) : null;
}

export function getQueueTaskByProject(projectId: string): QueueTask | null {
  const row = getDb()
    .prepare(
      `SELECT q.*, p.title AS project_title, p.source_type, p.thumbnail_path
       FROM queue_tasks q JOIN projects p ON p.id = q.project_id WHERE q.project_id = ?
       ORDER BY q.created_at DESC LIMIT 1`,
    )
    .get(projectId) as QueueRow | undefined;
  return row ? rowToQueueTask(row) : null;
}

export function getQueueTaskOptions(id: string): Record<string, unknown> {
  const row = getDb().prepare('SELECT options_json FROM queue_tasks WHERE id = ?').get(id) as
    | { options_json: string | null }
    | undefined;
  return parseJson<Record<string, unknown>>(row?.options_json ?? '{}', {});
}

export function listQueueTasks(): QueueTask[] {
  const rows = getDb()
    .prepare(
      `SELECT q.*, p.title AS project_title, p.source_type, p.thumbnail_path
       FROM queue_tasks q JOIN projects p ON p.id = q.project_id
       ORDER BY CASE q.status
         WHEN 'running' THEN 0
         WHEN 'queued' THEN 1
         WHEN 'paused' THEN 2
         WHEN 'awaiting_review' THEN 3
         ELSE 4 END, q.created_at ASC`,
    )
    .all() as QueueRow[];
  return rows.map(rowToQueueTask);
}

export function deleteQueueTask(id: string): void {
  getDb().prepare('DELETE FROM queue_tasks WHERE id = ?').run(id);
}

export function deleteQueueTaskByProject(projectId: string): void {
  getDb().prepare('DELETE FROM queue_tasks WHERE project_id = ?').run(projectId);
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

export function addHistory(projectId: string | null, type: string, message: string): void {
  try {
    getDb()
      .prepare('INSERT INTO history (project_id, type, message, created_at) VALUES (?, ?, ?, ?)')
      .run(projectId, type, message, Date.now());
  } catch (err) {
    log('warn', 'db', 'Could not insert history entry', err);
  }
}
