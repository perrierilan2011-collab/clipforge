import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Clip, Project, SocialFolder } from '../../shared/types';
import type { SocialAccountInternal } from './store';

export interface PublishContext {
  account: SocialAccountInternal;
  folder: SocialFolder | null;
  clip: Clip;
  project: Project;
  title: string;
  caption: string;
  signal?: AbortSignal;
}

export interface PublishResult {
  remoteUrl: string | null;
}

export interface AccountTestResult {
  ok: boolean;
  message: string;
}

const GRAPH = 'https://graph.facebook.com/v21.0';
const THREADS_GRAPH = 'https://graph.threads.net/v1.0';

function field(account: SocialAccountInternal, key: string): string {
  return String(account.secrets[key] ?? '').trim();
}

function requireField(account: SocialAccountInternal, key: string): string {
  const value = field(account, key);
  if (!value) throw new Error(`Champ manquant : ${key}`);
  return value;
}

function clipBuffer(clip: Clip): Buffer {
  if (!clip.filePath || !fs.existsSync(clip.filePath)) throw new Error('Fichier du clip introuvable.');
  return fs.readFileSync(clip.filePath);
}

function videoBlob(clip: Clip, buffer?: Buffer): Blob {
  const data = buffer ?? clipBuffer(clip);
  return new Blob([new Uint8Array(data)], { type: 'video/mp4' });
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

async function parseBody(response: Response): Promise<{ text: string; data: any }> {
  const text = await response.text();
  if (!text) return { text: '', data: null };
  try {
    return { text, data: JSON.parse(text) };
  } catch {
    return { text, data: null };
  }
}

function apiError(data: any, text: string): string {
  if (data) {
    const candidates = [
      data.error?.message,
      data.error_description,
      data.message,
      data.errors?.[0]?.message,
      data.error?.error_user_msg,
      data.fail_reason,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    }
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, 500) || 'Réponse vide du service.';
}

async function httpJson(
  label: string,
  url: string,
  init?: RequestInit,
): Promise<any> {
  const response = await fetch(url, init);
  const { text, data } = await parseBody(response);
  if (!response.ok) throw new Error(`${label} : ${apiError(data, text)}`);
  return data ?? {};
}

function headersWith(base: Record<string, string>, extra?: HeadersInit): Record<string, string> {
  const out = { ...base };
  if (extra) {
    const normalized = new Headers(extra);
    normalized.forEach((value, key) => {
      out[key] = value;
    });
  }
  return out;
}

/* -------------------------------- YouTube -------------------------------- */

async function youtubeAccessToken(account: SocialAccountInternal): Promise<string> {
  const clientId = requireField(account, 'clientId');
  const clientSecret = requireField(account, 'clientSecret');
  const refreshToken = requireField(account, 'refreshToken');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const { text, data } = await parseBody(response);
  if (!response.ok || !data?.access_token) {
    throw new Error(`YouTube OAuth : ${apiError(data, text)}`);
  }
  return String(data.access_token);
}

async function testYoutube(account: SocialAccountInternal): Promise<AccountTestResult> {
  const token = await youtubeAccessToken(account);
  const response = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const { text, data } = await parseBody(response);
  if (!response.ok) {
    // The refresh token only carries the youtube.upload scope: reading the
    // channel is forbidden even though publishing will work.
    if (response.status === 403) {
      return { ok: true, message: 'Jeton OAuth valide (lecture de la chaîne non autorisée).' };
    }
    throw new Error(`YouTube : ${apiError(data, text)}`);
  }
  const title = data?.items?.[0]?.snippet?.title;
  return { ok: true, message: title ? `Chaîne connectée : ${title}` : 'Jeton OAuth valide.' };
}

async function publishYoutube(ctx: PublishContext): Promise<PublishResult> {
  const token = await youtubeAccessToken(ctx.account);
  const buffer = clipBuffer(ctx.clip);
  const privacy = field(ctx.account, 'privacy') || 'public';
  const categoryId = field(ctx.account, 'categoryId') || '22';
  const snippet = {
    title: truncate(ctx.title || ctx.clip.title || ctx.clip.name, 100),
    description: truncate(ctx.caption, 4900),
    categoryId,
  };
  const init = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(buffer.length),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify({
        snippet,
        status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
      }),
      signal: ctx.signal,
    },
  );
  if (!init.ok) {
    const { text, data } = await parseBody(init);
    throw new Error(`YouTube : ${apiError(data, text)}`);
  }
  const location = init.headers.get('location');
  if (!location) throw new Error('YouTube : URL d’upload introuvable.');
  const upload = await fetch(location, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(buffer.length) },
    body: new Uint8Array(buffer),
    signal: ctx.signal,
  });
  const { text, data } = await parseBody(upload);
  if (!upload.ok) throw new Error(`YouTube : ${apiError(data, text)}`);
  const id = data?.id ? String(data.id) : '';
  return { remoteUrl: id ? `https://youtu.be/${id}` : null };
}

