/**
 * Builds the ClipForge font library catalog from the public Google Fonts
 * repository and the Google Fonts metadata endpoint.
 *
 * Outputs:
 *   src/main/font-catalog.json   (bundled in the main process)
 *   site/assets/fonts-catalog.json (used by site/fonts.html)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TREE_URL = 'https://api.github.com/repos/google/fonts/git/trees/main?recursive=1';
const META_URL = 'https://fonts.google.com/metadata/fonts';

const norm = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function scoreFile(file) {
  const base = file.base.replace(/\.(ttf|otf)$/i, '');
  let score = 0;
  if (/italic|oblique/i.test(base)) score -= 100;
  if (/\[/.test(base)) score += 5;
  if (/regular\b|roman\b/i.test(base)) score += 40;
  if (/medium\b/i.test(base)) score += 20;
  if (/bold\b/i.test(base)) score += 15;
  if (/black\b|extrabold\b|heavy\b/i.test(base)) score += 8;
  if (/thin|light|hairline/i.test(base)) score -= 10;
  if (/condensed|expanded|semicondensed/i.test(base)) score -= 3;
  score -= base.length * 0.01;
  return score;
}

function prettyFolder(dir) {
  const base = dir.replace(/(vfbeta|vf|sc|tc)$/i, '');
  const spaced = base
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
  return spaced || base;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'ClipForge-catalog-builder' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

const cacheDir = process.env.CLIPFORGE_FONT_CACHE;
async function loadJson(url, fileName) {
  if (cacheDir) {
    const file = path.join(cacheDir, fileName);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return fetchJson(url);
}

const tree = await loadJson(TREE_URL, 'google-fonts-tree.json');
const meta = await loadJson(META_URL, 'gf-metadata.json');

const files = tree.tree.filter((item) => /^(ofl|apache|ufl)\/[^/]+\/[^/]+\.(ttf|otf)$/i.test(item.path));
const byDir = new Map();
for (const file of files) {
  const parts = file.path.split('/');
  if (parts.length !== 3) continue;
  const dir = parts[1];
  if (!byDir.has(dir)) byDir.set(dir, []);
  byDir.get(dir).push({ ...file, base: parts[2] });
}

const dirsByName = new Map();
for (const dir of byDir.keys()) dirsByName.set(norm(dir), dir);

const metaByDir = new Map();
for (const family of meta.familyMetadataList ?? []) {
  const dir = dirsByName.get(norm(family.family));
  if (dir && !metaByDir.has(dir)) metaByDir.set(dir, family);
}

const entries = [];
let popularitySeed = 9000;
for (const [dir, list] of byDir) {
  if (/jsmath|emoji|compattest/i.test(dir)) continue;
  const sorted = [...list].sort((a, b) => scoreFile(b) - scoreFile(a));
  const best = sorted[0];
  if (!best) continue;
  if (/italic|oblique/i.test(best.base)) continue;
  if (best.size > 8 * 1024 * 1024) continue;

  const familyMeta = metaByDir.get(dir);
  const family = familyMeta?.family ?? prettyFolder(dir);
  const category = familyMeta?.category ?? 'Display';
  entries.push({
    id: dir,
    family,
    category,
    file: best.path,
    size: best.size,
    popularity: familyMeta?.popularity ?? popularitySeed++,
    styles: familyMeta ? Object.keys(familyMeta.fonts ?? {}).length : 1,
  });
}

// Remove duplicate families (keep the most popular entry).
const byFamily = new Map();
for (const entry of entries.sort((a, b) => a.popularity - b.popularity || a.family.localeCompare(b.family))) {
  const key = norm(entry.family);
  if (!byFamily.has(key)) byFamily.set(key, entry);
}
const catalog = [...byFamily.values()].sort((a, b) => a.popularity - b.popularity || a.family.localeCompare(b.family));

const totalBytes = catalog.reduce((sum, entry) => sum + entry.size, 0);
for (const target of [
  path.join(ROOT, 'src/main/font-catalog.json'),
  path.join(ROOT, 'site/assets/fonts-catalog.json'),
]) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(catalog));
}

console.log(`Font catalog generated: ${catalog.length} families, ${(totalBytes / 1e6).toFixed(1)} MB total.`);
