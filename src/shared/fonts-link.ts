import type { FontInstallSelection } from './types';

const FONT_ID_RE = /^[a-z0-9-]{1,80}$/i;

export const FONT_GROUPS = {
  all: 'all',
  popular: 'popular',
} as const;

/** Parse a `clipforge://fonts?...` deep link into an install selection. */
export function parseFontDeepLink(raw: string): FontInstallSelection | null {
  if (typeof raw !== 'string') return null;
  const input = raw.trim();
  if (!/^clipforge:\/\//i.test(input)) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  const host = (url.hostname || '').toLowerCase();
  const pathPart = decodeURIComponent(url.pathname || '').replace(/^\/+|\/+$/g, '');
  if (host !== 'fonts' && !/^fonts(\/|$)/i.test(pathPart)) return null;

  const group = url.searchParams.get('group')?.trim();
  const rawIds = url.searchParams.getAll('ids').flatMap((value) => value.split(','));
  const singleId = url.searchParams.get('id');
  if (singleId) rawIds.push(singleId);
  const pathAfter = host === 'fonts' ? pathPart : pathPart.replace(/^fonts\/?/i, '');
  if (pathAfter && pathAfter !== 'install') rawIds.push(pathAfter.split('/')[0]);

  const ids = rawIds.map((id) => id.trim()).filter((id) => FONT_ID_RE.test(id));
  if (ids.length) return { ids: [...new Set(ids)] };
  if (group && (group === 'all' || group === 'popular' || /^category:/i.test(group))) {
    return { group: group === 'all' || group === 'popular' ? group : group.slice(0, 120) };
  }
  return null;
}

/** Parse clipboard content: a deep link, a group command or a plain list of font ids. */
export function parseClipboardSelection(text: string): FontInstallSelection | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  if (/^clipforge:\/\//i.test(raw)) return parseFontDeepLink(raw);
  if (/^(group|ids)[:=]/i.test(raw)) {
    if (/^group[:=]/i.test(raw)) {
      const group = raw.slice(raw.indexOf(raw.includes('=') ? '=' : ':') + 1).trim();
      if (group) return { group: group.slice(0, 120) };
    }
    const ids = raw
      .slice(raw.indexOf(raw.includes('=') ? '=' : ':') + 1)
      .split(/[,\s;]+/)
      .map((id) => id.trim())
      .filter((id) => FONT_ID_RE.test(id));
    return ids.length ? { ids: [...new Set(ids)] } : null;
  }
  const ids = raw
    .split(/[\s,;]+/)
    .map((id) => id.trim().toLowerCase())
    .filter((id) => FONT_ID_RE.test(id));
  return ids.length ? { ids: [...new Set(ids)] } : null;
}

export function buildFontDeepLink(selection: FontInstallSelection): string {
  if (selection.group) return `clipforge://fonts?group=${encodeURIComponent(selection.group)}`;
  const ids = (selection.ids ?? []).filter(Boolean);
  if (!ids.length) return 'clipforge://fonts?group=popular';
  return `clipforge://fonts?ids=${ids.map(encodeURIComponent).join(',')}`;
}