/* --------------------------------- TikTok -------------------------------- */

async function testTiktok(account: SocialAccountInternal): Promise<AccountTestResult> {
  const token = requireField(account, 'accessToken');
  const data = await httpJson('TikTok', 'https://open.tiktokapis.com/v2/user/info/?fields=display_name,username', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const user = data?.data?.user;
  return {
    ok: true,
    message: user?.display_name || user?.username ? `Compte connecté : ${user.display_name ?? user.username}` : 'Jeton TikTok valide.',
  };
}

async function publishTiktok(ctx: PublishContext): Promise<PublishResult> {
  const token = requireField(ctx.account, 'accessToken');
  const buffer = clipBuffer(ctx.clip);
  const size = buffer.length;
  const chunkSize = size <= 64 * 1024 * 1024 ? size : 10 * 1024 * 1024;
  const totalChunks = Math.max(1, Math.ceil(size / chunkSize));
  const init = await httpJson('TikTok', 'https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      post_info: {
        title: truncate(ctx.caption || ctx.title, 2200),
        privacy_level: field(ctx.account, 'privacyLevel') || 'SELF_ONLY',
        disable_comment: false,
        disable_duet: false,
        disable_stitch: false,
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: size,
        chunk_size: chunkSize,
        total_chunk_count: totalChunks,
      },
    }),
    signal: ctx.signal,
  });
  const uploadUrl = init?.data?.upload_url;
  const publishId = init?.data?.publish_id;
  if (!uploadUrl || !publishId) throw new Error('TikTok : réponse d’initialisation invalide.');
  for (let index = 0; index < totalChunks; index++) {
    const start = index * chunkSize;
    const end = Math.min(size, start + chunkSize) - 1;
    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(end - start + 1),
        'Content-Range': `bytes ${start}-${end}/${size}`,
      },
      body: new Uint8Array(buffer.subarray(start, end + 1)),
      signal: ctx.signal,
    });
    if (!response.ok) {
      const { text, data } = await parseBody(response);
      throw new Error(`TikTok upload : ${apiError(data, text)}`);
    }
  }
  let remoteUrl: string | null = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    await delay(3000, ctx.signal);
    const status = await httpJson('TikTok', 'https://open.tiktokapis.com/v2/post/publish/status/fetch/', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ publish_id: publishId }),
      signal: ctx.signal,
    });
    const state = String(status?.data?.status ?? '');
    if (state === 'PUBLISH_COMPLETE') {
      const ids = status?.data?.publicaly_available_post_id;
      const postId = Array.isArray(ids) && ids.length ? String(ids[0]) : '';
      remoteUrl = postId ? `https://www.tiktok.com/@me/video/${postId}` : 'https://www.tiktok.com/';
      break;
    }
    if (state === 'FAILED' || state === 'PUBLISH_FAILED') {
      throw new Error(`TikTok : ${status?.data?.fail_reason ?? 'publication refusée.'}`);
    }
  }
  return { remoteUrl };
}

