/**
 * Réseaux gérés par l'extension ClipForge.
 * Les clés de champs (`fields[].key`) sont strictement les mêmes que dans
 * l'application (src/shared/social.ts) pour que la synchronisation crée
 * directement des comptes valides.
 *
 * Les fonctions `detect(cookies, dom)` sont pures (testables sans Chrome).
 */

/** @typedef {{ domain: string, name: string, optional?: boolean }} LoginCookie */

function cookieValue(cookies, domain, name) {
  const c = cookies.find((item) => item.name === name && (!domain || item.domain === domain || item.domain.endsWith(domain)));
  return c && c.value ? String(c.value) : '';
}

function cookieAny(cookies, name) {
  const c = cookies.find((item) => item.name === name && item.value);
  return c && c.value ? String(c.value) : '';
}

function decodeCookieId(value) {
  try {
    const decoded = decodeURIComponent(value);
    const match = decoded.match(/(?:^|[:=])(\d{4,})/);
    if (match) return match[1];
    return decoded.replace(/^"|"$/g, '');
  } catch {
    return value;
  }
}

function cleanHandle(value) {
  if (!value) return '';
  const text = String(value).trim().replace(/^@/, '');
  if (!text || /\s/.test(text) || text.length > 40) return '';
  return text;
}

/**
 * @param {Array<{fields: Array<{key: string, required?: boolean, fr: string, en: string}>}>} network
 * @returns {string[]} clés requises manquantes
 */
export function missingFields(network, fields) {
  return (network.fields || [])
    .filter((field) => field.required && !String((fields || {})[field.key] || '').trim())
    .map((field) => field.key);
}

