/* ClipForge — page Compte (Supabase Auth + liaison application / extension). */
(() => {
  const config = window.CLIPFORGE_CONFIG || {};
  const STORAGE_SESSION = 'cf_session';
  const STORAGE_PKCE = 'cf_pkce_verifier';

  const NETWORKS = {
    youtube: { name: 'YouTube', color: '#FF3D3D', glyph: 'YT' },
    tiktok: { name: 'TikTok', color: '#25F4EE', glyph: 'TT' },
    instagram: { name: 'Instagram', color: '#E1306C', glyph: 'IG' },
    facebook: { name: 'Facebook', color: '#1877F2', glyph: 'FB' },
    x: { name: 'X (Twitter)', color: '#E7E9EA', glyph: 'X' },
    threads: { name: 'Threads', color: '#D8D8D8', glyph: 'TH' },
    linkedin: { name: 'LinkedIn', color: '#0A66C2', glyph: 'IN' },
    discord: { name: 'Discord', color: '#5865F2', glyph: 'DC' },
    telegram: { name: 'Telegram', color: '#2AABEE', glyph: 'TG' },
    webhook: { name: 'Webhook', color: '#8B5CF6', glyph: 'WH' },
  };

  const t = (key, vars) => (window.CF && window.CF.t ? window.CF.t(key, vars) : key);
  const $ = (id) => document.getElementById(id);

  const STORAGE_RELAY = 'cf_relay';
  const params = new URLSearchParams(window.location.search);
  let relayInfo = null;
  if (params.get('app') === '1' && /^\d{2,5}$/.test(params.get('port') || '') && Boolean(params.get('state'))) {
    relayInfo = { port: params.get('port'), state: params.get('state') };
  } else {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE_RELAY) || 'null');
      if (saved && /^\d{2,5}$/.test(String(saved.port || '')) && saved.state) {
        relayInfo = { port: String(saved.port), state: String(saved.state) };
      }
    } catch {
      relayInfo = null;
    }
  }
  const appRelay = Boolean(relayInfo);

  let session = null;
  let authMode = 'signin';
  let busy = false;
  let notice = null; // { kind, text }
  let extensionStatus = ''; // '', 'linked', 'missing', 'error', 'unconfigured'
  let connections = { state: 'idle', rows: [], error: '' };
  let relayed = false;
  let googleEnabled = false;

  const configured = () => Boolean(config.supabaseUrl && config.supabaseAnonKey);

  function baseUrl() {
    return String(config.supabaseUrl || '').replace(/\/+$/, '');
  }

  function mapUser(raw) {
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

  function mapSession(raw) {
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

  function loadSession() {
    try {
      const raw = localStorage.getItem(STORAGE_SESSION);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.access_token || !parsed.refresh_token || !parsed.user) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveSession(next) {
    session = next;
    try {
      if (next) localStorage.setItem(STORAGE_SESSION, JSON.stringify(next));
      else localStorage.removeItem(STORAGE_SESSION);
    } catch {
      // stockage indisponible
    }
    if (window.CF && window.CF.paintAccountChip) window.CF.paintAccountChip();
  }

  function errorMessage(status, data, fallback) {
    if (data && typeof data === 'object') {
      for (const key of ['error_description', 'msg', 'message', 'error']) {
        if (typeof data[key] === 'string' && data[key].trim()) return data[key].trim();
      }
    }
    return `${fallback} (${status})`;
  }

  async function authRequest(method, endpoint, options = {}) {
    if (!configured()) throw new Error(t('acct.unconfiguredTitle'));
    const headers = { apikey: config.supabaseAnonKey, Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    let response;
    try {
      response = await fetch(`${baseUrl()}${endpoint}`, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch {
      throw new Error(t('acct.errNetwork'));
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
    if (!response.ok) throw new Error(errorMessage(response.status, data, t('acct.errServer')));
    return data;
  }

  async function refreshSession() {
    if (!session || !session.refresh_token) return null;
    const data = await authRequest('POST', '/auth/v1/token?grant_type=refresh_token', {
      body: { refresh_token: session.refresh_token },
    });
    const next = mapSession(data);
    if (!next) return null;
    if (!next.user.email && session.user && session.user.email) next.user = Object.assign({}, next.user, session.user);
    saveSession(next);
    return next;
  }

  async function ensureFresh() {
    if (!session) return null;
    if (session.expires_at - 60 <= Math.floor(Date.now() / 1000)) {
      try {
        const next = await refreshSession();
        if (!next) {
          saveSession(null);
          return null;
        }
      } catch {
        saveSession(null);
        return null;
      }
    }
    return session;
  }

  function cleanUrl() {
    try {
      const url = new URL(window.location.href);
      for (const key of ['code', 'state', 'error', 'error_description', 'app', 'port', 'provider']) url.searchParams.delete(key);
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
    } catch {
      // ignore
    }
  }

  /* ------------------------------- PKCE / OAuth ------------------------------ */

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

  async function detectGoogle() {
    if (!configured()) return false;
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 4000);
      const response = await fetch(`${baseUrl()}/auth/v1/settings`, {
        headers: { apikey: config.supabaseAnonKey, Accept: 'application/json' },
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!response.ok) return false;
      const data = await response.json();
      return Boolean(data && data.external && data.external.google);
    } catch {
      return false;
    }
  }

  async function signInWithGoogle() {
    if (!configured() || busy) return;
    if (!googleEnabled) {
      notice = { kind: 'error', text: t('acct.googleUnavailable') };
      render();
      return;
    }
    busy = true;
    notice = null;
    render();
    try {
      const { verifier, challenge } = await createPkce();
      localStorage.setItem(STORAGE_PKCE, verifier);
      if (appRelay && relayInfo) {
        try {
          sessionStorage.setItem(STORAGE_RELAY, JSON.stringify(relayInfo));
        } catch {
          // stockage de session indisponible
        }
      }
      const redirectTo = `${String(config.siteUrl || window.location.origin).replace(/\/+$/, '')}/comptes.html`;
      const url =
        `${baseUrl()}/auth/v1/authorize?provider=google` +
        `&redirect_to=${encodeURIComponent(redirectTo)}` +
        `&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=s256`;
      window.location.href = url;
    } catch {
      busy = false;
      notice = { kind: 'error', text: t('acct.errGeneric') };
      render();
    }
  }

  async function handleOAuthCallback() {
    const code = params.get('code');
    const oauthError = params.get('error_description') || params.get('error');
    if (oauthError) {
      notice = { kind: 'error', text: oauthError };
      cleanUrl();
      return;
    }
    if (!code) return;
    const verifier = localStorage.getItem(STORAGE_PKCE);
    cleanUrl();
    if (!verifier) return;
    busy = true;
    render();
    try {
      const data = await authRequest('POST', '/auth/v1/token?grant_type=pkce', {
        body: { auth_code: code, code_verifier: verifier },
      });
      const next = mapSession(data);
      if (!next) throw new Error(t('acct.errGeneric'));
      saveSession(next);
      localStorage.removeItem(STORAGE_PKCE);
      notice = { kind: 'ok', text: t('acct.welcome', { email: next.user.email }) };
    } catch (err) {
      notice = { kind: 'error', text: err && err.message ? err.message : t('acct.errGeneric') };
    } finally {
      busy = false;
      await afterAuthChange();
    }
  }

  /* -------------------------- Application & extension ------------------------ */

  function relayToApp() {
    if (!appRelay || !relayInfo || !session) return false;
    const port = relayInfo.port;
    const state = relayInfo.state;
    const url =
      `http://127.0.0.1:${port}/callback?access_token=${encodeURIComponent(session.access_token)}` +
      `&refresh_token=${encodeURIComponent(session.refresh_token)}` +
      `&expires_at=${encodeURIComponent(String(session.expires_at || ''))}` +
      `&state=${encodeURIComponent(state)}`;
    relayed = true;
    render();
    try {
      sessionStorage.removeItem(STORAGE_RELAY);
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      window.location.href = url;
    }, 450);
    return true;
  }

  function cancelRelay() {
    try {
      sessionStorage.removeItem(STORAGE_RELAY);
    } catch {
      // ignore
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('app');
      url.searchParams.delete('port');
      url.searchParams.delete('state');
      window.history.replaceState({}, '', url.pathname + url.search);
      window.location.reload();
    } catch {
      // ignore
    }
  }

  function pushSessionToExtension(manual = false) {
    if (!session || !configured()) return;
    if (!config.extensionId) {
      if (manual) {
        extensionStatus = 'unconfigured';
        render();
      }
      return;
    }
    if (!window.chrome || !window.chrome.runtime || typeof window.chrome.runtime.sendMessage !== 'function') {
      if (manual) {
        extensionStatus = 'missing';
        render();
      }
      return;
    }
    if (manual) extensionStatus = 'linking';
    try {
      window.chrome.runtime.sendMessage(
        config.extensionId,
        { type: 'clipforge:session', session },
        (response) => {
          const failed = window.chrome.runtime.lastError;
          if (!failed && response && response.ok) {
            extensionStatus = 'linked';
            render();
          } else if (manual) {
            extensionStatus = 'missing';
            render();
          }
        },
      );
    } catch {
      if (manual) {
        extensionStatus = 'missing';
        render();
      }
    }
  }

  async function loadConnections() {
    if (!session || !configured()) return;
    connections = { state: 'loading', rows: connections.rows, error: '' };
    render();
    try {
      const fresh = await ensureFresh();
      if (!fresh) {
        connections = { state: 'idle', rows: [], error: '' };
        render();
        return;
      }
      const response = await fetch(
        `${baseUrl()}/rest/v1/social_connections?select=*&order=updated_at.desc`,
        {
          headers: {
            apikey: config.supabaseAnonKey,
            Authorization: `Bearer ${fresh.access_token}`,
            Accept: 'application/json',
          },
        },
      );
      if (!response.ok) {
        if (response.status === 401) {
          saveSession(null);
          connections = { state: 'idle', rows: [], error: '' };
          render();
          return;
        }
        throw new Error(String(response.status));
      }
      const rows = await response.json();
      connections = { state: 'ready', rows: Array.isArray(rows) ? rows : [], error: '' };
    } catch (err) {
      connections = { state: 'error', rows: [], error: err && err.message ? err.message : String(err) };
    }
    render();
  }

  async function afterAuthChange() {
    if (relayToApp()) return;
    pushSessionToExtension();
    render();
    if (session) void loadConnections();
  }

  /* --------------------------------- Actions -------------------------------- */

  async function submitAuth(event) {
    event.preventDefault();
    if (busy) return;
    const email = ($('acct-email') && $('acct-email').value) || '';
    const password = ($('acct-password') && $('acct-password').value) || '';
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      notice = { kind: 'error', text: t('acct.errEmail') };
      render();
      return;
    }
    if (password.length < 6) {
      notice = { kind: 'error', text: t('acct.errPass') };
      render();
      return;
    }
    busy = true;
    notice = null;
    render();
    try {
      const endpoint =
        authMode === 'signin' ? '/auth/v1/token?grant_type=password' : '/auth/v1/signup';
      const data = await authRequest('POST', endpoint, { body: { email: cleanEmail, password } });
      const next = mapSession(data);
      if (next) {
        saveSession(next);
        notice = { kind: 'ok', text: t('acct.welcome', { email: next.user.email }) };
      } else if (data && (data.msg || data.message)) {
        notice = { kind: 'error', text: String(data.msg || data.message) };
      } else {
        notice = { kind: 'info', text: t('acct.confirmEmail') };
      }
    } catch (err) {
      notice = { kind: 'error', text: err && err.message ? err.message : t('acct.errGeneric') };
    } finally {
      busy = false;
      await afterAuthChange();
    }
  }

  async function signOut() {
    const current = session;
    saveSession(null);
    connections = { state: 'idle', rows: [], error: '' };
    extensionStatus = '';
    notice = { kind: 'info', text: t('acct.signedOut') };
    render();
    if (current && configured()) {
      try {
        await authRequest('POST', '/auth/v1/logout', { token: current.access_token });
      } catch {
        // jeton déjà expiré : la déconnexion locale suffit
      }
    }
  }

  function openApp() {
    window.location.href = 'clipforge://account';
  }

  /* ---------------------------------- Render --------------------------------- */

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function noticeNode(extraClass = '') {
    if (!notice) return null;
    return el('div', { class: `account-notice is-${notice.kind} ${extraClass}`.trim(), role: 'status', text: notice.text });
  }

  function renderRelayBanner() {
    const banner = $('account-relay');
    if (!banner) return;
    if (!appRelay) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    banner.replaceChildren();
    if (relayToApp.inProgress || relayed) {
      banner.append(
        el('div', { class: 'account-notice is-info' }, [
          el('strong', { text: t('acct.relayTitle') }),
          el('span', { text: t('acct.relaying') }),
        ]),
      );
      return;
    }
    if (session) {
      banner.append(el('div', { class: 'account-notice is-ok', text: t('acct.relayReady') }));
      return;
    }
    banner.append(
      el('div', { class: 'account-notice is-info' }, [
        el('strong', { text: t('acct.relayTitle') }),
        el('span', { text: t('acct.relaySignIn') }),
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: t('acct.cancel'), onclick: cancelRelay }),
      ]),
    );
  }

  function renderAuth() {
    const root = $('account-auth');
    if (!root) return;
    root.replaceChildren();
    root.hidden = Boolean(session);

    if (!configured()) {
      root.append(
        el('div', { class: 'account-notice is-info' }, [
          el('strong', { text: t('acct.unconfiguredTitle') }),
          el('span', { text: t('acct.unconfiguredDesc') }),
        ]),
      );
      return;
    }

    const tabs = el('div', { class: 'account-tabs', role: 'tablist' }, [
      el('button', {
        type: 'button',
        role: 'tab',
        class: authMode === 'signin' ? 'is-active' : '',
        'aria-selected': authMode === 'signin' ? 'true' : 'false',
        text: t('acct.tabSignin'),
        onclick: () => {
          authMode = 'signin';
          notice = null;
          render();
        },
      }),
      el('button', {
        type: 'button',
        role: 'tab',
        class: authMode === 'signup' ? 'is-active' : '',
        'aria-selected': authMode === 'signup' ? 'true' : 'false',
        text: t('acct.tabSignup'),
        onclick: () => {
          authMode = 'signup';
          notice = null;
          render();
        },
      }),
    ]);

    const form = el('form', { class: 'account-form', onsubmit: submitAuth, novalidate: true }, [
      el('div', { class: 'account-field' }, [
        el('label', { for: 'acct-email', text: t('acct.email') }),
        el('input', {
          id: 'acct-email',
          type: 'email',
          autocomplete: 'email',
          placeholder: 'vous@exemple.fr',
          required: true,
        }),
      ]),
      el('div', { class: 'account-field' }, [
        el('label', { for: 'acct-password', text: t('acct.password') }),
        el('input', {
          id: 'acct-password',
          type: 'password',
          autocomplete: authMode === 'signin' ? 'current-password' : 'new-password',
          placeholder: t('acct.passwordHint'),
          minlength: '6',
          required: true,
        }),
      ]),
      el('button', {
        type: 'submit',
        class: 'btn btn-primary',
        disabled: busy,
        text: busy ? t('acct.working') : authMode === 'signin' ? t('acct.submitSignin') : t('acct.submitSignup'),
      }),
    ]);

    const google = el('button', {
      type: 'button',
      class: 'btn btn-outline',
      disabled: busy,
      text: t('acct.google'),
      onclick: () => void signInWithGoogle(),
    });

    root.append(tabs, form);
    const authNotice = noticeNode();
    if (authNotice) root.append(authNotice);
    if (googleEnabled) {
      root.append(el('div', { class: 'account-divider' }, [el('span', { text: t('acct.or') })]), google);
    }
  }

  function renderProfile() {
    const root = $('account-profile');
    if (!root) return;
    root.replaceChildren();
    root.hidden = !session;
    if (!session) return;

    const user = session.user;
    const initial = (user.name || user.email || '?').slice(0, 1).toUpperCase();

    const extText =
      extensionStatus === 'linked'
        ? t('acct.extLinked')
        : extensionStatus === 'missing'
          ? t('acct.extMissing')
          : extensionStatus === 'unconfigured'
            ? t('acct.extUnconfigured')
            : extensionStatus === 'linking'
              ? t('acct.extLinking')
              : '';
    const extKind = extensionStatus === 'linked' ? 'is-ok' : extensionStatus === 'missing' || extensionStatus === 'unconfigured' ? 'is-info' : 'is-info';

    root.append(
      el('div', { class: 'account-user' }, [
        el('span', { class: 'account-user-avatar', text: initial }),
        el('div', {}, [
          el('small', { text: t('acct.signedInAs') }),
          el('strong', { text: user.email || user.name || '' }),
        ]),
      ]),
    );
    const profileNotice = noticeNode();
    if (profileNotice) root.append(profileNotice);
    root.append(
      el('div', { class: 'account-actions' }, [
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: t('acct.pushExt'), onclick: () => pushSessionToExtension(true) }),
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: t('acct.signOut'), onclick: () => void signOut() }),
      ]),
    );
    if (extText) root.append(el('div', { class: `account-notice ${extKind}`.trim(), text: extText }));

    const list = el('div', { class: 'connections-list' });
    if (connections.state === 'loading' && connections.rows.length === 0) {
      list.append(el('div', { class: 'muted', text: t('acct.connLoading') }));
    } else if (connections.state === 'error') {
      list.append(el('div', { class: 'account-notice is-error', text: `${t('acct.connError')} ${connections.error || ''}`.trim() }));
    } else if (connections.rows.length === 0) {
      list.append(el('div', { class: 'muted', text: t('acct.connEmpty') }));
    } else {
      for (const row of connections.rows) {
        const net = NETWORKS[row.platform] || { name: row.platform, color: '#ff7a45', glyph: '?' };
        const missing = Array.isArray(row.missing) ? row.missing : [];
        const ready = missing.length === 0 && row.status !== 'error';
        list.append(
          el('div', { class: 'connection-row', style: `--c:${net.color}` }, [
            el('span', { class: 'glyph', text: net.glyph }),
            el('div', { class: 'info' }, [
              el('strong', { text: row.name || (row.username ? `@${row.username}` : net.name) }),
              el('small', {
                text: ready
                  ? t('acct.connReady')
                  : t('acct.connPending', { fields: missing.join(', ') || t('acct.connFields') }),
              }),
            ]),
            el('span', { class: `status ${ready ? 'ready' : 'partial'}`, text: ready ? t('acct.statusReady') : t('acct.statusPartial') }),
          ]),
        );
      }
    }
    root.append(el('h3', { class: 'account-section-title', text: t('acct.connTitle') }), list);
  }

  function render() {
    renderRelayBanner();
    renderAuth();
    renderProfile();
  }

  /* ----------------------------------- Init --------------------------------- */

  async function init() {
    session = loadSession();
    if (session) {
      const fresh = await ensureFresh().catch(() => null);
      if (!fresh) session = null;
    }
    if (configured()) {
      void detectGoogle().then((enabled) => {
        googleEnabled = enabled;
        renderAuth();
      });
    }
    render();
    await handleOAuthCallback();
    if (session) {
      if (relayToApp()) return;
      pushSessionToExtension();
      void loadConnections();
    }
    document.addEventListener('cf:lang', () => render());
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_SESSION) {
        session = loadSession();
        render();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => void init());
  else void init();
})();