/* ------------------------------- Instagram ------------------------------- */

function publicClipUrl(account: SocialAccountInternal, clip: Clip): string {
  const base = field(account, 'publicBaseUrl');
  if (!base) throw new Error('Instagram : renseignez une URL publique pour les clips.');
  const fileName = path.basename(clip.filePath);
  if (base.includes('{file}')) return base.replace(/\{file\}/g, encodeURIComponent(fileName));
  return `${base.replace(/\/+$/, '')}/${encodeURIComponent(fileName)}`;
}

async function testInstagram(account: SocialAccountInternal): Promise<AccountTestResult> {
  const token = requireField(account, 'accessToken');
  const userId = requireField(account, 'igUserId');
  const data = await httpJson(
    'Instagram',
    `${GRAPH}/${encodeURIComponent(userId)}?fields=username,name&access_token=${encodeURIComponent(token)}`,
  );
  return { ok: true, message: `Compte connecté : @${data?.username ?? data?.name ?? userId}` };
}

async function publishInstagram(ctx: PublishContext): Promise<PublishResult> {
  const token = requireField(ctx.account, 'accessToken');
  const userId = requireField(ctx.account, 'igUserId');
  const videoUrl = publicClipUrl(ctx.account, ctx.clip);
  const container = await httpJson('Instagram', `${GRAPH}/${encodeURIComponent(userId)}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      media_type: 'REELS',
      video_url: videoUrl,
      caption: truncate(ctx.caption, 2200),
      access_token: token,
    }),
    signal: ctx.signal,
  });
  const creationId = container?.id;
  if (!creationId) throw new Error('Instagram : conteneur média introuvable.');
  let published = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    await delay(3000, ctx.signal);
    const status = await httpJson(
      'Instagram',
      `${GRAPH}/${encodeURIComponent(String(creationId))}?fields=status_code,status&access_token=${encodeURIComponent(token)}`,
      { signal: ctx.signal },
    );
    const code = String(status?.status_code ?? '');
    if (code === 'FINISHED' || code === 'PUBLISHED') {
      published = true;
      break;
    }
    if (code === 'ERROR' || code === 'EXPIRED') {
      throw new Error(`Instagram : ${status?.status ?? 'traitement vidéo échoué.'}`);
    }
  }
  if (!published) throw new Error('Instagram : délai de traitement vidéo dépassé.');
  const result = await httpJson('Instagram', `${GRAPH}/${encodeURIComponent(userId)}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ creation_id: String(creationId), access_token: token }),
    signal: ctx.signal,
  });
  const mediaId = result?.id ? String(result.id) : '';
  return { remoteUrl: mediaId ? `https://www.instagram.com/reel/${mediaId}/` : 'https://www.instagram.com/' };
}

/* -------------------------------- Facebook ------------------------------- */

async function testFacebook(account: SocialAccountInternal): Promise<AccountTestResult> {
  const pageId = requireField(account, 'pageId');
  const token = requireField(account, 'pageAccessToken');
  const data = await httpJson(
    'Facebook',
    `${GRAPH}/${encodeURIComponent(pageId)}?fields=name&access_token=${encodeURIComponent(token)}`,
  );
  return { ok: true, message: `Page connectée : ${data?.name ?? pageId}` };
}

async function publishFacebook(ctx: PublishContext): Promise<PublishResult> {
  const pageId = requireField(ctx.account, 'pageId');
  const token = requireField(ctx.account, 'pageAccessToken');
  const form = new FormData();
  form.append('source', videoBlob(ctx.clip), path.basename(ctx.clip.filePath));
  form.append('description', truncate(ctx.caption, 5000));
  form.append('access_token', token);
  const response = await fetch(`https://graph-video.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos`, {
    method: 'POST',
    body: form,
    signal: ctx.signal,
  });
  const { text, data } = await parseBody(response);
  if (!response.ok) throw new Error(`Facebook : ${apiError(data, text)}`);
  const id = data?.id ? String(data.id) : '';
  return { remoteUrl: id ? `https://www.facebook.com/${id}` : null };
}

