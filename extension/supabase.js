/**
 * Petit client Supabase (GoTrue + PostgREST) pour l'extension Chrome.
 * Aucune dépendance externe : fetch natif + chrome.storage.local.
 */
import { CONFIG } from './config.js';

const STORAGE_SESSION = 'cf_session';
const STORAGE_VERIFIER = 'cf_oauth_verifier';

let providersCache = null;

export function configReady() {
  return Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
}

/** Fournisseurs OAuth réellement activés dans Supabase (cache mémoire). */
export async function getEnabledProviders() {
  if (providersCache) return providersCache;
  if (!configReady()) return { google: false };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(`${baseUrl()}/auth/v1/settings`, {
      headers: { apikey: CONFIG.supabaseAnonKey, Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return { google: false };
    const data = await response.json();
    const providers = { google: Boolean(data && data.external && data.external.google) };
    providersCache = providers;
    return providers;
  } catch {
    return { google: false };
  }
}

function baseUrl() {
  return String(CONFIG.supabaseUrl || '').replace(/\/+$/, '');
}

export function mapUser(raw) {
  if (!raw || !raw.id) return null;
  const meta = raw.user_metadata || {};
  const pick = (...keys) => {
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

export function mapSession(raw) {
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
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: expiresAt,
    user,
  };
}

function errorMessage(status, data, fallback) {
  if (data && typeof data === 'object') {
    for (const key of ['error_description', 'msg', 'message', 'error']) {
      if (typeof data[key] === 'string' && data[key].trim()) return data[key].trim();
    }
  }
  return `${fallback} (${status})`;
}

async function authRequest(method, endpoint, { body, token } = {}) {
  if (!configReady()) {
    throw new Error('Comptes ClipForge non configurés : renseignez Supabase dans extension/config.js.');
  }
  const headers = { apikey: CONFIG.supabaseAnonKey, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${baseUrl()}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Impossible de joindre le serveur des comptes ClipForge.');
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) throw new Error(errorMessage(response.status, data, 'Erreur du serveur des comptes'));
  return data;
}

export async function getSession() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_SESSION);
    return stored[STORAGE_SESSION] || null;
  } catch {
    return null;
  }
}

export async function saveSession(session) {
  await chrome.storage.local.set({ [STORAGE_SESSION]: session });
}

export async function clearSession() {
  await chrome.storage.local.remove(STORAGE_SESSION);
}

export async function refreshSession(session) {
  if (!session || !session.refresh_token) return null;
  const data = await authRequest('POST', '/auth/v1/token?grant_type=refresh_token', {
    body: { refresh_token: session.refresh_token },
  });
  const next = mapSession(data);
  if (!next) return null;
  if (!next.user.email && session.user && session.user.email) next.user = { ...next.user, ...session.user };
  await saveSession(next);
  return next;
}

/** Retourne une session valide (rafraîchie si besoin) ou null. */
export async function ensureSession() {
  let session = await getSession();
  if (!session || !configReady()) return session && configReady() ? session : null;
  if (session.expires_at - 60 <= Math.floor(Date.now() / 1000)) {
    try {
      session = await refreshSession(session);
    } catch {
      await clearSession();
      return null;
    }
  }
  return session;
}

