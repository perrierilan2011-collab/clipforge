/**
 * ClipForge — configuration de l'extension Chrome.
 * Doit rester synchronisée avec `site/config.js` et `src/shared/account-config.ts`.
 * Voir docs/COMPTES-ET-EXTENSION.md pour la liste complète des clés à fournir.
 */
export const CONFIG = {
  // Projet Supabase (obligatoire pour lier l'extension au compte ClipForge).
  supabaseUrl: 'https://yqbccobogfsrsqdpwfgr.supabase.co',
  supabaseAnonKey: 'sb_publishable_Utg_2u7TH62vtNn6aDkWag_eu4v9Jwf',

  // Site public ClipForge.
  siteUrl: 'https://perrierilan2011-collab.github.io/clipforge',
  accountPage: '/comptes.html',
  extensionPage: '/extension.html',

  /**
   * Applications développeur des réseaux (facultatif).
   * Quand `clientId` est renseigné, le clic sur le réseau lance le parcours
   * OAuth officiel et remplit automatiquement les jetons attendus par ClipForge.
   * Sinon, l'extension ouvre le réseau, détecte la connexion et enregistre
   * les identifiants publics (identifiant de compte, pseudo) dans le compte.
   */
  oauth: {
    youtube: {
      clientId: '',
      clientSecret: '',
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scopes: ['https://www.googleapis.com/auth/youtube.upload'],
      extraAuthParams: { access_type: 'offline', prompt: 'consent' },
    },
    tiktok: {
      clientId: '',
      clientSecret: '',
      authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
      tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
      scopes: ['user.info.basic', 'video.publish'],
      extraAuthParams: { response_type: 'code' },
    },
    instagram: {
      clientId: '',
      clientSecret: '',
      authorizeUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
      tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
      scopes: ['instagram_basic', 'instagram_content_publish', 'pages_show_list'],
    },
    threads: {
      clientId: '',
      clientSecret: '',
      authorizeUrl: 'https://threads.net/oauth/authorize',
      tokenUrl: 'https://graph.threads.net/oauth/access_token',
      scopes: ['threads_basic', 'threads_content_publish'],
    },
    linkedin: {
      clientId: '',
      clientSecret: '',
      authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
      tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
      scopes: ['openid', 'profile', 'w_member_social'],
    },
  },
};