/* ----------------------------------- X ----------------------------------- */

function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

function oauthHeader(
  account: SocialAccountInternal,
  method: string,
  url: string,
  query: Record<string, string> = {},
  bodyParams: Record<string, string> = {},
): string {
  const oauth = {
    oauth_consumer_key: requireField(account, 'consumerKey'),
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: requireField(account, 'accessToken'),
    oauth_version: '1.0',
  };
  const all: Record<string, string> = { ...oauth, ...query, ...bodyParams };
  const paramString = Object.keys(all)
    .sort()
    .map((key) => `${percentEncode(key)}=${percentEncode(String(all[key]))}`)
    .join('&');
  const base = `${method.toUpperCase()}&${percentEncode(url)}&${percentEncode(paramString)}`;
  const signingKey = `${percentEncode(requireField(account, 'consumerSecret'))}&${percentEncode(requireField(account, 'accessSecret'))}`;
  const signature = crypto.createHmac('sha1', signingKey).update(base).digest('base64');
  const header: Record<string, string> = { ...oauth, oauth_signature: signature };
  return `OAuth ${Object.entries(header)
    .map(([key, value]) => `${percentEncode(key)}="${percentEncode(String(value))}"`)
    .join(', ')}`;
}

async function xForm(
  account: SocialAccountInternal,
  url: string,
  params: Record<string, string>,
): Promise<any> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: oauthHeader(account, 'POST', url, {}, params),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params),
  });
  const { text, data } = await parseBody(response);
  if (!response.ok) throw new Error(`X : ${apiError(data, text)}`);
  return data ?? {};
}

async function testX(account: SocialAccountInternal): Promise<AccountTestResult> {
  const url = 'https://api.x.com/1.1/account/verify_credentials.json';
  const response = await fetch(url, {
    headers: { Authorization: oauthHeader(account, 'GET', url) },
  });
  const { text, data } = await parseBody(response);
  if (!response.ok) throw new Error(`X : ${apiError(data, text)}`);
  return { ok: true, message: `Compte connecté : @${data?.screen_name ?? 'X'}` };
}

async function publishX(ctx: PublishContext): Promise<PublishResult> {
  const buffer = clipBuffer(ctx.clip);
  const uploadUrl = 'https://upload.twitter.com/1.1/media/upload.json';
  const init = await xForm(ctx.account, uploadUrl, {
    command: 'INIT',
    total_bytes: String(buffer.length),
    media_type: 'video/mp4',
    media_category: 'tweet_video',
  });
  const mediaId = String(init?.media_id_string ?? init?.media_id ?? '');
  if (!mediaId) throw new Error('X : identifiant média introuvable.');
  const chunkSize = 4 * 1024 * 1024;
  for (let index = 0; index * chunkSize < buffer.length; index++) {
    const start = index * chunkSize;
    const end = Math.min(buffer.length, start + chunkSize);
    const form = new FormData();
    form.append('command', 'APPEND');
    form.append('media_id', mediaId);
    form.append('segment_index', String(index));
    form.append('media', new Blob([new Uint8Array(buffer.subarray(start, end))], { type: 'video/mp4' }), 'clip.mp4');
    const response = await fetch(uploadUrl, {
      method: 'POST',
      headers: { Authorization: oauthHeader(ctx.account, 'POST', uploadUrl) },
      body: form,
      signal: ctx.signal,
    });
    if (!response.ok) {
      const { text, data } = await parseBody(response);
      throw new Error(`X upload : ${apiError(data, text)}`);
    }
  }
  await xForm(ctx.account, uploadUrl, { command: 'FINALIZE', media_id: mediaId });
  for (let attempt = 0; attempt < 40; attempt++) {
    const url = 'https://upload.twitter.com/1.1/media/upload.json';
    const query = { command: 'STATUS', media_id: mediaId };
    const response = await fetch(`${url}?${new URLSearchParams(query).toString()}`, {
      headers: { Authorization: oauthHeader(ctx.account, 'GET', url, query) },
      signal: ctx.signal,
    });
    const { text, data } = await parseBody(response);
    if (!response.ok) throw new Error(`X statut : ${apiError(data, text)}`);
    const state = data?.processing_info?.state;
    if (!state || state === 'succeeded') break;
    if (state === 'failed') throw new Error(`X : traitement vidéo échoué (${data?.processing_info?.error?.message ?? 'inconnu'}).`);
    await delay(3000, ctx.signal);
  }
  const tweet = await xForm(ctx.account, 'https://api.x.com/1.1/statuses/update.json', {
    status: truncate(ctx.caption || ctx.title, 280),
    media_ids: mediaId,
  });
  const id = tweet?.id_str ? String(tweet.id_str) : '';
  return { remoteUrl: id ? `https://x.com/i/status/${id}` : null };
}

