import { CONFIG } from './config.js';
import { NETWORKS } from './networks.js';

const LANG = (navigator.language || 'fr').toLowerCase().startsWith('en') ? 'en' : 'fr';

const STRINGS = {
  fr: {
    tagline: 'Connexion aux réseaux',
    configTitle: 'Comptes ClipForge non configurés',
    configDesc:
      'Renseignez l’URL et la clé publique Supabase dans extension/config.js pour lier vos réseaux à votre compte.',
    networksTitle: 'Vos réseaux',
    networksHint:
      'Un clic connecte le réseau à votre compte ClipForge. Connectez-vous dans l’onglet qui s’ouvre : la détection est automatique.',
    openAccount: 'Mon compte ClipForge',
    local: '100 % local · Windows',
    signIn: 'Se connecter',
    signUp: 'Créer un compte',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    or: 'ou',
    google: 'Continuer avec Google',
    signOut: 'Se déconnecter',
    signedIn: 'Compte lié',
    connect: 'Connecter',
    waiting: 'En attente…',
    waitingHint: 'Connectez-vous dans l’onglet ouvert',
    connected: 'Connecté',
    connectedPendingSync: 'Connecté · synchro en attente',
    partial: 'À compléter',
    missing: '{n} champ(s) manquant(s)',
    countConnected: '{n} / {total} connectés',
    confirmEmail: 'Compte créé. Vérifiez votre boîte mail pour confirmer votre adresse.',
    invalid: 'Adresse e-mail invalide.',
    passwordShort: '6 caractères minimum pour le mot de passe.',
    needAuth: 'Connectez-vous d’abord à votre compte ClipForge.',
    configMissing: 'Comptes ClipForge non configurés (extension/config.js).',
    waitingToast: 'Connectez-vous dans l’onglet {name} : la connexion se fera automatiquement.',
    waitBeforeClick: 'Terminez d’abord la connexion dans l’onglet déjà ouvert.',
    successReady: '{name} est connecté à ClipForge.',
    successPartial: '{name} est lié à ClipForge — champs à compléter dans l’application : {fields}.',
    successSyncedLocal: '{name} est enregistré localement. Il sera synchronisé dès que possible.',
    forget: 'Déconnecter',
    forgot: '{name} a été retiré de votre compte ClipForge.',
    genericError: 'Une erreur est survenue.',
    networkError: 'Impossible de joindre le serveur des comptes ClipForge.',
    providerDisabled: 'La connexion Google n’est pas activée dans Supabase. Utilisez votre e-mail et votre mot de passe.',
  },
  en: {
    tagline: 'Connect your networks',
    configTitle: 'ClipForge accounts are not configured',
    configDesc:
      'Fill in the Supabase URL and public key in extension/config.js to link your networks to your account.',
    networksTitle: 'Your networks',
    networksHint:
      'One click connects the network to your ClipForge account. Sign in in the tab that opens: detection is automatic.',
    openAccount: 'My ClipForge account',
    local: '100% local · Windows',
    signIn: 'Sign in',
    signUp: 'Create account',
    email: 'Email address',
    password: 'Password',
    or: 'or',
    google: 'Continue with Google',
    signOut: 'Sign out',
    signedIn: 'Account linked',
    connect: 'Connect',
    waiting: 'Waiting…',
    waitingHint: 'Sign in in the opened tab',
    connected: 'Connected',
    connectedPendingSync: 'Connected · sync pending',
    partial: 'To complete',
    missing: '{n} missing field(s)',
    countConnected: '{n} / {total} connected',
    confirmEmail: 'Account created. Check your inbox to confirm your address.',
    invalid: 'Invalid email address.',
    passwordShort: 'Password must be at least 6 characters.',
    needAuth: 'Sign in to your ClipForge account first.',
    configMissing: 'ClipForge accounts are not configured (extension/config.js).',
    waitingToast: 'Sign in in the {name} tab: the connection happens automatically.',
    waitBeforeClick: 'Finish signing in in the tab that is already open first.',
    successReady: '{name} is connected to ClipForge.',
    successPartial: '{name} is linked to ClipForge — fields to complete in the app: {fields}.',
    successSyncedLocal: '{name} is saved locally. It will sync as soon as possible.',
    forget: 'Disconnect',
    forgot: '{name} was removed from your ClipForge account.',
    genericError: 'Something went wrong.',
    networkError: 'Could not reach the ClipForge accounts server.',
    providerDisabled: 'Google sign-in is not enabled in Supabase. Use your email and password instead.',
  },
};

