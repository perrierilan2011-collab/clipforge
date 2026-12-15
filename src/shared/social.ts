import type {
  Locale,
  SocialPlatformDefinition,
  SocialPlatformField,
  SocialPlatformId,
} from './types';

/**
 * Direct publishing integrations supported out of the box. The generic webhook
 * platform intentionally covers every network that is not listed here: it can
 * target n8n, Make, Zapier, a Buffer relay or any custom API.
 */
export const SOCIAL_PLATFORMS: SocialPlatformDefinition[] = [
  {
    id: 'youtube',
    name: 'YouTube',
    tagline: { fr: 'Shorts et vidéos', en: 'Shorts and videos' },
    description: {
      fr: 'Envoie le clip sur votre chaîne via l’API YouTube Data v3 (jeton OAuth 2).',
      en: 'Upload the clip to your channel through the YouTube Data API v3 (OAuth 2 token).',
    },
    color: '#FF3D3D',
    helpUrl: 'https://developers.google.com/youtube/v3/guides/uploading_a_video',
    fields: [
      { key: 'clientId', label: { fr: 'Client ID Google', en: 'Google client ID' }, type: 'text', secret: true, required: true },
      { key: 'clientSecret', label: { fr: 'Client secret Google', en: 'Google client secret' }, type: 'password', secret: true, required: true },
      { key: 'refreshToken', label: { fr: 'Refresh token', en: 'Refresh token' }, type: 'password', secret: true, required: true, help: { fr: 'Scope requis : youtube.upload', en: 'Required scope: youtube.upload' } },
      {
        key: 'privacy',
        label: { fr: 'Confidentialité', en: 'Privacy' },
        type: 'select',
        options: [
          { value: 'public', label: { fr: 'Publique', en: 'Public' } },
          { value: 'unlisted', label: { fr: 'Non répertoriée', en: 'Unlisted' } },
          { value: 'private', label: { fr: 'Privée', en: 'Private' } },
        ],
      },
      { key: 'categoryId', label: { fr: 'Catégorie YouTube', en: 'YouTube category' }, placeholder: '22', type: 'text' },
    ],
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    tagline: { fr: 'Publication directe', en: 'Direct post' },
    description: {
      fr: 'Utilise la Content Posting API de TikTok avec votre jeton utilisateur.',
      en: 'Uses TikTok’s Content Posting API with your user access token.',
    },
    color: '#25F4EE',
    helpUrl: 'https://developers.tiktok.com/doc/content-posting-api-get-started',
    fields: [
      { key: 'accessToken', label: { fr: 'Access token', en: 'Access token' }, type: 'password', secret: true, required: true },
      { key: 'openId', label: { fr: 'Open ID', en: 'Open ID' }, type: 'text', required: true },
      {
        key: 'privacyLevel',
        label: { fr: 'Confidentialité', en: 'Privacy' },
        type: 'select',
        options: [
          { value: 'PUBLIC_TO_EVERYONE', label: { fr: 'Tout le monde', en: 'Everyone' } },
          { value: 'MUTUAL_FOLLOW_FRIENDS', label: { fr: 'Amis mutuels', en: 'Mutual friends' } },
          { value: 'SELF_ONLY', label: { fr: 'Moi uniquement', en: 'Only me' } },
        ],
      },
    ],
  },
  {
    id: 'instagram',
    name: 'Instagram',
    tagline: { fr: 'Reels', en: 'Reels' },
    description: {
      fr: 'Publie un Reel via l’API Graph. Le clip doit être accessible via une URL publique (champ URL publique).',
      en: 'Publishes a Reel through the Graph API. The clip must be reachable at a public URL (public URL field).',
    },
    color: '#E1306C',
    helpUrl: 'https://developers.facebook.com/docs/instagram-platform/content-publishing',
    fields: [
      { key: 'accessToken', label: { fr: 'Jeton Graph', en: 'Graph token' }, type: 'password', secret: true, required: true },
      { key: 'igUserId', label: { fr: 'ID du compte Instagram', en: 'Instagram account ID' }, type: 'text', required: true },
      {
        key: 'publicBaseUrl',
        label: { fr: 'URL publique des clips', en: 'Public clips URL' },
        type: 'url',
        required: true,
        placeholder: 'https://mon-site.fr/clips/',
        help: {
          fr: 'Dossier public où les fichiers sont servis. Utilisez {file} comme variable si besoin.',
          en: 'Public folder serving the clips. Use {file} as a placeholder if needed.',
        },
      },
    ],
  },
  {
    id: 'facebook',
    name: 'Facebook',
    tagline: { fr: 'Pages et Reels', en: 'Pages and Reels' },
    description: {
      fr: 'Envoie la vidéo sur une page Facebook avec un jeton de page.',
      en: 'Uploads the video to a Facebook page with a page token.',
    },
    color: '#1877F2',
    helpUrl: 'https://developers.facebook.com/docs/video-api/guides/publishing',
    fields: [
      { key: 'pageId', label: { fr: 'ID de la page', en: 'Page ID' }, type: 'text', required: true },
      { key: 'pageAccessToken', label: { fr: 'Jeton de page', en: 'Page access token' }, type: 'password', secret: true, required: true },
    ],
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    tagline: { fr: 'Vidéo + texte', en: 'Video + text' },
    description: {
      fr: 'Envoie la vidéo et son texte via l’API X v1.1 avec vos clés OAuth 1.0a.',
      en: 'Posts the video and text through the X v1.1 API with OAuth 1.0a keys.',
    },
    color: '#E7E9EA',
    helpUrl: 'https://developer.x.com/en/docs/x-api/v1/media/upload-media/uploading-media',
    fields: [
      { key: 'consumerKey', label: { fr: 'API key', en: 'API key' }, type: 'password', secret: true, required: true },
      { key: 'consumerSecret', label: { fr: 'API secret', en: 'API secret' }, type: 'password', secret: true, required: true },
      { key: 'accessToken', label: { fr: 'Access token', en: 'Access token' }, type: 'password', secret: true, required: true },
      { key: 'accessSecret', label: { fr: 'Access token secret', en: 'Access token secret' }, type: 'password', secret: true, required: true },
    ],
  },
  {
    id: 'threads',
    name: 'Threads',
    tagline: { fr: 'Vidéos Threads', en: 'Threads videos' },
    description: {
      fr: 'Publie une vidéo Threads via l’API Graph. Une URL publique est nécessaire.',
      en: 'Publishes a Threads video through the Graph API. A public URL is required.',
    },
    color: '#D8D8D8',
    helpUrl: 'https://developers.facebook.com/docs/threads',
    fields: [
      { key: 'accessToken', label: { fr: 'Jeton Threads', en: 'Threads token' }, type: 'password', secret: true, required: true },
      { key: 'threadsUserId', label: { fr: 'ID utilisateur Threads', en: 'Threads user ID' }, type: 'text', required: true },
      { key: 'publicBaseUrl', label: { fr: 'URL publique des clips', en: 'Public clips URL' }, type: 'url', required: true, placeholder: 'https://mon-site.fr/clips/' },
    ],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    tagline: { fr: 'Vidéos professionnelles', en: 'Professional videos' },
    description: {
      fr: 'Publie une vidéo sur votre profil ou une page LinkedIn.',
      en: 'Publishes a video on your LinkedIn profile or company page.',
    },
    color: '#0A66C2',
    helpUrl: 'https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api',
    fields: [
      { key: 'accessToken', label: { fr: 'Access token', en: 'Access token' }, type: 'password', secret: true, required: true },
      { key: 'authorUrn', label: { fr: 'Auteur (URN)', en: 'Author (URN)' }, type: 'text', required: true, placeholder: 'urn:li:person:xxxx' },
      {
        key: 'visibility',
        label: { fr: 'Visibilité', en: 'Visibility' },
        type: 'select',
        options: [
          { value: 'PUBLIC', label: { fr: 'Public', en: 'Public' } },
          { value: 'CONNECTIONS', label: { fr: 'Relations', en: 'Connections' } },
        ],
      },
    ],
  },
  {
    id: 'discord',
    name: 'Discord',
    tagline: { fr: 'Webhook de serveur', en: 'Server webhook' },
    description: {
      fr: 'Envoie le clip dans un salon via un webhook Discord (aucun bot à héberger).',
      en: 'Posts the clip to a channel through a Discord webhook (no bot to host).',
    },
    color: '#5865F2',
    helpUrl: 'https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks',
    fields: [
      { key: 'webhookUrl', label: { fr: 'URL du webhook', en: 'Webhook URL' }, type: 'password', secret: true, required: true, placeholder: 'https://discord.com/api/webhooks/…' },
    ],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    tagline: { fr: 'Bot et salon', en: 'Bot and chat' },
    description: {
      fr: 'Envoie la vidéo dans un salon ou une chaîne avec un bot Telegram.',
      en: 'Sends the video to a chat or channel with a Telegram bot.',
    },
    color: '#2AABEE',
    helpUrl: 'https://core.telegram.org/bots/api#sendvideo',
    fields: [
      { key: 'botToken', label: { fr: 'Jeton du bot', en: 'Bot token' }, type: 'password', secret: true, required: true },
      { key: 'chatId', label: { fr: 'ID du salon', en: 'Chat ID' }, type: 'text', required: true, placeholder: '@mon_salon ou -100…' },
    ],
  },
  {
    id: 'webhook',
    name: 'Webhook / universel',
    tagline: { fr: 'N’importe quel réseau', en: 'Any network' },
    description: {
      fr: 'Envoie le clip à n’importe quel service (n8n, Make, Zapier, Buffer, API maison) via un webhook multipart.',
      en: 'Sends the clip to any service (n8n, Make, Zapier, Buffer, custom API) through a multipart webhook.',
    },
    color: '#8B5CF6',
    fields: [
      { key: 'url', label: { fr: 'URL du webhook', en: 'Webhook URL' }, type: 'password', secret: true, required: true, placeholder: 'https://hook.exemple.fr/…' },
      { key: 'authHeader', label: { fr: 'En-tête d’authentification', en: 'Authorization header' }, type: 'password', secret: true, placeholder: 'Authorization: Bearer …' },
      { key: 'fileField', label: { fr: 'Champ fichier', en: 'File field' }, type: 'text', placeholder: 'file' },
      { key: 'captionField', label: { fr: 'Champ légende', en: 'Caption field' }, type: 'text', placeholder: 'caption' },
      {
        key: 'extraFields',
        label: { fr: 'Champs supplémentaires (JSON)', en: 'Extra fields (JSON)' },
        type: 'textarea',
        placeholder: '{"network":"instagram","profile":"gaming"}',
      },
    ],
  },
];