/* -------------------------------- Threads -------------------------------- */

async function testThreads(account: SocialAccountInternal): Promise<AccountTestResult> {
  const token = requireField(account, 'accessToken');
  const userId = requireField(account, 'threadsUserId');
  const data = await httpJson(
    'Threads',
    `${THREADS_GRAPH}/${encodeURIComponent(userId)}?fields=username&access_token=${encodeURIComponent(token)}`,
  );
  return { ok: true, message: `Compte connecté : @${data?.username ?? userId}` };
}

async function publishThreads(ctx: PublishContext): Promise<PublishResult> {
  const token = requireField(ctx.account, 'accessToken');
  const userId = requireField(ctx.account, 'threadsUserId');
  const videoUrl = publicClipUrl(ctx.account, ctx.clip);
  const container = await httpJson('Threads', `${THREADS_GRAPH}/${encodeURIComponent(userId)}/threads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      media_type: 'VIDEO',
      video_url: videoUrl,
      text: truncate(ctx.caption, 500),
      access_token: token,
    }),
    signal: ctx.signal,
  });
  const creationId = container?.id;
  if (!creationId) throw new Error('Threads : conteneur média introuvable.');
  for (let attempt = 0; attempt < 60; attempt++) {
    await delay(3000, ctx.signal);
    const status = await httpJson(
      'Threads',
      `${THREADS_GRAPH}/${encodeURIComponent(String(creationId))}?fields=status,error_message&access_token=${encodeURIComponent(token)}`,
      { signal: ctx.signal },
    );
    const state = String(status?.status ?? '');
    if (state === 'FINISHED' || state === 'PUBLISHED') break;
    if (state === 'ERROR' || state === 'EXPIRED') {
      throw new Error(`Threads : ${status?.error_message ?? 'traitement vidéo échoué.'}`);
    }
    if (attempt === 59) throw new Error('Threads : délai de traitement vidéo dépassé.');
  }
  const result = await httpJson('Threads', `${THREADS_GRAPH}/${encodeURIComponent(userId)}/threads_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ creation_id: String(creationId), access_token: token }),
    signal: ctx.signal,
  });
  const id = result?.id ? String(result.id) : '';
  return { remoteUrl: id ? `https://www.threads.net/@me/post/${id}` : 'https://www.threads.net/' };
}

/* -------------------------------- LinkedIn ------------------------------- */