function tr(key, vars) {
  let text = (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.fr[key] || key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

function send(message) {
  return chrome.runtime.sendMessage(message).then((response) => {
    if (response === undefined) throw new Error(tr('networkError'));
    return response;
  });
}

let state = null;
let authMode = 'signin';
let busyPlatform = null;
let authBusy = false;
let authError = '';
let toastTimer = null;

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'style') node.setAttribute('style', value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const ICONS = {
  logout:
    'M15 12H4m0 0 4-4m-4 4 4 4M12 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5',
  google:
    'M20 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h4.5a3.9 3.9 0 0 1-1.7 2.5v2.1h2.8c1.6-1.5 2.4-3.7 2.4-6.3z',
  external: 'M7 17 17 7M9 7h8v8',
};

function icon(name, size = 15) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] || '');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.9');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function showToast(text, kind = 'info') {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = text;
  toast.className = `cf-toast is-${kind}`;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 5200);
}

function applyStaticTranslations() {
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = tr(node.getAttribute('data-i18n'));
  }
}

async function refresh() {
  const next = await send({ type: 'cf:state' });
  if (next && typeof next === 'object') {
    state = next;
    render();
  }
}

function fieldLabel(network, key) {
  const field = (network.fields || []).find((item) => item.key === key);
  if (!field) return key;
  return LANG === 'en' ? field.en : field.fr;
}

/* --------------------------------- Account -------------------------------- */

