import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  getSocialPlatform,
  isSocialPlatformId,
  socialText,
} from '../../shared/social';
import type {
  SocialAccount,
  SocialAccountInput,
  SocialFolder,
  SocialFolderInput,
  SocialJob,
  SocialJobStatus,
  SocialJobView,
  SocialPlatformId,
} from '../../shared/types';
import { database } from '../db';
import { log } from '../logger';
import { decryptSecrets, encryptSecrets } from './secrets';

let initialized = false;

function db(): Database.Database {
  const handle = database();
  if (!initialized) {
    handle.exec(`
      CREATE TABLE IF NOT EXISTS social_accounts (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        name TEXT NOT NULL,
        secret_blob TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        last_published_at INTEGER,
        last_error TEXT
      );

      CREATE TABLE IF NOT EXISTS social_folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        account_ids_json TEXT NOT NULL DEFAULT '[]',
        enabled INTEGER NOT NULL DEFAULT 1,
        auto_publish INTEGER NOT NULL DEFAULT 1,
        delay_seconds INTEGER NOT NULL DEFAULT 60,
        jitter_seconds INTEGER NOT NULL DEFAULT 0,
        start_delay_seconds INTEGER NOT NULL DEFAULT 0,
        max_per_day INTEGER NOT NULL DEFAULT 0,
        title_template TEXT NOT NULL DEFAULT '{title}',
        caption_template TEXT NOT NULL DEFAULT '{hook}\\n\\n{hashtags}',
        extra_hashtags_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS social_jobs (
        id TEXT PRIMARY KEY,
        clip_id TEXT NOT NULL REFERENCES clips(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES social_folders(id) ON DELETE SET NULL,
        manual INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        scheduled_at INTEGER NOT NULL,
        started_at INTEGER,
        finished_at INTEGER,
        attempts INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        remote_url TEXT,
        title TEXT NOT NULL DEFAULT '',
        caption TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_social_jobs_status ON social_jobs(status, scheduled_at);
      CREATE INDEX IF NOT EXISTS idx_social_jobs_clip ON social_jobs(clip_id, account_id);
      CREATE INDEX IF NOT EXISTS idx_social_jobs_account ON social_jobs(account_id, scheduled_at);
    `);
    // Migration for databases created before manual jobs were tracked.
    const jobColumns = handle.prepare('PRAGMA table_info(social_jobs)').all() as { name: string }[];
    if (!jobColumns.some((column) => column.name === 'manual')) {
      handle.exec('ALTER TABLE social_jobs ADD COLUMN manual INTEGER NOT NULL DEFAULT 0');
    }
    initialized = true;
  }
  return handle;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeHashtags(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const raw of input) {
    const tag = String(raw ?? '').trim().replace(/^#+/, '');
    if (!tag) continue;
    const value = `#${tag.replace(/\s+/g, '')}`.slice(0, 60);
    if (!out.includes(value)) out.push(value);
    if (out.length >= 40) break;
  }
  return out;
}

/* ------------------------------- Accounts -------------------------------- */

interface AccountRow {
  id: string;
  platform: string;
  name: string;
  secret_blob: string;
  enabled: number;
  created_at: number;
  updated_at: number;
  last_published_at: number | null;
  last_error: string | null;
}

export interface SocialAccountInternal extends SocialAccount {
  secrets: Record<string, string>;
}

function rowToAccount(row: AccountRow): SocialAccountInternal {
  const platform = isSocialPlatformId(row.platform) ? row.platform : 'webhook';
  const secrets = decryptSecrets(row.secret_blob);
  const definition = getSocialPlatform(platform);
  const fields: Record<string, string> = {};
  const configured: string[] = [];
  for (const field of definition?.fields ?? []) {
    const value = secrets[field.key] ?? '';
    if (value) configured.push(field.key);
    if (!field.secret && value) fields[field.key] = value;
  }
  return {
    id: row.id,
    platform,
    name: row.name,
    enabled: !!row.enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastPublishedAt: row.last_published_at,
    lastError: row.last_error,
    fields,
    configuredFields: configured,
    secrets,
  };
}

export function listSocialAccounts(): SocialAccount[] {
  const rows = db().prepare('SELECT * FROM social_accounts ORDER BY created_at ASC').all() as AccountRow[];
  return rows.map((row) => {
    const { secrets: _secrets, ...account } = rowToAccount(row);
    return account;
  });
}

export function getSocialAccount(id: string): SocialAccountInternal | null {
  const row = db().prepare('SELECT * FROM social_accounts WHERE id = ?').get(id) as AccountRow | undefined;
  return row ? rowToAccount(row) : null;
}

function normalizeAccountFields(
  platformId: SocialPlatformId,
  input: Record<string, string>,
  existing: Record<string, string>,
): Record<string, string> {
  const platform = getSocialPlatform(platformId);
  const out: Record<string, string> = {};
  for (const field of platform?.fields ?? []) {
    const incoming = input?.[field.key];
    const previous = existing?.[field.key] ?? '';
    let value = typeof incoming === 'string' ? incoming.trim() : '';
    if (!value && field.secret) {
      value = previous;
    } else if (!value && field.type === 'select' && field.options?.length) {
      value = field.options[0].value;
    }
    if (field.type === 'select' && field.options?.length && !field.options.some((o) => o.value === value)) {
      value = field.options[0].value;
    }
    if (field.type === 'textarea') value = value.slice(0, 8000);
    else value = value.slice(0, 2000);
    if (value) out[field.key] = value;
  }
  return out;
}

export function saveSocialAccount(input: SocialAccountInput): SocialAccount {
  if (!input || !isSocialPlatformId(input.platform)) throw new Error('Plateforme inconnue.');
  const platform = getSocialPlatform(input.platform);
  if (!platform) throw new Error('Plateforme inconnue.');
  const existing = input.id ? getSocialAccount(input.id) : null;
  if (input.id && !existing) throw new Error('Compte introuvable.');
  if (existing && existing.platform !== input.platform) throw new Error('La plateforme d’un compte ne peut pas changer.');
  const merged = normalizeAccountFields(input.platform, input.fields ?? {}, existing?.secrets ?? {});
  for (const field of platform.fields) {
    if (field.required && !merged[field.key]) {
      throw new Error(`Champ requis : ${socialText(field.label, 'fr')}`);
    }
  }
  const now = Date.now();
  const id = existing?.id ?? crypto.randomUUID();
  const name = String(input.name ?? '').trim().slice(0, 80) || platform.name;
  const enabled = input.enabled !== undefined ? (input.enabled ? 1 : 0) : existing?.enabled === false ? 0 : 1;
  db()
    .prepare(
      `INSERT INTO social_accounts (id, platform, name, secret_blob, enabled, created_at, updated_at, last_published_at, last_error)
       VALUES (@id, @platform, @name, @blob, @enabled, @createdAt, @updatedAt, @lastPublishedAt, @lastError)
       ON CONFLICT(id) DO UPDATE SET
         platform=excluded.platform, name=excluded.name, secret_blob=excluded.secret_blob,
         enabled=excluded.enabled, updated_at=excluded.updated_at`,
    )
    .run({
      id,
      platform: input.platform,
      name,
      blob: encryptSecrets(merged),
      enabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      lastPublishedAt: existing?.lastPublishedAt ?? null,
      lastError: existing?.lastError ?? null,
    });
  const saved = getSocialAccount(id);
  if (!saved) throw new Error('Compte introuvable.');
  const { secrets: _secrets, ...publicAccount } = saved;
  return publicAccount;
}

export function setSocialAccountEnabled(id: string, enabled: boolean): void {
  db().prepare('UPDATE social_accounts SET enabled = ?, updated_at = ? WHERE id = ?').run(enabled ? 1 : 0, Date.now(), id);
}

export function markSocialAccountPublished(id: string): void {
  const now = Date.now();
  db().prepare('UPDATE social_accounts SET last_published_at = ?, last_error = NULL, updated_at = ? WHERE id = ?').run(now, now, id);
}

export function setSocialAccountError(id: string, error: string | null): void {
  db().prepare('UPDATE social_accounts SET last_error = ?, updated_at = ? WHERE id = ?').run(error, Date.now(), id);
}

export function deleteSocialAccount(id: string): void {
  db().prepare('DELETE FROM social_accounts WHERE id = ?').run(id);
  // Remove the account from every folder mapping as well.
  const folders = listSocialFolders();
  for (const folder of folders) {
    if (folder.accountIds.includes(id)) {
      saveSocialFolder({ ...folder, accountIds: folder.accountIds.filter((x) => x !== id) });
    }
  }
}

/* -------------------------------- Folders -------------------------------- */

interface FolderRow {
  id: string;
  name: string;
  description: string;
  account_ids_json: string;
  enabled: number;
  auto_publish: number;
  delay_seconds: number;
  jitter_seconds: number;
  start_delay_seconds: number;
  max_per_day: number;
  title_template: string;
  caption_template: string;
  extra_hashtags_json: string;
  created_at: number;
  updated_at: number;
}

function rowToFolder(row: FolderRow): SocialFolder {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    accountIds: parseJson<string[]>(row.account_ids_json, []).filter((x) => typeof x === 'string'),
    enabled: !!row.enabled,
    autoPublish: !!row.auto_publish,
    delaySeconds: row.delay_seconds,
    jitterSeconds: row.jitter_seconds,
    startDelaySeconds: row.start_delay_seconds,
    maxPerDay: row.max_per_day,
    titleTemplate: row.title_template,
    captionTemplate: row.caption_template,
    extraHashtags: parseJson<string[]>(row.extra_hashtags_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listSocialFolders(): SocialFolder[] {
  const rows = db().prepare('SELECT * FROM social_folders ORDER BY created_at ASC').all() as FolderRow[];
  return rows.map(rowToFolder);
}

export function getSocialFolder(id: string): SocialFolder | null {
  const row = db().prepare('SELECT * FROM social_folders WHERE id = ?').get(id) as FolderRow | undefined;
  return row ? rowToFolder(row) : null;
}

export function saveSocialFolder(input: SocialFolderInput): SocialFolder {
  const existing = input.id ? getSocialFolder(input.id) : null;
  if (input.id && !existing) throw new Error('Dossier introuvable.');
  const name = String(input.name ?? '').trim().slice(0, 80);
  if (!name) throw new Error('Le nom du dossier est requis.');
  const knownAccounts = new Set(listSocialAccounts().map((account) => account.id));
  const accountIds = Array.from(new Set((input.accountIds ?? []).filter((id) => knownAccounts.has(id))));
  const now = Date.now();
  const id = existing?.id ?? crypto.randomUUID();
  const folder: SocialFolder = {
    id,
    name,
    description: String(input.description ?? '').trim().slice(0, 500),
    accountIds,
    enabled: input.enabled !== false,
    autoPublish: input.autoPublish !== false,
    delaySeconds: clampInt(input.delaySeconds, 0, 604800, 60),
    jitterSeconds: clampInt(input.jitterSeconds, 0, 3600, 0),
    startDelaySeconds: clampInt(input.startDelaySeconds, 0, 86400, 0),
    maxPerDay: clampInt(input.maxPerDay, 0, 1000, 0),
    titleTemplate: String(input.titleTemplate ?? '{title}').slice(0, 500) || '{title}',
    captionTemplate: String(input.captionTemplate ?? '{hook}\n\n{hashtags}').slice(0, 5000),
    extraHashtags: normalizeHashtags(input.extraHashtags),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  db()
    .prepare(
      `INSERT INTO social_folders (id, name, description, account_ids_json, enabled, auto_publish, delay_seconds,
        jitter_seconds, start_delay_seconds, max_per_day, title_template, caption_template, extra_hashtags_json,
        created_at, updated_at)
       VALUES (@id, @name, @description, @accountIds, @enabled, @autoPublish, @delaySeconds, @jitterSeconds,
        @startDelaySeconds, @maxPerDay, @titleTemplate, @captionTemplate, @extraHashtags, @createdAt, @updatedAt)
       ON CONFLICT(id) DO UPDATE SET
        name=excluded.name, description=excluded.description, account_ids_json=excluded.account_ids_json,
        enabled=excluded.enabled, auto_publish=excluded.auto_publish, delay_seconds=excluded.delay_seconds,
        jitter_seconds=excluded.jitter_seconds, start_delay_seconds=excluded.start_delay_seconds,
        max_per_day=excluded.max_per_day, title_template=excluded.title_template,
        caption_template=excluded.caption_template, extra_hashtags_json=excluded.extra_hashtags_json,
        updated_at=excluded.updated_at`,
    )
    .run({
      id,
      name,
      description: folder.description,
      accountIds: JSON.stringify(accountIds),
      enabled: folder.enabled ? 1 : 0,
      autoPublish: folder.autoPublish ? 1 : 0,
      delaySeconds: folder.delaySeconds,
      jitterSeconds: folder.jitterSeconds,
      startDelaySeconds: folder.startDelaySeconds,
      maxPerDay: folder.maxPerDay,
      titleTemplate: folder.titleTemplate,
      captionTemplate: folder.captionTemplate,
      extraHashtags: JSON.stringify(folder.extraHashtags),
      createdAt: folder.createdAt,
      updatedAt: folder.updatedAt,
    });
  return folder;
}

export function deleteSocialFolder(id: string): void {
  db().prepare('UPDATE projects SET folder_id = NULL, updated_at = ? WHERE folder_id = ?').run(Date.now(), id);
  db().prepare('DELETE FROM social_folders WHERE id = ?').run(id);
}

export function countProjectsInSocialFolder(folderId: string): number {
  const row = db().prepare('SELECT COUNT(*) AS n FROM projects WHERE folder_id = ?').get(folderId) as { n: number };
  return row?.n ?? 0;
}

/* --------------------------------- Jobs ---------------------------------- */

interface JobRow {
  id: string;
  clip_id: string;
  project_id: string;
  account_id: string;
  folder_id: string | null;
  manual: number;
  status: string;
  scheduled_at: number;
  started_at: number | null;
  finished_at: number | null;
  attempts: number;
  error: string | null;
  remote_url: string | null;
  title: string;
  caption: string;
  created_at: number;
  updated_at: number;
  clip_name?: string;
  clip_title?: string;
  project_title?: string;
  thumbnail_path?: string | null;
  account_name?: string;
  platform?: string;
}

function rowToJob(row: JobRow): SocialJob {
  return {
    id: row.id,
    clipId: row.clip_id,
    projectId: row.project_id,
    accountId: row.account_id,
    folderId: row.folder_id,
    manual: !!row.manual,
    status: row.status as SocialJobStatus,
    scheduledAt: row.scheduled_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    attempts: row.attempts,
    error: row.error,
    remoteUrl: row.remote_url,
    title: row.title,
    caption: row.caption,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function jobViewSelect(): string {
  return `SELECT j.*, c.name AS clip_name, c.title AS clip_title, p.title AS project_title,
      c.thumbnail_path, a.name AS account_name, a.platform
    FROM social_jobs j
    JOIN clips c ON c.id = j.clip_id
    JOIN projects p ON p.id = j.project_id
    JOIN social_accounts a ON a.id = j.account_id`;
}

function rowToJobView(row: JobRow): SocialJobView {
  return {
    ...rowToJob(row),
    clipName: row.clip_name ?? '',
    clipTitle: row.clip_title ?? '',
    projectTitle: row.project_title ?? '',
    thumbnailPath: row.thumbnail_path ?? null,
    accountName: row.account_name ?? '',
    platform: (row.platform as SocialPlatformId) ?? 'webhook',
  };
}

export function listSocialJobs(limit = 300): SocialJobView[] {
  const rows = db()
    .prepare(`${jobViewSelect()} ORDER BY j.created_at DESC LIMIT ?`)
    .all(Math.max(1, Math.min(1000, Math.round(limit)))) as JobRow[];
  return rows.map(rowToJobView);
}

export function getSocialJob(id: string): SocialJob | null {
  const row = db().prepare('SELECT * FROM social_jobs WHERE id = ?').get(id) as JobRow | undefined;
  return row ? rowToJob(row) : null;
}

export function insertSocialJob(job: SocialJob): void {
  db()
    .prepare(
      `INSERT INTO social_jobs (id, clip_id, project_id, account_id, folder_id, manual, status, scheduled_at, started_at,
        finished_at, attempts, error, remote_url, title, caption, created_at, updated_at)
       VALUES (@id, @clipId, @projectId, @accountId, @folderId, @manual, @status, @scheduledAt, @startedAt, @finishedAt,
        @attempts, @error, @remoteUrl, @title, @caption, @createdAt, @updatedAt)`,
    )
    .run({ ...job, manual: job.manual ? 1 : 0 });
}

export function updateSocialJob(
  id: string,
  patch: Partial<Pick<SocialJob, 'status' | 'scheduledAt' | 'startedAt' | 'finishedAt' | 'attempts' | 'error' | 'remoteUrl'>>,
): void {
  const current = getSocialJob(id);
  if (!current) return;
  const next = { ...current, ...patch };
  db()
    .prepare(
      `UPDATE social_jobs SET status=@status, scheduled_at=@scheduledAt, started_at=@startedAt,
        finished_at=@finishedAt, attempts=@attempts, error=@error, remote_url=@remoteUrl, updated_at=@updatedAt
       WHERE id=@id`,
    )
    .run({
      id,
      status: next.status,
      scheduledAt: next.scheduledAt,
      startedAt: next.startedAt,
      finishedAt: next.finishedAt,
      attempts: next.attempts,
      error: next.error,
      remoteUrl: next.remoteUrl,
      updatedAt: Date.now(),
    });
}

export function hasBlockingSocialJob(clipId: string, accountId: string): boolean {
  const row = db()
    .prepare(
      `SELECT 1 AS found FROM social_jobs
       WHERE clip_id = ? AND account_id = ? AND status IN ('scheduled','publishing','published') LIMIT 1`,
    )
    .get(clipId, accountId) as { found: number } | undefined;
  return !!row;
}

export function latestSocialJobAt(accountId: string): number {
  const row = db()
    .prepare(
      `SELECT MAX(CASE WHEN status = 'published' THEN COALESCE(finished_at, scheduled_at) ELSE scheduled_at END) AS t
       FROM social_jobs WHERE account_id = ? AND status IN ('scheduled','publishing','published')`,
    )
    .get(accountId) as { t: number | null } | undefined;
  return Number(row?.t ?? 0) || 0;
}

export function getDueSocialJobs(now: number, limit = 3, manualOnly = false): SocialJob[] {
  const rows = db()
    .prepare(
      `SELECT * FROM social_jobs WHERE status = 'scheduled' AND scheduled_at <= ?
       ${manualOnly ? 'AND manual = 1' : ''}
       ORDER BY scheduled_at ASC LIMIT ?`,
    )
    .all(now, Math.max(1, Math.min(20, limit))) as JobRow[];
  return rows.map(rowToJob);
}

export function countPublishedForAccountSince(accountId: string, since: number): number {
  const row = db()
    .prepare(
      `SELECT COUNT(*) AS n FROM social_jobs
       WHERE account_id = ? AND status = 'published' AND COALESCE(finished_at, scheduled_at) >= ?`,
    )
    .get(accountId, since) as { n: number } | undefined;
  return row?.n ?? 0;
}

export function recoverInterruptedPublishing(): number {
  const result = db()
    .prepare("UPDATE social_jobs SET status = 'scheduled', started_at = NULL, error = 'Publication interrompue, nouvelle tentative.', updated_at = ? WHERE status = 'publishing'")
    .run(Date.now());
  return result.changes;
}

export function countSocialJobsByStatus(status: SocialJobStatus): number {
  const row = db().prepare('SELECT COUNT(*) AS n FROM social_jobs WHERE status = ?').get(status) as { n: number } | undefined;
  return row?.n ?? 0;
}

export function logSocialStoreError(context: string, err: unknown): void {
  log('error', 'social', context, err);
}