async function testLinkedin(account: SocialAccountInternal): Promise<AccountTestResult> {
  const token = requireField(account, 'accessToken');
  const data = await httpJson('LinkedIn', 'https://api.linkedin.com/v2/userinfo', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return { ok: true, message: `Compte connecté : ${data?.name ?? data?.given_name ?? 'LinkedIn'}` };
}

async function publishLinkedin(ctx: PublishContext): Promise<PublishResult> {
  const token = requireField(ctx.account, 'accessToken');
  const author = requireField(ctx.account, 'authorUrn');
  const visibility = field(ctx.account, 'visibility') || 'PUBLIC';
  const buffer = clipBuffer(ctx.clip);
  const registered = await httpJson('LinkedIn', 'https://api.linkedin.com/v2/assets?action=registerUpload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: ['urn:li:digitalmediaRecipe:feedshare-video'],
        owner: author,
        serviceRelationships: [
          { relationshipType: 'OWNER', identifier: 'urn:li:userGeneratedContent' },
        ],
      },
    }),
    signal: ctx.signal,
  });
  const value = registered?.value;
  const uploadUrl = value?.uploadMechanism?.['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest']?.uploadUrl;
  const asset = value?.asset;
  if (!uploadUrl || !asset) throw new Error('LinkedIn : URL d’upload introuvable.');
  const upload = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array(buffer),
    signal: ctx.signal,
  });
  if (!upload.ok) {
    const { text, data } = await parseBody(upload);
    throw new Error(`LinkedIn upload : ${apiError(data, text)}`);
  }
  const post = await httpJson('LinkedIn', 'https://api.linkedin.com/v2/ugcPosts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      author,
      lifecycleState: 'PUBLISHED',
      specificContent: {
        'com.linkedin.ugc.ShareContent': {
          shareCommentary: { text: truncate(ctx.caption, 2900) },
          shareMediaCategory: 'VIDEO',
          media: [
            {
              status: 'READY',
              description: { text: truncate(ctx.title, 200) },
              media: asset,
              title: { text: truncate(ctx.title, 200) },
            },
          ],
        },
      },
      visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': visibility },
    }),
    signal: ctx.signal,
  });
  const id = post?.id ? String(post.id) : '';
  return { remoteUrl: id ? `https://www.linkedin.com/feed/update/${id}` : null };
}

/* --------------------------------- Discord ------------------------------- */

async function testDiscord(account: SocialAccountInternal): Promise<AccountTestResult> {
  const webhook = requireField(account, 'webhookUrl');
  const url = new URL(webhook);
  url.searchParams.set('wait', 'true');
  const data = await httpJson('Discord', url.toString(), { method: 'GET' });
  return { ok: true, message: `Webhook connecté${data?.name ? ` : ${data.name}` : ''}` };
}

async function publishDiscord(ctx: PublishContext): Promise<PublishResult> {
  const webhook = requireField(ctx.account, 'webhookUrl');
  const url = new URL(webhook);
  url.searchParams.set('wait', 'true');
  const form = new FormData();
  form.append(
    'payload_json',
    JSON.stringify({ content: truncate(ctx.caption || ctx.title, 1900) }),
  );
  form.append('files[0]', videoBlob(ctx.clip), path.basename(ctx.clip.filePath));
  const response = await fetch(url, { method: 'POST', body: form, signal: ctx.signal });
  const { text, data } = await parseBody(response);
  if (!response.ok) throw new Error(`Discord : ${apiError(data, text)}`);
  const id = data?.id ? String(data.id) : '';
  const channel = data?.channel_id ? String(data.channel_id) : '';
  return {
    remoteUrl: id && channel ? `https://discord.com/channels/${data?.guild_id ?? '@me'}/${channel}/${id}` : null,
  };
}

/* -------------------------------- Telegram ------------------------------- */

async function testTelegram(account: SocialAccountInternal): Promise<AccountTestResult> {
  const token = requireField(account, 'botToken');
  const data = await httpJson('Telegram', `https://api.telegram.org/bot${token}/getMe`);
  return { ok: true, message: `Bot connecté : @${data?.result?.username ?? 'Telegram'}` };
}

async function publishTelegram(ctx: PublishContext): Promise<PublishResult> {
  const token = requireField(ctx.account, 'botToken');
  const chatId = requireField(ctx.account, 'chatId');
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('caption', truncate(ctx.caption || ctx.title, 1000));
  form.append('supports_streaming', 'true');
  form.append('video', videoBlob(ctx.clip), path.basename(ctx.clip.filePath));
  const response = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
    method: 'POST',
    body: form,
    signal: ctx.signal,
  });
  const { text, data } = await parseBody(response);
  if (!response.ok || data?.ok === false) throw new Error(`Telegram : ${apiError(data, text)}`);
  return { remoteUrl: null };
}

