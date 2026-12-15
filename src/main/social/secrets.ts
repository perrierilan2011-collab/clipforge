import { safeStorage } from 'electron';

/**
 * Social credentials are encrypted with the OS keychain (DPAPI on Windows).
 * The plain fallback is only used on systems where Electron reports that
 * encryption is unavailable, so the feature keeps working instead of losing
 * the user's accounts.
 */
export function encryptSecrets(value: Record<string, string>): string {
  const json = JSON.stringify(value ?? {});
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `safe:${safeStorage.encryptString(json).toString('base64')}`;
    }
  } catch {
    // Fall through to the portable representation.
  }
  return `plain:${Buffer.from(json, 'utf8').toString('base64')}`;
}

export function decryptSecrets(blob: string | null | undefined): Record<string, string> {
  if (!blob || typeof blob !== 'string') return {};
  try {
    if (blob.startsWith('safe:')) {
      const raw = safeStorage.decryptString(Buffer.from(blob.slice(5), 'base64'));
      return normalizeRecord(JSON.parse(raw));
    }
    if (blob.startsWith('plain:')) {
      return normalizeRecord(JSON.parse(Buffer.from(blob.slice(6), 'base64').toString('utf8')));
    }
    return normalizeRecord(JSON.parse(blob));
  } catch {
    return {};
  }
}

function normalizeRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw === 'string') out[key] = raw;
  }
  return out;
}