function renderAccount() {
  const section = $('account-section');
  section.replaceChildren();
  if (!state) return;

  if (state.session && state.session.user) {
    const user = state.session.user;
    const initial = (user.name || user.email || '?').slice(0, 1).toUpperCase();
    const avatar = user.avatarUrl
      ? el('span', { class: 'cf-avatar' }, el('img', { src: user.avatarUrl, alt: '', referrerpolicy: 'no-referrer' }))
      : el('span', { class: 'cf-avatar', text: initial });
    const signOutBtn = el('button', {
      type: 'button',
      class: 'cf-icon-btn',
      title: tr('signOut'),
      'aria-label': tr('signOut'),
      onclick: async () => {
        const result = await send({ type: 'cf:signout' });
        if (result && result.state) {
          state = result.state;
          render();
        }
      },
    });
    signOutBtn.append(icon('logout'));
    section.append(
      el(
        'div',
        { class: 'cf-account-user' },
        avatar,
        el(
          'div',
          { class: 'cf-account-text' },
          el('small', { text: tr('signedIn') }),
          el('strong', { text: user.email || user.name || '' }),
        ),
        signOutBtn,
      ),
    );
    return;
  }

  const tabs = el(
    'div',
    { class: 'cf-tabs', role: 'tablist' },
    el('button', {
      type: 'button',
      role: 'tab',
      class: authMode === 'signin' ? 'is-active' : '',
      'aria-selected': authMode === 'signin' ? 'true' : 'false',
      text: tr('signIn'),
      onclick: () => {
        authMode = 'signin';
        authError = '';
        renderAccount();
      },
    }),
    el('button', {
      type: 'button',
      role: 'tab',
      class: authMode === 'signup' ? 'is-active' : '',
      'aria-selected': authMode === 'signup' ? 'true' : 'false',
      text: tr('signUp'),
      onclick: () => {
        authMode = 'signup';
        authError = '';
        renderAccount();
      },
    }),
  );

  const emailInput = el('input', {
    type: 'email',
    autocomplete: 'email',
    placeholder: tr('email'),
    'aria-label': tr('email'),
  });
  const passwordInput = el('input', {
    type: 'password',
    autocomplete: authMode === 'signin' ? 'current-password' : 'new-password',
    placeholder: tr('password'),
    'aria-label': tr('password'),
  });

  const submit = async (event) => {
    event.preventDefault();
    if (authBusy) return;
    authBusy = true;
    authError = '';
    renderAccount();
    try {
      const result = await send({
        type: authMode === 'signin' ? 'cf:signin' : 'cf:signup',
        email: emailInput.value,
        password: passwordInput.value,
      });
      if (result && result.state) state = result.state;
      if (!result || !result.ok) {
        authError = (result && result.message) || tr('genericError');
      } else if (result.needsConfirmation) {
        showToast(tr('confirmEmail'), 'ok');
      } else {
        showToast(tr('successReady', { name: state && state.session ? state.session.user.email : '' }), 'ok');
      }
    } catch (err) {
      authError = err && err.message ? err.message : tr('genericError');
    } finally {
      authBusy = false;
      renderAccount();
    }
  };

  const form = el(
    'form',
    { class: 'cf-form', onsubmit: submit },
    emailInput,
    passwordInput,
    el('button', {
      type: 'submit',
      class: 'cf-btn cf-btn-primary',
      disabled: authBusy || !state.configured,
      text: authBusy ? '…' : authMode === 'signin' ? tr('signIn') : tr('signUp'),
    }),
  );

  const googleBtn = el('button', {
    type: 'button',
    class: 'cf-btn cf-btn-ghost',
    disabled: authBusy || !state.configured,
    onclick: async () => {
      if (authBusy) return;
      authBusy = true;
      authError = '';
      renderAccount();
      try {
        const result = await send({ type: 'cf:oauth', provider: 'google' });
        if (result && result.state) state = result.state;
        if (!result || !result.ok) {
          const message = result && result.message;
          authError = message === 'provider_disabled' ? tr('providerDisabled') : message || tr('genericError');
        }
      } catch (err) {
        authError = err && err.message ? err.message : tr('genericError');
      } finally {
        authBusy = false;
        renderAccount();
      }
    },
  });
  googleBtn.append(icon('google'), document.createTextNode(tr('google')));

  const googleAvailable = Boolean(state.providers && state.providers.google);
  section.append(tabs, form, authError ? el('div', { class: 'cf-form-error', text: authError }) : '');
  if (googleAvailable) {
    section.append(el('div', { class: 'cf-divider' }, el('span', { text: tr('or') })), googleBtn);
  }
}

/* -------------------------------- Networks -------------------------------- */

function networkDisplayState(network) {
  const connection = state && state.connections ? state.connections[network.id] : null;
  const waiting = state && state.waiting ? state.waiting[network.id] : null;
  if (busyPlatform === network.id) return { kind: 'busy', status: tr('waiting') };
  if (connection) {
    const missing = connection.missing || [];
    if (missing.length === 0) {
      return {
        kind: 'ready',
        status: connection.synced === false ? tr('connectedPendingSync') : tr('connected'),
        connection,
      };
    }
    return { kind: 'partial', status: tr('partial'), connection, missing };
  }
  if (waiting) return { kind: 'waiting', status: tr('waiting'), waiting };
  return { kind: 'idle', status: tr('connect') };
}