export async function signIn(email, password) {
  if (!configReady()) return { ok: false, message: 'config_missing' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return { ok: false, message: 'Adresse e-mail invalide.' };
  if (String(password || '').length < 6) return { ok: false, message: '6 caractères minimum pour le mot de passe.' };
  try {
    const data = await authRequest('POST', '/auth/v1/token?grant_type=password', {
      body: { email: cleanEmail, password },
    });
    const session = mapSession(data);
    if (!session) return { ok: false, message: 'Réponse de connexion invalide.' };
    await saveSession(session);
    return { ok: true, session };
  } catch (err) {
    return { ok: false, message: err && err.message ? err.message : String(err) };
  }
}

export async function signUp(email, password) {
  if (!configReady()) return { ok: false, message: 'config_missing' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return { ok: false, message: 'Adresse e-mail invalide.' };
  if (String(password || '').length < 6) return { ok: false, message: '6 caractères minimum pour le mot de passe.' };
  try {
    const data = await authRequest('POST', '/auth/v1/signup', { body: { email: cleanEmail, password } });
    const session = mapSession(data);
    if (session) {
      await saveSession(session);
      return { ok: true, session };
    }
    if (data && (data.msg || data.message)) return { ok: false, message: String(data.msg || data.message) };
    return { ok: true, needsConfirmation: true };
  } catch (err) {
    return { ok: false, message: err && err.message ? err.message : String(err) };
  }
}

export async function signOut() {
  const session = await getSession();
  await clearSession();
  if (session && session.access_token && configReady()) {
    try {
      await authRequest('POST', '/auth/v1/logout', { token: session.access_token });
    } catch {
      // jeton expiré ou hors ligne : la déconnexion locale suffit
    }
  }
}

function base64Url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function createPkce() {
  const random = new Uint8Array(32);
  crypto.getRandomValues(random);
  const verifier = base64Url(random);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(digest) };
}

/** Connexion OAuth Supabase (Google, etc.) via chrome.identity.launchWebAuthFlow. */
export async function signInWithProvider(provider) {
  if (!configReady()) return { ok: false, message: 'config_missing' };
  const providers = await getEnabledProviders();
  if (!providers[provider]) return { ok: false, message: 'provider_disabled' };
  try {
    const { verifier, challenge } = await createPkce();
    await chrome.storage.local.set({ [STORAGE_VERIFIER]: verifier });
    const redirectTo = chrome.identity.getRedirectURL('clipforge');
    const url =
      `${baseUrl()}/auth/v1/authorize?provider=${encodeURIComponent(provider)}` +
      `&redirect_to=${encodeURIComponent(redirectTo)}` +
      `&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=s256`;
    const resultUrl = await new Promise((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({ url, interactive: true }, (callbackUrl) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(callbackUrl);
      });
    });
    const parsed = new URL(resultUrl);
    const error = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');
    if (error) return { ok: false, message: error };
    const code = parsed.searchParams.get('code');
    if (!code) return { ok: false, message: 'Code OAuth manquant.' };
    const data = await authRequest('POST', '/auth/v1/token?grant_type=pkce', {
      body: { auth_code: code, code_verifier: verifier },
    });
    const session = mapSession(data);
    if (!session) return { ok: false, message: 'Réponse de connexion invalide.' };
    await saveSession(session);
    return { ok: true, session };
  } catch (err) {
    return { ok: false, message: err && err.message ? err.message : String(err) };
  } finally {
    try {
      await chrome.storage.local.remove(STORAGE_VERIFIER);
    } catch {
      // ignore
    }
  }
}

async function restRequest(method, endpoint, body, prefer) {
  let session = await ensureSession();
  if (!session) throw new Error('not_signed_in');
  const doFetch = async (token) => {
    const headers = {
      apikey: CONFIG.supabaseAnonKey,
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (prefer) headers.Prefer = prefer;
    return fetch(`${baseUrl()}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };
  let response = await doFetch(session.access_token);
  if (response.status === 401) {
    session = await refreshSession(session);
    if (!session) throw new Error('not_signed_in');
    response = await doFetch(session.access_token);
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) throw new Error(errorMessage(response.status, data, 'Erreur Supabase'));
  return data;
}

const TABLE = '/rest/v1/social_connections';

/** Enregistre (ou met à jour) une connexion réseau dans le compte ClipForge. */
export async function upsertConnection(record) {
  const session = await ensureSession();
  if (!session) throw new Error('not_signed_in');
  const row = {
    user_id: session.user.id,
    platform: record.platform,
    name: record.name || '',
    username: record.username || null,
    external_id: record.external_id || null,
    status: record.status || 'detected',
    fields: record.fields || {},
    missing: record.missing || [],
    source: 'extension',
    updated_at: new Date().toISOString(),
  };
  return restRequest('POST', `${TABLE}?on_conflict=user_id,platform`, row, 'resolution=merge-duplicates,return=representation');
}

export async function deleteConnection(platform) {
  const session = await ensureSession();
  if (!session) throw new Error('not_signed_in');
  const userId = encodeURIComponent(session.user.id);
  const plat = encodeURIComponent(platform);
  return restRequest('DELETE', `${TABLE}?user_id=eq.${userId}&platform=eq.${plat}`);
}

export { restRequest };
