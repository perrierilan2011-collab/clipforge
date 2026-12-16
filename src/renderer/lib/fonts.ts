import { mediaUrl } from '../../shared/media';
import type { InstalledFontInfo } from '../../shared/types';

const loadedKeys = new Set<string>();
const pending = new Map<string, Promise<void>>();

/**
 * Registers user-installed fonts (downloaded through the font library) with
 * the browser so they can be previewed in the subtitle editor and overlays.
 */
export async function loadInstalledFonts(fonts: InstalledFontInfo[]): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const tasks: Promise<void>[] = [];
  for (const font of fonts) {
    const key = `${font.family}|${font.filePath}`;
    if (loadedKeys.has(key)) continue;
    let task = pending.get(key);
    if (!task) {
      task = (async () => {
        try {
          const face = new FontFace(font.family, `url("${mediaUrl(font.filePath)}")`);
          await face.load();
          document.fonts.add(face);
          loadedKeys.add(key);
        } catch (err) {
          console.warn('ClipForge: could not load font', font.family, err);
        } finally {
          pending.delete(key);
        }
      })();
      pending.set(key, task);
    }
    tasks.push(task);
  }
  await Promise.all(tasks);
}