async function connectNetwork(network) {
  if (!state) return;
  if (!state.configured) {
    showToast(tr('configMissing'), 'error');
    return;
  }
  if (!state.session) {
    showToast(tr('needAuth'), 'info');
    return;
  }
  const current = networkDisplayState(network);
  if (current.kind === 'waiting') {
    showToast(tr('waitBeforeClick'), 'info');
    return;
  }
  busyPlatform = network.id;
  renderGrid();
  try {
    const result = await send({ type: 'cf:connect', platform: network.id });
    if (result && result.state) state = result.state;
    if (result && result.ok) {
      const connection = result.connection || {};
      const missing = connection.missing || [];
      if (connection.synced === false) showToast(tr('successSyncedLocal', { name: network.name }), 'info');
      else if (missing.length > 0) {
        const labels = missing.map((key) => fieldLabel(network, key)).join(', ');
        showToast(tr('successPartial', { name: network.name, fields: labels }), 'info');
      } else {
        showToast(tr('successReady', { name: network.name }), 'ok');
      }
    } else if (result && result.pending) {
      showToast(tr('waitingToast', { name: network.name }), 'info');
    } else if (result && result.needAuth) {
      showToast(tr('needAuth'), 'info');
    } else {
      showToast((result && result.error) || tr('genericError'), 'error');
    }
  } catch (err) {
    showToast(err && err.message ? err.message : tr('genericError'), 'error');
  } finally {
    busyPlatform = null;
    await refresh();
  }
}

function renderGrid() {
  const grid = $('grid');
  if (!grid || !state) return;
  grid.replaceChildren();
  let connectedCount = 0;
  for (const network of NETWORKS) {
    const info = networkDisplayState(network);
    if (info.kind === 'ready' || info.kind === 'partial') connectedCount += 1;
    const dot =
      info.kind === 'ready'
        ? el('span', { class: 'cf-dot is-ready', text: '✓' })
        : info.kind === 'partial'
          ? el('span', { class: 'cf-dot is-partial', text: '!' })
          : info.kind === 'waiting' || info.kind === 'busy'
            ? el('span', { class: 'cf-dot is-waiting' })
            : null;
    const statusText =
      info.kind === 'partial'
        ? `${tr('partial')} · ${tr('missing', { n: info.missing.length })}`
        : info.kind === 'waiting'
          ? `${tr('waiting')} · ${tr('waitingHint')}`
          : info.status;
    const tile = el(
      'button',
      {
        type: 'button',
        class: `cf-tile is-${info.kind}`,
        style: `--net-color:${network.color}`,
        'data-platform': network.id,
        title: info.kind === 'idle' ? network.name : `${network.name} — ${statusText}`,
        onclick: () => void connectNetwork(network),
      },
      el(
        'span',
        { class: 'cf-tile-top' },
        el('span', { class: 'cf-glyph', text: network.glyph }),
        dot || el('span'),
      ),
      el('span', { class: 'cf-tile-name', text: network.name }),
      el('span', { class: 'cf-tile-status', text: statusText }),
    );
    grid.append(tile);
  }
  const count = $('connected-count');
  if (count) count.textContent = tr('countConnected', { n: connectedCount, total: NETWORKS.length });
}

function render() {
  if (!state) return;
  const banner = $('config-banner');
  if (banner) banner.hidden = Boolean(state.configured);
  const version = $('version');
  if (version) version.textContent = `v${state.version || '1.0.0'}`;
  renderAccount();
  renderGrid();
}

/* --------------------------------- Wiring --------------------------------- */

applyStaticTranslations();

const openAccount = $('open-account');
if (openAccount) {
  openAccount.addEventListener('click', () => {
    chrome.tabs.create({ url: `${CONFIG.siteUrl}${CONFIG.accountPage}` });
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.type !== 'cf:push') return false;
  if (message.event === 'result') {
    if (message.ok && message.connection) {
      const network = NETWORKS.find((item) => item.id === message.platform);
      if (network) {
        const missing = message.connection.missing || [];
        if (message.connection.synced === false) showToast(tr('successSyncedLocal', { name: network.name }), 'info');
        else if (missing.length > 0) {
          showToast(
            tr('successPartial', {
              name: network.name,
              fields: missing.map((key) => fieldLabel(network, key)).join(', '),
            }),
            'info',
          );
        } else showToast(tr('successReady', { name: network.name }), 'ok');
      }
    } else if (message.ok === false && message.error === 'timeout') {
      showToast(tr('waiting') + ' — ' + tr('genericError'), 'error');
    }
  }
  void refresh();
  return false;
});

refresh().catch((err) => {
  showToast(err && err.message ? err.message : tr('genericError'), 'error');
});