export const NETWORKS = [
  {
    id: 'youtube',
    name: 'YouTube',
    color: '#FF3D3D',
    glyph: 'YT',
    homeUrl: 'https://www.youtube.com/',
    hostPatterns: ['*://*.youtube.com/*', '*://accounts.google.com/*', '*://*.google.com/*'],
    tabPatterns: ['*://*.youtube.com/*'],
    cookieDomains: ['youtube.com', 'google.com'],
    loginCookies: ['LOGIN_INFO', 'SAPISID', 'SID'],
    fields: [
      { key: 'clientId', required: true, fr: 'Client ID Google', en: 'Google client ID' },
      { key: 'clientSecret', required: true, fr: 'Client secret Google', en: 'Google client secret' },
      { key: 'refreshToken', required: true, fr: 'Refresh token', en: 'Refresh token' },
    ],
    detect(cookies, dom) {
      return {
        loggedIn: Boolean(cookieAny(cookies, 'LOGIN_INFO') || cookieAny(cookies, 'SAPISID') || cookieAny(cookies, 'SID')),
        fields: {},
        username: cleanHandle(dom && dom.username),
        name: (dom && dom.name) || '',
        externalId: '',
      };
    },
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    color: '#25F4EE',
    glyph: 'TT',
    homeUrl: 'https://www.tiktok.com/',
    hostPatterns: ['*://*.tiktok.com/*'],
    tabPatterns: ['*://*.tiktok.com/*'],
    cookieDomains: ['tiktok.com'],
    loginCookies: ['sessionid', 'sessionid_ss', 'sid_tt'],
    fields: [
      { key: 'accessToken', required: true, fr: 'Access token', en: 'Access token' },
      { key: 'openId', required: true, fr: 'Open ID', en: 'Open ID' },
    ],
    detect(cookies, dom) {
      const uid = cookieAny(cookies, 'uid_tt') || cookieAny(cookies, 'uid_tt_ss') || '';
      const username = cleanHandle(dom && dom.username) || cleanHandle(cookieAny(cookies, 'store-idc') ? '' : '');
      return {
        loggedIn: Boolean(cookieAny(cookies, 'sessionid') || cookieAny(cookies, 'sessionid_ss') || cookieAny(cookies, 'sid_tt')),
        fields: {},
        username,
        name: (dom && dom.name) || (username ? `@${username}` : ''),
        externalId: uid,
      };
    },
  },
  {
    id: 'instagram',
    name: 'Instagram',
    color: '#E1306C',
    glyph: 'IG',
    homeUrl: 'https://www.instagram.com/',
    hostPatterns: ['*://*.instagram.com/*'],
    tabPatterns: ['*://*.instagram.com/*'],
    cookieDomains: ['instagram.com'],
    loginCookies: ['sessionid', 'ds_user_id'],
    fields: [
      { key: 'accessToken', required: true, fr: 'Jeton Graph', en: 'Graph token' },
      { key: 'igUserId', required: true, fr: 'ID du compte Instagram', en: 'Instagram account ID' },
      { key: 'publicBaseUrl', required: true, fr: 'URL publique des clips', en: 'Public clips URL' },
    ],
    detect(cookies, dom) {
      const igUserId = cookieValue(cookies, 'instagram.com', 'ds_user_id');
      const username = cleanHandle(dom && dom.username);
      return {
        loggedIn: Boolean(igUserId || cookieAny(cookies, 'sessionid')),
        fields: igUserId ? { igUserId } : {},
        username,
        name: (dom && dom.name) || (username ? `@${username}` : ''),
        externalId: igUserId,
      };
    },
  },
  {
    id: 'facebook',
    name: 'Facebook',
    color: '#1877F2',
    glyph: 'FB',
    homeUrl: 'https://www.facebook.com/',
    hostPatterns: ['*://*.facebook.com/*'],
    tabPatterns: ['*://*.facebook.com/*'],
    cookieDomains: ['facebook.com'],
    loginCookies: ['c_user', 'xs'],
    fields: [
      { key: 'pageId', required: true, fr: 'ID de la page', en: 'Page ID' },
      { key: 'pageAccessToken', required: true, fr: 'Jeton de page', en: 'Page access token' },
    ],
    detect(cookies, dom) {
      const userId = cookieAny(cookies, 'c_user');
      const username = cleanHandle(dom && dom.username);
      return {
        loggedIn: Boolean(userId && (cookieAny(cookies, 'xs') || cookieAny(cookies, 'fr'))),
        fields: {},
        username,
        name: (dom && dom.name) || (username ? `@${username}` : ''),
        externalId: userId,
      };
    },
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    color: '#E7E9EA',
    glyph: 'X',
    homeUrl: 'https://x.com/home',
    hostPatterns: ['*://x.com/*', '*://*.twitter.com/*'],
    tabPatterns: ['*://x.com/*', '*://*.twitter.com/*'],
    cookieDomains: ['x.com', 'twitter.com'],
    loginCookies: ['auth_token', 'twid'],
    fields: [
      { key: 'consumerKey', required: true, fr: 'API key', en: 'API key' },
      { key: 'consumerSecret', required: true, fr: 'API secret', en: 'API secret' },
      { key: 'accessToken', required: true, fr: 'Access token', en: 'Access token' },
      { key: 'accessSecret', required: true, fr: 'Access token secret', en: 'Access token secret' },
    ],
    detect(cookies, dom) {
      const twid = cookieAny(cookies, 'twid');
      const userId = twid ? decodeCookieId(twid).replace(/^u[:=]?/, '') : cookieAny(cookies, 'user_id');
      const username = cleanHandle(dom && dom.username);
      return {
        loggedIn: Boolean(cookieAny(cookies, 'auth_token') || cookieAny(cookies, 'ct0')),
        fields: {},
        username,
        name: (dom && dom.name) || (username ? `@${username}` : ''),
        externalId: userId,
      };
    },
  },
  {
    id: 'threads',
    name: 'Threads',
    color: '#D8D8D8',
    glyph: 'TH',
    homeUrl: 'https://www.threads.net/',
    hostPatterns: ['*://*.threads.net/*', '*://*.threads.com/*'],
    tabPatterns: ['*://*.threads.net/*', '*://*.threads.com/*'],
    cookieDomains: ['threads.net', 'threads.com'],
    loginCookies: ['sessionid', 'ds_user_id'],
    fields: [
      { key: 'accessToken', required: true, fr: 'Jeton Threads', en: 'Threads token' },
      { key: 'threadsUserId', required: true, fr: 'ID utilisateur Threads', en: 'Threads user ID' },
      { key: 'publicBaseUrl', required: true, fr: 'URL publique des clips', en: 'Public clips URL' },
    ],
    detect(cookies, dom) {
      const threadsUserId = cookieAny(cookies, 'ds_user_id') || cookieValue(cookies, 'threads.net', 'ds_user_id');
      const username = cleanHandle(dom && dom.username);
      return {
        loggedIn: Boolean(threadsUserId || cookieAny(cookies, 'sessionid')),
        fields: threadsUserId ? { threadsUserId } : {},
        username,
        name: (dom && dom.name) || (username ? `@${username}` : ''),
        externalId: threadsUserId,
      };
    },
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    color: '#0A66C2',
    glyph: 'IN',
    homeUrl: 'https://www.linkedin.com/feed/',
    hostPatterns: ['*://*.linkedin.com/*'],
    tabPatterns: ['*://*.linkedin.com/*'],
    cookieDomains: ['linkedin.com'],
    loginCookies: ['li_at'],
    fields: [
      { key: 'accessToken', required: true, fr: 'Access token', en: 'Access token' },
      { key: 'authorUrn', required: true, fr: 'Auteur (URN)', en: 'Author (URN)' },
    ],
    detect(cookies, dom) {
      const username = cleanHandle(dom && dom.username);
      return {
        loggedIn: Boolean(cookieAny(cookies, 'li_at')),
        fields: {},
        username,
        name: (dom && dom.name) || (username ? `@${username}` : ''),
        externalId: '',
      };
    },
  },
  {
    id: 'discord',
    name: 'Discord',
    color: '#5865F2',
    glyph: 'DC',
    homeUrl: 'https://discord.com/channels/@me',
    hostPatterns: ['*://discord.com/*'],
    tabPatterns: ['*://discord.com/*'],
    cookieDomains: ['discord.com'],
    loginCookies: ['__dcfduid', '__dcsduid', '__Secure-next-auth.session-token'],
    fields: [{ key: 'webhookUrl', required: true, fr: 'URL du webhook', en: 'Webhook URL' }],
    detect(cookies, dom) {
      return {
        loggedIn: Boolean(cookieAny(cookies, 'token') || cookieAny(cookies, '__dcfduid') || (dom && dom.loggedIn)),
        fields: {},
        username: cleanHandle(dom && dom.username),
        name: (dom && dom.name) || '',
        externalId: '',
      };
    },
  },
  {
    id: 'telegram',
    name: 'Telegram',
    color: '#2AABEE',
    glyph: 'TG',
    homeUrl: 'https://web.telegram.org/a/',
    hostPatterns: ['*://web.telegram.org/*'],
    tabPatterns: ['*://web.telegram.org/*'],
    cookieDomains: ['telegram.org'],
    loginCookies: ['stel_token', 'stel_dt'],
    fields: [
      { key: 'botToken', required: true, fr: 'Jeton du bot', en: 'Bot token' },
      { key: 'chatId', required: true, fr: 'ID du salon', en: 'Chat ID' },
    ],
    detect(cookies, dom) {
      return {
        loggedIn: Boolean(cookieAny(cookies, 'stel_token') || cookieAny(cookies, 'stel_dt') || (dom && dom.loggedIn)),
        fields: {},
        username: cleanHandle(dom && dom.username),
        name: (dom && dom.name) || '',
        externalId: '',
      };
    },
  },
];

export function getNetwork(id) {
  return NETWORKS.find((network) => network.id === id);
}

export const NETWORK_IDS = NETWORKS.map((network) => network.id);
