/**
 * Public configuration for the ClipForge account system (Supabase) and the
 * Chrome extension. The same values live in `site/config.js` and
 * `extension/config.js` — keep the three files in sync.
 *
 * Leave `supabaseUrl` / `supabaseAnonKey` empty until the Supabase project is
 * created. The full checklist (redirect URLs, OAuth apps, RLS schema) is in
 * `docs/COMPTES-ET-EXTENSION.md`.
 */
export const ACCOUNT_CONFIG = {
  /** Supabase project URL, e.g. https://abcdefgh.supabase.co */
  supabaseUrl: 'https://yqbccobogfsrsqdpwfgr.supabase.co',
  /** Supabase anon (public) key. Never put a service_role key here. */
  supabaseAnonKey: 'sb_publishable_Utg_2u7TH62vtNn6aDkWag_eu4v9Jwf',
  /** Public website (GitHub Pages). */
  siteUrl: 'https://perrierilan2011-collab.github.io/clipforge',
  /** Public folder hosting the packaged Chrome extension. */
  extensionZipPath: '/downloads/clipforge-extension-v1.0.0.zip',
  /** Current public release, used for download links. */
  latestVersion: '1.6.2',
  installerFile: 'ClipForge-Setup-1.6.2.exe',
  releasesUrl: 'https://github.com/perrierilan2011-collab/clipforge/releases',
} as const;

export function accountSiteUrl(): string {
  return ACCOUNT_CONFIG.siteUrl.replace(/\/+$/, '');
}

export function accountPageUrl(): string {
  return `${accountSiteUrl()}/comptes.html`;
}

export function extensionPageUrl(): string {
  return `${accountSiteUrl()}/extension.html`;
}

export function extensionZipUrl(): string {
  return `${accountSiteUrl()}${ACCOUNT_CONFIG.extensionZipPath}`;
}

export function releaseDownloadUrl(): string {
  return `${ACCOUNT_CONFIG.releasesUrl}/download/v${ACCOUNT_CONFIG.latestVersion}/${ACCOUNT_CONFIG.installerFile}`;
}
