import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { shell } from 'electron';
import {
  ACCOUNT_CONFIG,
  accountPageUrl,
  accountSiteUrl,
  extensionPageUrl,
} from '../shared/account-config';
import { getSocialPlatform, isSocialPlatformId, socialText } from '../shared/social';
import type {
  AccountActionResult,
  AccountPendingConnection,
  AccountState,
  AccountSyncResult,
  AccountUser,
  Locale,
  SocialPlatformId,
} from '../shared/types';
import { broadcast } from './events';
import { log } from './logger';
import { getPaths } from './paths';
import { getSettings } from './settings';
import { decryptSecrets, encryptSecrets } from './social/secrets';
import { getSocialAccount } from './social/store';
import { publishing } from './social/publishing';

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AccountUser;
}

interface StoredAccountFile {
  blob: string;
  expiresAt: number;
  user: AccountUser;
}

interface SyncEntry {
  accountId: string;
  platform: string;
  hash: string;
}

interface SyncMap {
  connections: Record<string, SyncEntry>;
}

interface SupabaseUser {
  id?: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

interface SupabaseSessionResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  user?: SupabaseUser;
  session?: SupabaseSessionResponse | null;
  msg?: string;
  error_description?: string;
  message?: string;
}

interface RemoteConnectionRow {
  id?: string;
  platform?: string;
  name?: string | null;
  username?: string | null;
  external_id?: string | null;
  status?: string | null;
  fields?: Record<string, unknown> | null;
  missing?: unknown;
  updated_at?: string | null;
}

function resolveConfig(): { url: string; key: string } {
  const url = String(process.env.CLIPFORGE_SUPABASE_URL || ACCOUNT_CONFIG.supabaseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  const key = String(process.env.CLIPFORGE_SUPABASE_ANON_KEY || ACCOUNT_CONFIG.supabaseAnonKey || '').trim();
  return { url, key };
}

function mapUser(raw: SupabaseUser | undefined | null): AccountUser | null {
  if (!raw || !raw.id) return null;
  const meta = raw.user_metadata ?? {};
  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const value = meta[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };
  return {
    id: String(raw.id),
    email: typeof raw.email === 'string' ? raw.email : '',
    name: pick('full_name', 'name', 'user_name'),
    avatarUrl: pick('avatar_url', 'picture'),
  };
}

function mapSession(raw: SupabaseSessionResponse | null | undefined): StoredSession | null {
  if (!raw) return null;
  const payload = raw.session && raw.session.access_token ? raw.session : raw;
  if (!payload.access_token || !payload.refresh_token) return null;
  const user = mapUser(payload.user);
  if (!user) return null;
  const expiresAt =
    typeof payload.expires_at === 'number'
      ? payload.expires_at
      : Math.floor(Date.now() / 1000) + (typeof payload.expires_in === 'number' ? payload.expires_in : 3600);
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt,
    user,
  };
}

