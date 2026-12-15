/** Build a URL served by the main-process `cfmedia` protocol. */
export function mediaUrl(filePath: string | null | undefined, version?: number | string | null): string {
  if (!filePath) return '';
  const base = `cfmedia://local/?path=${encodeURIComponent(filePath)}`;
  if (version !== undefined && version !== null && version !== '') {
    return `${base}&v=${encodeURIComponent(String(version))}`;
  }
  return base;
}
