/**
 * ClipForge — service worker de l'extension Chrome.
 * - Authentifie l'utilisateur (compte ClipForge / Supabase)
 * - Connecte un réseau en un clic : OAuth officiel si configuré, sinon
 *   ouverture du réseau + détection automatique de la session (cookies + page)
 * - Enregistre la connexion dans le compte ClipForge (table social_connections)
 */
import { CONFIG } from './config.js';
import { NETWORKS, getNetwork, missingFields } from './networks.js';
import {
  clearSession,
  configReady,
  ensureSession,
  getEnabledProviders,
  getSession,
  saveSession,
  signIn,
  signInWithProvider,
  signUp,
  signOut,
  upsertConnection,
  deleteConnection,
} from './supabase.js';

const STORAGE_CONNECTIONS = 'cf_connections';
const STORAGE_WAITING = 'cf_waiting';
const STORAGE_NET_OAUTH = 'cf_net_oauth';

const watchers = new Map();

/* ------------------------------ Chrome helpers ----------------------------- */

const tabsQuery = (query) => new Promise((resolve) => chrome.tabs.query(query, (tabs) => resolve(tabs || [])));
const tabsCreate = (options) => new Promise((resolve) => chrome.tabs.create(options, (tab) => resolve(tab)));
const tabsGet = (id) =>
  new Promise((resolve) => {
    chrome.tabs.get(id, (tab) => resolve(chrome.runtime.lastError ? null : tab || null));
  });
const tabsSend = (id, message) =>
  new Promise((resolve) => {
    chrome.tabs.sendMessage(id, message, (response) => resolve(chrome.runtime.lastError ? null : response || null));
  });
const tabsUpdate = (id, options) => new Promise((resolve) => chrome.tabs.update(id, options, (tab) => resolve(tab || null)));
const cookiesGetAll = (details) => new Promise((resolve) => chrome.cookies.getAll(details, (list) => resolve(list || [])));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function storageGet(key, fallback) {
  try {
    const data = await chrome.storage.local.get(key);
    return data[key] === undefined ? fallback : data[key];
  } catch {
    return fallback;
  }
}

async function storageSet(key, value) {
  try {
    await chrome.storage.local.set({ [key]: value });
  } catch {
    // ignore
  }
}

async function getConnections() {
  const value = await storageGet(STORAGE_CONNECTIONS, {});
  return value && typeof value === 'object' ? value : {};
}

async function setConnection(record) {
  const connections = await getConnections();
  connections[record.platform] = record;
  await storageSet(STORAGE_CONNECTIONS, connections);
  return connections;
}

async function removeConnection(platform) {
  const connections = await getConnections();
  delete connections[platform];
  await storageSet(STORAGE_CONNECTIONS, connections);
}

function oauthConfigured(network) {
  const cfg = CONFIG.oauth && CONFIG.oauth[network.id];
  return Boolean(cfg && cfg.clientId && cfg.authorizeUrl && cfg.tokenUrl);
}

async function getWaiting() {
  const value = await storageGet(STORAGE_WAITING, {});
  return value && typeof value === 'object' ? value : {};
}

async function setWaiting(platform, value) {
  const waiting = await getWaiting();
  if (value) waiting[platform] = value;
  else delete waiting[platform];
  await storageSet(STORAGE_WAITING, waiting);
  notifyPopup();
}

function notifyPopup(extra = {}) {
  try {
    chrome.runtime.sendMessage({ type: 'cf:push', ...extra }).catch(() => undefined);
  } catch {
    // pas de popup ouvert
  }
}

async function signalSuccess() {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: '#EC5C25' });
    await chrome.action.setBadgeText({ text: '✓' });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: '' }).catch(() => undefined);
    }, 9000);
  } catch {
    // ignore
  }
}

/* --------------------------------- Probing --------------------------------- */