function supabaseError(status: number, data: unknown, fallback: string): string {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    for (const key of ['error_description', 'msg', 'message', 'error']) {
      const value = obj[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return `${fallback} (${status})`;
}

function connectionHash(row: RemoteConnectionRow): string {
  return crypto
    .createHash('sha1')
    .update(
      JSON.stringify({
        platform: row.platform ?? '',
        name: row.name ?? '',
        username: row.username ?? '',
        status: row.status ?? '',
        fields: row.fields ?? {},
        updated_at: row.updated_at ?? '',
      }),
    )
    .digest('hex');
}

const CALLBACK_HTML_OK = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ClipForge — Connexion réussie</title>
<style>html,body{margin:0;height:100%;background:#0f0e12;color:#f7f3ee;font-family:'Segoe UI',system-ui,sans-serif;display:grid;place-items:center}main{text-align:center;padding:40px;max-width:460px}.badge{width:64px;height:64px;border-radius:50%;background:linear-gradient(145deg,#ff9a5c,#ec5c25);display:grid;place-items:center;margin:0 auto 22px;font-size:30px;color:#fff}h1{font-size:26px;margin:0 0 10px;letter-spacing:-.02em}p{color:#b5aca1;line-height:1.55;margin:0}</style></head>
<body><main><div class="badge">✓</div><h1>Connexion réussie.</h1><p>Votre compte ClipForge est maintenant lié à l'application. Vous pouvez fermer cet onglet et revenir dans ClipForge.</p></main></body></html>`;

const CALLBACK_HTML_ERROR = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ClipForge — Connexion impossible</title>
<style>html,body{margin:0;height:100%;background:#0f0e12;color:#f7f3ee;font-family:'Segoe UI',system-ui,sans-serif;display:grid;place-items:center}main{text-align:center;padding:40px;max-width:460px}.badge{width:64px;height:64px;border-radius:50%;background:#2a2328;display:grid;place-items:center;margin:0 auto 22px;font-size:30px;color:#ff7a45}h1{font-size:26px;margin:0 0 10px}p{color:#b5aca1;line-height:1.55;margin:0}</style></head>
<body><main><div class="badge">!</div><h1>Connexion impossible.</h1><p>La connexion a été annulée ou la session a expiré. Revenez dans ClipForge et relancez la connexion.</p></main></body></html>`;

class AccountManager {
  private session: StoredSession | null = null;
  private loaded = false;
  private browser: {
    server: http.Server;
    port: number;
    state: string;
    timer: NodeJS.Timeout;
    settled: boolean;
  } | null = null;
  private syncTimer: NodeJS.Timeout | null = null;
  private syncing = false;

  init(): void {
    this.load();
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = setInterval(() => {
      if (this.isSignedIn()) {
        void this.syncExtension().then((result) => {
          if (result.ok && (result.imported.length > 0 || result.updated.length > 0)) {
            log('info', 'account', `Extension sync: ${result.imported.length} imported, ${result.updated.length} updated`);
          }
        }).catch((err) => log('warn', 'account', 'Background extension sync failed', err));
      }
    }, 90_000);
    this.syncTimer.unref?.();
  }

  shutdown(): void {
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    this.cancelBrowserSignIn();
  }

  private accountFile(): string {
    return path.join(getPaths().userData, 'account.json');
  }

  private syncFile(): string {
    return path.join(getPaths().userData, 'extension-sync.json');
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const file = this.accountFile();
      if (!fs.existsSync(file)) return;
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as StoredAccountFile;
      if (!raw?.blob || !raw.user?.id) return;
      const secrets = decryptSecrets(raw.blob);
      if (!secrets.accessToken || !secrets.refreshToken) return;
      this.session = {
        accessToken: secrets.accessToken,
        refreshToken: secrets.refreshToken,
        expiresAt: Number(raw.expiresAt) || 0,
        user: raw.user,
      };
    } catch (err) {
      log('warn', 'account', 'Could not load stored account session', err);
      this.session = null;
    }
  }

  private persist(): void {
    const file = this.accountFile();
    if (!this.session) {
      try {
        if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      } catch {
        // ignore
      }
      return;
    }
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const payload: StoredAccountFile = {
        blob: encryptSecrets({
          accessToken: this.session.accessToken,
          refreshToken: this.session.refreshToken,
        }),
        expiresAt: this.session.expiresAt,
        user: this.session.user,
      };
      fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
    } catch (err) {
      log('warn', 'account', 'Could not persist account session', err);
    }
  }

  private setSession(session: StoredSession | null): void {
    this.session = session;
    this.persist();
    this.emit();
  }

  isSignedIn(): boolean {
    this.load();
    return Boolean(this.session);
  }

  state(): AccountState {
    this.load();
    const config = resolveConfig();
    return {
      configured: Boolean(config.url && config.key),
      siteUrl: accountSiteUrl(),
      accountPageUrl: accountPageUrl(),
      extensionPageUrl: extensionPageUrl(),
      signedIn: Boolean(this.session),
      user: this.session?.user ?? null,
      expiresAt: this.session?.expiresAt ?? null,
      browserPending: Boolean(this.browser),
    };
  }

  emit(): void {
    broadcast('account:update', this.state());
  }

  private requireConfig(): { url: string; key: string } {
    const config = resolveConfig();
    if (!config.url || !config.key) {
      throw new Error('Comptes ClipForge non configurés : renseignez Supabase dans src/shared/account-config.ts.');
    }
    return config;
  }

  private async authRequest(
    method: 'GET' | 'POST',
    endpoint: string,
    options: { body?: unknown; token?: string } = {},
  ): Promise<unknown> {
    const config = this.requireConfig();
    const headers: Record<string, string> = {
      apikey: config.key,
      Accept: 'application/json',
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    let response: Response;
    try {
      response = await fetch(`${config.url}${endpoint}`, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      throw new Error('Impossible de joindre le serveur des comptes ClipForge. Vérifiez votre connexion Internet.');
    }
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      throw new Error(supabaseError(response.status, data, `Erreur du serveur des comptes (${response.status})`));
    }
    return data;
  }

  async signIn(email: string, password: string): Promise<AccountActionResult> {
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const cleanPassword = String(password ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, message: 'Adresse e-mail invalide.' };
    }
    if (cleanPassword.length < 6) {
      return { ok: false, message: 'Le mot de passe doit contenir au moins 6 caractères.' };
    }
    try {
      const data = (await this.authRequest('POST', '/auth/v1/token?grant_type=password', {
        body: { email: cleanEmail, password: cleanPassword },
      })) as SupabaseSessionResponse;
      const session = mapSession(data);
      if (!session) return { ok: false, message: 'Réponse de connexion invalide.' };
      this.setSession(session);
      void this.syncExtension().catch(() => undefined);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  async signUp(email: string, password: string): Promise<AccountActionResult> {
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const cleanPassword = String(password ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, message: 'Adresse e-mail invalide.' };
    }
    if (cleanPassword.length < 6) {
      return { ok: false, message: 'Le mot de passe doit contenir au moins 6 caractères.' };
    }
    try {
      const data = (await this.authRequest('POST', '/auth/v1/signup', {
        body: { email: cleanEmail, password: cleanPassword },
      })) as SupabaseSessionResponse;
      const session = mapSession(data);
      if (session) {
        this.setSession(session);
        void this.syncExtension().catch(() => undefined);
        return { ok: true };
      }
      if (data?.msg || data?.message) {
        return { ok: false, message: String(data.msg || data.message) };
      }
      return { ok: true, needsConfirmation: true };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  async signOut(): Promise<void> {
    const token = this.session?.accessToken;
    this.cancelBrowserSignIn();
    this.session = null;
    this.persist();
    this.emit();
    if (token) {
      try {
        await this.authRequest('POST', '/auth/v1/logout', { token });
      } catch {
        // Local sign-out is what matters; the remote token expires on its own.
      }
    }
  }

  private async fetchUser(accessToken: string): Promise<AccountUser | null> {
    const data = (await this.authRequest('GET', '/auth/v1/user', { token: accessToken })) as SupabaseUser;
    return mapUser(data);
  }

  /** Opens the ClipForge site and waits for the session to come back on a loopback port. */
  async startBrowserSignIn(): Promise<AccountActionResult> {
    try {
      this.requireConfig();
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
    this.cancelBrowserSignIn();
    const state = crypto.randomBytes(16).toString('hex');
    const server = http.createServer((req, res) => {
      const current = this.browser;
      if (!current) {
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(CALLBACK_HTML_ERROR);
        return;
      }
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${current.port}`);
      if (url.pathname !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const send = (ok: boolean): void => {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(ok ? CALLBACK_HTML_OK : CALLBACK_HTML_ERROR);
      };
      if (url.searchParams.get('state') !== current.state) {
        send(false);
        return;
      }
      const accessToken = url.searchParams.get('access_token') ?? '';
      const refreshToken = url.searchParams.get('refresh_token') ?? '';
      const expiresAt = Number(url.searchParams.get('expires_at')) || Math.floor(Date.now() / 1000) + 3600;
      if (!accessToken || !refreshToken) {
        send(false);
        this.finishBrowser(null);
        return;
      }
      void this.fetchUser(accessToken)
        .then((user) => {
          if (!user) {
            send(false);
            this.finishBrowser(null);
            return;
          }
          send(true);
          this.finishBrowser({ accessToken, refreshToken, expiresAt, user });
        })
        .catch((err) => {
          log('warn', 'account', 'Browser sign-in user lookup failed', err);
          send(false);
          this.finishBrowser(null);
        });
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => resolve());
      });
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const timer = setTimeout(() => this.finishBrowser(null), 5 * 60 * 1000);
    timer.unref?.();
    this.browser = { server, port, state, timer, settled: false };
    this.emit();
    const target = `${accountPageUrl()}?app=1&port=${port}&state=${encodeURIComponent(state)}`;
    try {
      await shell.openExternal(target);
    } catch (err) {
      this.finishBrowser(null);
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
    return { ok: true };
  }

  private finishBrowser(session: StoredSession | null): void {
    const current = this.browser;
    if (!current || current.settled) return;
    current.settled = true;
    this.browser = null;
    clearTimeout(current.timer);
    try {
      current.server.close();
    } catch {
      // ignore
    }
    if (session) {
      this.setSession(session);
      void this.syncExtension().catch(() => undefined);
    } else {
      this.emit();
    }
  }

  cancelBrowserSignIn(): void {
    if (this.browser) this.finishBrowser(null);
  }

  private async refreshAccessToken(): Promise<string> {
    const current = this.session;
    if (!current) throw new Error('Aucun compte connecté.');
    if (current.expiresAt - 60 > Math.floor(Date.now() / 1000)) return current.accessToken;
    try {
      const data = (await this.authRequest('POST', '/auth/v1/token?grant_type=refresh_token', {
        body: { refresh_token: current.refreshToken },
      })) as SupabaseSessionResponse;
      const next = mapSession(data);
      if (!next) throw new Error('Session expirée.');
      // Some providers do not resend the user object on refresh.
      if (!next.user.email && current.user.email) next.user = { ...next.user, ...current.user };
      this.setSession(next);
      return next.accessToken;
    } catch (err) {
      this.setSession(null);
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  private async restRequest(
    method: 'GET' | 'POST',
    endpoint: string,
    body?: unknown,
    prefer?: string,
  ): Promise<unknown> {
    const config = this.requireConfig();
    const doFetch = async (token: string): Promise<Response> => {
      const headers: Record<string, string> = {
        apikey: config.key,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (prefer) headers.Prefer = prefer;
      return fetch(`${config.url}${endpoint}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    };
    let token = await this.refreshAccessToken();
    let response: Response;
    try {
      response = await doFetch(token);
      if (response.status === 401) {
        this.session = this.session ? { ...this.session, expiresAt: 0 } : null;
        token = await this.refreshAccessToken();
        response = await doFetch(token);
      }
    } catch (err) {
      if (err instanceof Error && err.message) throw err;
      throw new Error('Impossible de joindre le serveur des comptes ClipForge.');
    }
    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      throw new Error(supabaseError(response.status, data, 'Erreur du serveur des comptes'));
    }
    return data;
  }

  private loadSyncMap(): SyncMap {
    try {
      const raw = JSON.parse(fs.readFileSync(this.syncFile(), 'utf8')) as SyncMap;
      if (raw && raw.connections && typeof raw.connections === 'object') return raw;
    } catch {
      // new map
    }
    return { connections: {} };
  }

  private saveSyncMap(map: SyncMap): void {
    try {
      fs.writeFileSync(this.syncFile(), JSON.stringify(map, null, 2), 'utf8');
    } catch (err) {
      log('warn', 'account', 'Could not persist extension sync map', err);
    }
  }

  private locale(): Locale {
    return getSettings().language;
  }

  /**
   * Pulls the connections created from the Chrome extension (Supabase table
   * `social_connections`) and turns the complete ones into local accounts.
   */
  async syncExtension(): Promise<AccountSyncResult> {
    const empty: AccountSyncResult = { ok: true, imported: [], updated: [], pending: [] };
    if (!this.isSignedIn()) return { ...empty, ok: false, message: 'not_signed_in' };
    if (this.syncing) return { ...empty, message: 'already_syncing' };
    this.syncing = true;
    try {
      const rows = (await this.restRequest(
        'GET',
        '/rest/v1/social_connections?select=*&order=updated_at.desc',
      )) as RemoteConnectionRow[];
      const list = Array.isArray(rows) ? rows : [];
      const map = this.loadSyncMap();
      const result: AccountSyncResult = { ok: true, imported: [], updated: [], pending: [] };
      let touched = false;
      for (const row of list) {
        const platformId = row.platform;
        if (!platformId || !isSocialPlatformId(platformId)) continue;
        const platform = getSocialPlatform(platformId);
        if (!platform) continue;
        const hash = connectionHash(row);
        const rawFields = row.fields && typeof row.fields === 'object' ? row.fields : {};
        const fields: Record<string, string> = {};
        for (const [key, value] of Object.entries(rawFields)) {
          if (typeof value === 'string' && value.trim()) fields[key] = value.trim().slice(0, 2000);
        }
        const missingKeys = platform.fields
          .filter((field) => field.required && !fields[field.key])
          .map((field) => field.key);
        const displayName =
          String(row.name ?? '').trim() ||
          (row.username ? `@${String(row.username).replace(/^@/, '')}` : '') ||
          platform.name;
        const connId = String(row.id ?? `${platformId}:${row.external_id ?? displayName}`);
        if (missingKeys.length > 0) {
          result.pending.push({
            platform: platformId as SocialPlatformId,
            name: displayName,
            status: String(row.status ?? 'detected'),
            missing: missingKeys.map((key) => {
              const def = platform.fields.find((f) => f.key === key);
              return def ? socialText(def.label, this.locale()) : key;
            }),
          });
          continue;
        }
        const existing = map.connections[connId];
        const localAccount = existing ? getSocialAccount(existing.accountId) : null;
        if (existing && localAccount && existing.hash === hash) continue;
        try {
          if (existing && localAccount) {
            publishing.saveAccount({
              id: existing.accountId,
              platform: platformId as SocialPlatformId,
              name: displayName,
              fields,
            });
            result.updated.push(displayName);
          } else {
            const saved = publishing.saveAccount({
              platform: platformId as SocialPlatformId,
              name: displayName,
              fields,
            });
            map.connections[connId] = { accountId: saved.id, platform: platformId, hash };
            result.imported.push(displayName);
          }
          touched = true;
        } catch (err) {
          result.pending.push({
            platform: platformId as SocialPlatformId,
            name: displayName,
            status: 'error',
            missing: [err instanceof Error ? err.message : String(err)],
          });
        }
      }
      // Drop map entries whose local account was deleted by the user.
      for (const [connId, entry] of Object.entries(map.connections)) {
        if (!getSocialAccount(entry.accountId)) {
          delete map.connections[connId];
          touched = true;
        }
      }
      if (touched) this.saveSyncMap(map);
      if (result.imported.length > 0 || result.updated.length > 0) {
        broadcast('data:changed', { kind: 'social' });
      }
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log('warn', 'account', 'Extension sync failed', err);
      return { ok: false, imported: [], updated: [], pending: [], message };
    } finally {
      this.syncing = false;
    }
  }

  async openSite(target: string): Promise<void> {
    let url = accountPageUrl();
    if (target === 'extension') url = extensionPageUrl();
    await shell.openExternal(url);
  }
}

export const account = new AccountManager();