/** Illustrated connection guides published with the website. */
export const SOCIAL_GUIDES_URL = 'https://perrierilan2011-collab.github.io/clipforge/guides.html';

export function socialGuideUrl(platformId: SocialPlatformId): string {
  return `${SOCIAL_GUIDES_URL}#${platformId}`;
}

const byId = new Map(SOCIAL_PLATFORMS.map((platform) => [platform.id, platform]));

export function getSocialPlatform(id: string): SocialPlatformDefinition | undefined {
  return byId.get(id as SocialPlatformId);
}

export function socialText(value: { fr: string; en: string } | undefined, locale: Locale): string {
  if (!value) return '';
  return value[locale] ?? value.fr;
}

export function socialFieldLabel(field: SocialPlatformField, locale: Locale): string {
  return socialText(field.label, locale);
}

export function defaultSocialFields(platformId: SocialPlatformId): Record<string, string> {
  const platform = getSocialPlatform(platformId);
  const fields: Record<string, string> = {};
  for (const field of platform?.fields ?? []) {
    if (field.type === 'select' && field.options?.length) fields[field.key] = field.options[0].value;
  }
  return fields;
}

export function socialPlatformName(id: SocialPlatformId): string {
  return getSocialPlatform(id)?.name ?? id;
}

export function isSocialPlatformId(value: unknown): value is SocialPlatformId {
  return typeof value === 'string' && byId.has(value as SocialPlatformId);
}