async function probeTab(network, tabId) {
  const cookies = [];
  const seen = new Set();
  for (const domain of network.cookieDomains) {
    const list = await cookiesGetAll({ domain });
    for (const cookie of list) {
      const key = `${cookie.domain}|${cookie.name}|${cookie.path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cookies.push({ name: cookie.name, value: cookie.value, domain: cookie.domain });
    }
  }
  let dom = await tabsSend(tabId, { type: 'cf:detect' });
  if (!dom) {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['detect.js'] });
      await sleep(180);
      dom = await tabsSend(tabId, { type: 'cf:detect' });
    } catch {
      dom = null;
    }
  }
  const detected = network.detect(cookies, dom || {});
  const fields = detected.fields && typeof detected.fields === 'object' ? detected.fields : {};
  const missing = missingFields(network, fields);
  const username = detected.username || '';
  const name = String(detected.name || '').trim() || (username ? `@${username}` : network.name);
  return {
    loggedIn: Boolean(detected.loggedIn),
    fields,
    missing,
    username: username || null,
    name,
    externalId: detected.externalId || null,
  };
}

async function finishConnection(network, probe) {
  const record = {
    platform: network.id,
    name: probe.name,
    username: probe.username,
    external_id: probe.externalId,
    status: probe.missing.length === 0 ? 'ready' : 'detected',
    fields: probe.fields,
    missing: probe.missing,
    logged_in: true,
    source: 'extension',
    updated_at: new Date().toISOString(),
    synced: false,
  };
  await setConnection(record);
  await setWaiting(network.id, null);
  try {
    await upsertConnection(record);
    record.synced = true;
    record.sync_error = null;
    await setConnection(record);
  } catch (err) {
    record.sync_error = err && err.message ? err.message : String(err);
    await setConnection(record);
  }
  await signalSuccess();
  notifyPopup({ event: 'result', ok: true, platform: network.id, connection: record });
  return record;
}

async function flushConnections() {
  const session = await ensureSession();
  if (!session) return;
  const connections = await getConnections();
  let changed = false;
  for (const record of Object.values(connections)) {
    if (record.synced) continue;
    try {
      await upsertConnection(record);
      record.synced = true;
      record.sync_error = null;
      changed = true;
    } catch (err) {
      record.sync_error = err && err.message ? err.message : String(err);
      changed = true;
    }
  }
  if (changed) await storageSet(STORAGE_CONNECTIONS, connections);
}

function waitForTabComplete(tabId, timeoutMs) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.tabs.onRemoved.removeListener(onRemoved);
      resolve(ok);
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === 'complete') finish(true);
    };
    const onRemoved = (id) => {
      if (id === tabId) finish(false);
    };
    const timer = setTimeout(() => finish(true), timeoutMs);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.onRemoved.addListener(onRemoved);
  });
}

function watchTab(network, tabId) {
  if (watchers.has(tabId)) return;
  const startedAt = Date.now();
  const stop = (notify) => {
    const handle = watchers.get(tabId);
    if (handle) {
      clearInterval(handle.interval);
      chrome.tabs.onRemoved.removeListener(handle.onRemoved);
    }
    watchers.delete(tabId);
    if (notify) void setWaiting(network.id, null);
  };
  const onRemoved = (id) => {
    if (id === tabId) stop(true);
  };
  const interval = setInterval(async () => {
    const tab = await tabsGet(tabId);
    if (!tab) {
      stop(true);
      return;
    }
    if (Date.now() - startedAt > 3 * 60 * 1000) {
      stop(true);
      notifyPopup({ event: 'result', ok: false, platform: network.id, error: 'timeout' });
      return;
    }
    if (tab.status !== 'complete') return;
    try {
      const probe = await probeTab(network, tabId);
      if (probe.loggedIn) {
        stop(false);
        await finishConnection(network, probe);
      }
    } catch {
      // on retentera au prochain tour
    }
  }, 2600);
  watchers.set(tabId, { interval, onRemoved });
  chrome.tabs.onRemoved.addListener(onRemoved);
}

/* ------------------------------ Detection flow ----------------------------- */

async function detectFlow(network, session) {
  const tabs = await tabsQuery({ url: network.tabPatterns });
  let tab = tabs.find((item) => item.active) || tabs[tabs.length - 1] || null;
  if (!tab) {
    tab = await tabsCreate({ url: network.homeUrl, active: true });
    if (!tab || !tab.id) return { ok: false, error: 'tab_error' };
    await waitForTabComplete(tab.id, 25_000);
    await sleep(1200);
  } else if (tab.id) {
    await tabsUpdate(tab.id, { active: true });
  }
  if (!tab || !tab.id) return { ok: false, error: 'tab_error' };
  const tabId = tab.id;
  await sleep(400);
  const probe = await probeTab(network, tabId);
  if (probe.loggedIn) {
    const connection = await finishConnection(network, probe);
    return { ok: true, connection };
  }
  const existing = (await getWaiting())[network.id];
  if (!existing || existing.tabId !== tabId) {
    watchTab(network, tabId);
    await setWaiting(network.id, { tabId, startedAt: Date.now() });
  }
  notifyPopup({
    event: 'waiting',
    platform: network.id,
    tabId,
    needsLogin: !probe.loggedIn,
  });
  return { ok: false, pending: true, tabId };
}

/* -------------------------------- OAuth flow -------------------------------- */

function b64url(bytes) {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function createPkce() {
  const random = new Uint8Array(32);
  crypto.getRandomValues(random);
  const verifier = b64url(random);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(digest) };
}

function launchWebAuth(url) {
  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow({ url, interactive: true }, (callbackUrl) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message || 'OAuth annulé'));
      else resolve(callbackUrl || '');
    });
  });
}

async function oauthConnect(network, session) {
  const cfg = CONFIG.oauth[network.id];
  const { verifier, challenge } = await createPkce();
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const redirectUri = chrome.identity.getRedirectURL(`net-${network.id}`);
  const isTikTok = network.id === 'tiktok';
  const isMeta = network.id === 'instagram' || network.id === 'threads';
  const params = new URLSearchParams();
  if (isTikTok) {
    params.set('client_key', cfg.clientId);
    params.set('response_type', 'code');
    params.set('scope', (cfg.scopes || []).join(','));
    params.set('redirect_uri', redirectUri);
    params.set('state', state);
  } else {
    params.set('client_id', cfg.clientId);
    params.set('response_type', 'code');
    params.set('redirect_uri', redirectUri);
    params.set('scope', (cfg.scopes || []).join(isMeta ? ',' : ' '));
    params.set('state', state);
    if (!isMeta) {
      params.set('code_challenge', challenge);
      params.set('code_challenge_method', 'S256');
    }
  }
  for (const [key, value] of Object.entries(cfg.extraAuthParams || {})) params.set(key, String(value));
  const callbackUrl = await launchWebAuth(`${cfg.authorizeUrl}?${params.toString()}`);
  const parsed = new URL(callbackUrl);
  const oauthError = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');
  if (oauthError) throw new Error(oauthError);
  if (parsed.searchParams.get('state') !== state) throw new Error('État OAuth invalide.');
  const code = parsed.searchParams.get('code');
  if (!code) throw new Error('Code OAuth manquant.');
  await storageSet(STORAGE_NET_OAUTH, { platform: network.id, verifier, redirectUri });

  const tokenBody = new URLSearchParams();
  if (isTikTok) {
    tokenBody.set('client_key', cfg.clientId);
    tokenBody.set('client_secret', cfg.clientSecret || '');
  } else {
    tokenBody.set('client_id', cfg.clientId);
    if (cfg.clientSecret) tokenBody.set('client_secret', cfg.clientSecret);
  }
  tokenBody.set('code', code);
  tokenBody.set('grant_type', 'authorization_code');
  tokenBody.set('redirect_uri', redirectUri);
  if (!isMeta) tokenBody.set('code_verifier', verifier);

  const response = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: tokenBody.toString(),
  });
  const tokenText = await response.text();
  let token = null;
  try {
    token = JSON.parse(tokenText);
  } catch {
    token = null;
  }
  if (!response.ok || !token || !token.access_token) {
    const message = (token && (token.error_description || token.error || token.message)) || `OAuth ${response.status}`;
    throw new Error(String(message));
  }

  const fields = {};
  let name = network.name;
  let username = null;
  let externalId = null;

  if (network.id === 'youtube') {
    fields.clientId = cfg.clientId;
    if (cfg.clientSecret) fields.clientSecret = cfg.clientSecret;
    if (token.refresh_token) fields.refreshToken = token.refresh_token;
    try {
      const profile = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
        headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' },
      });
      const data = await profile.json();
      const channel = data && data.items && data.items[0];
      if (channel) {
        name = (channel.snippet && channel.snippet.title) || name;
        externalId = channel.id || null;
      }
    } catch {
      // profil facultatif
    }
  } else if (network.id === 'tiktok') {
    fields.accessToken = token.access_token;
    fields.openId = token.open_id || '';
    externalId = token.open_id || null;
    name = token.open_id ? `TikTok · ${String(token.open_id).slice(0, 8)}…` : name;
  } else if (network.id === 'threads') {
    fields.accessToken = token.access_token;
    externalId = token.user_id ? String(token.user_id) : null;
    if (externalId) fields.threadsUserId = externalId;
    try {
      const profile = await fetch(
        `https://graph.threads.net/v1.0/me?fields=id,username&access_token=${encodeURIComponent(token.access_token)}`,
      );
      const data = await profile.json();
      if (data && data.id) {
        fields.threadsUserId = String(data.id);
        externalId = String(data.id);
        if (data.username) {
          username = String(data.username);
          name = `@${data.username}`;
        }
      }
    } catch {
      // profil facultatif
    }
  } else if (network.id === 'instagram') {
    fields.accessToken = token.access_token;
    try {
      const profile = await fetch(
        `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${encodeURIComponent(token.access_token)}`,
      );
      const data = await profile.json();
      if (data && data.name) {
        name = data.name;
        externalId = data.id ? String(data.id) : null;
      }
    } catch {
      // profil facultatif
    }
  } else if (network.id === 'linkedin') {
    fields.accessToken = token.access_token;
    try {
      const profile = await fetch('https://api.linkedin.com/v2/userinfo', {
        headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' },
      });
      const data = await profile.json();
      if (data && data.sub) {
        fields.authorUrn = `urn:li:person:${data.sub}`;
        externalId = String(data.sub);
        name = data.name || name;
      }
    } catch {
      // profil facultatif (authorUrn restera manquant)
    }
  }

  const missing = missingFields(network, fields);
  const probe = { loggedIn: true, fields, missing, username, name, externalId };
  const connection = await finishConnection(network, probe);
  return { ok: true, connection };
}

