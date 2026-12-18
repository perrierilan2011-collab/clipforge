/**
 * ClipForge — configuration publique du site.
 * À garder synchronisée avec src/shared/account-config.ts et extension/config.js.
 * La clé « anon » Supabase est publique par nature (protégée par les RLS).
 * Voir docs/COMPTES-ET-EXTENSION.md pour la liste complète des éléments.
 */
window.CLIPFORGE_CONFIG = {
  // --- Comptes Supabase (facultatif tant que vide : le site reste utilisable) ---
  supabaseUrl: 'https://yqbccobogfsrsqdpwfgr.supabase.co',
  supabaseAnonKey: 'sb_publishable_Utg_2u7TH62vtNn6aDkWag_eu4v9Jwf',

  // ID de l'extension Chrome (chrome://extensions ou fiche Chrome Web Store).
  // Permet à comptes.html de pousser automatiquement la session vers l'extension.
  extensionId: 'jkfjebemdobabjodaaiigfpmkdibamjk',

  // --- Site & versions ---
  siteUrl: 'https://perrierilan2011-collab.github.io/clipforge',
  latestVersion: '1.6.1',
  installerFile: 'ClipForge-Setup-1.6.1.exe',
  extensionVersion: '1.0.0',
  extensionZip: 'downloads/clipforge-extension-v1.0.0.zip',
  releasesUrl: 'https://github.com/perrierilan2011-collab/clipforge/releases',
  docsUrl: 'https://github.com/perrierilan2011-collab/clipforge/blob/main/docs/COMPTES-ET-EXTENSION.md',
};