/* -------------------------------- Webhook -------------------------------- */

async function testWebhook(account: SocialAccountInternal): Promise<AccountTestResult> {
  const url = requireField(account, 'url');
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Le webhook doit utiliser HTTP ou HTTPS.');
  return {
    ok: true,
    message: 'Webhook prêt. Envoyez un clip pour tester votre automatisation.',
  };
}

async function publishWebhook(ctx: PublishContext): Promise<PublishResult> {
  const url = requireField(ctx.account, 'url');
  const form = new FormData();
  form.append(field(ctx.account, 'fileField') || 'file', videoBlob(ctx.clip), path.basename(ctx.clip.filePath));
  form.append(field(ctx.account, 'captionField') || 'caption', ctx.caption);
  form.append('title', ctx.title);
  form.append('clip_name', ctx.clip.name);
  form.append('project_title', ctx.project.title);
  form.append('platform', 'clipforge');
  const extra = field(ctx.account, 'extraFields');
  if (extra) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(extra);
    } catch {
      throw new Error('Webhook : les champs supplémentaires doivent être un JSON valide.');
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (value === null || value === undefined) continue;
        form.append(key, typeof value === 'string' ? value : JSON.stringify(value));
      }
    }
  }
  const headers: Record<string, string> = {};
  const authHeader = field(ctx.account, 'authHeader');
  if (authHeader) {
    const index = authHeader.indexOf(':');
    if (index > 0) headers[authHeader.slice(0, index).trim()] = authHeader.slice(index + 1).trim();
    else headers.Authorization = authHeader;
  }
  const response = await fetch(url, { method: 'POST', headers, body: form, signal: ctx.signal });
  const { text, data } = await parseBody(response);
  if (!response.ok) throw new Error(`Webhook : ${apiError(data, text)}`);
  const remote =
    (data && (data.url || data.remoteUrl || data.permalink || data.postUrl)) ||
    (data?.data && (data.data.url || data.data.remoteUrl)) ||
    '';
  return { remoteUrl: typeof remote === 'string' && /^https?:\/\//i.test(remote) ? remote : null };
}

/* -------------------------------- Dispatch ------------------------------- */

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('ABORTED'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('ABORTED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function testSocialAccount(account: SocialAccountInternal): Promise<AccountTestResult> {
  try {
    switch (account.platform) {
      case 'youtube':
        return await testYoutube(account);
      case 'tiktok':
        return await testTiktok(account);
      case 'instagram':
        return await testInstagram(account);
      case 'facebook':
        return await testFacebook(account);
      case 'x':
        return await testX(account);
      case 'threads':
        return await testThreads(account);
      case 'linkedin':
        return await testLinkedin(account);
      case 'discord':
        return await testDiscord(account);
      case 'telegram':
        return await testTelegram(account);
      case 'webhook':
        return await testWebhook(account);
      default:
        return { ok: false, message: 'Plateforme non prise en charge.' };
    }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export async function publishClipToAccount(ctx: PublishContext): Promise<PublishResult> {
  switch (ctx.account.platform) {
    case 'youtube':
      return publishYoutube(ctx);
    case 'tiktok':
      return publishTiktok(ctx);
    case 'instagram':
      return publishInstagram(ctx);
    case 'facebook':
      return publishFacebook(ctx);
    case 'x':
      return publishX(ctx);
    case 'threads':
      return publishThreads(ctx);
    case 'linkedin':
      return publishLinkedin(ctx);
    case 'discord':
      return publishDiscord(ctx);
    case 'telegram':
      return publishTelegram(ctx);
    case 'webhook':
      return publishWebhook(ctx);
    default:
      throw new Error('Plateforme non prise en charge.');
  }
}