/* ------------------------------- Entry points ------------------------------ */

async function connectPlatform(platformId) {
  const network = getNetwork(platformId);
  if (!network) return { ok: false, error: 'unknown_platform' };
  const session = await ensureSession();
  if (!session) return { ok: false, needAuth: true };
  if (oauthConfigured(network)) {
    try {
      return await oauthConnect(network, session);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }
  try {
    return await detectFlow(network, session);
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

async function buildState() {
  const session = await ensureSession();
  const connections = await getConnections();
  const waiting = await getWaiting();
  const providers = await getEnabledProviders();
  return {
    configured: configReady(),
    siteUrl: CONFIG.siteUrl,
    session,
    connections,
    waiting,
    providers,
    oauth: NETWORKS.filter((network) => oauthConfigured(network)).map((network) => network.id),
    version: chrome.runtime.getManifest().version,
  };
}

async function handleMessage(message) {
  const type = message && message.type;
  switch (type) {
    case 'cf:state':
      return buildState();
    case 'cf:signin': {
      const result = await signIn(message.email, message.password);
      if (result.ok) await flushConnections();
      return { ...result, state: await buildState() };
    }
    case 'cf:signup': {
      const result = await signUp(message.email, message.password);
      if (result.ok && result.session) await flushConnections();
      return { ...result, state: await buildState() };
    }
    case 'cf:oauth': {
      const provider = message.provider || 'google';
      const providers = await getEnabledProviders();
      if (!providers[provider]) return { ok: false, message: 'provider_disabled', state: await buildState() };
      const result = await signInWithProvider(provider);
      if (result.ok) await flushConnections();
      return { ...result, state: await buildState() };
    }
    case 'cf:signout': {
      await signOut();
      return { ok: true, state: await buildState() };
    }
    case 'cf:connect':
      return connectPlatform(String(message.platform || ''));
    case 'cf:forget': {
      const platform = String(message.platform || '');
      await removeConnection(platform);
      await setWaiting(platform, null);
      const session = await ensureSession();
      if (session) {
        try {
          await deleteConnection(platform);
        } catch {
          // ignoré : la suppression locale suffit
        }
      }
      return { ok: true, state: await buildState() };
    }
    case 'cf:refresh':
      await flushConnections();
      return { ok: true, state: await buildState() };
    default:
      return { ok: false, error: 'unknown_message' };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string' || !message.type.startsWith('cf:')) return false;
  if (message.type === 'cf:push') return false;
  handleMessage(message)
    .then((result) => sendResponse(result))
    .catch((err) => sendResponse({ ok: false, error: err && err.message ? err.message : String(err) }));
  return true;
});

/* --------------------- Liaison avec le site comptes.html -------------------- */

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  let allowedOrigin = '';
  try {
    allowedOrigin = new URL(CONFIG.siteUrl).origin;
  } catch {
    allowedOrigin = '';
  }
  const origin = sender.origin || (sender.url ? new URL(sender.url).origin : '');
  if (!allowedOrigin || origin !== allowedOrigin) {
    sendResponse({ ok: false, error: 'forbidden' });
    return false;
  }
  if (message && message.type === 'clipforge:ping') {
    sendResponse({ ok: true, version: chrome.runtime.getManifest().version });
    return false;
  }
  if (message && message.type === 'clipforge:session') {
    const session = message.session || {};
    if (!session.access_token || !session.refresh_token || !session.user || !session.user.id) {
      sendResponse({ ok: false, error: 'invalid_session' });
      return false;
    }
    chrome.storage.local
      .set({
        cf_session: {
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_at: session.expires_at || Math.floor(Date.now() / 1000) + 3600,
          user: session.user,
        },
      })
      .then(async () => {
        await flushConnections();
        sendResponse({ ok: true });
      })
      .catch(() => sendResponse({ ok: false, error: 'storage_error' }));
    return true;
  }
  sendResponse({ ok: false, error: 'unknown_message' });
  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ cf_installed_at: Date.now() }).catch(() => undefined);
});

// Autorise la session du site à être poussée sans dépendre de l'ID d'extension.
export { NETWORKS, getNetwork };
