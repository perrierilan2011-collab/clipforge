#!/usr/bin/env node
/**
 * Packages the unpacked Chrome extension (extension/) into a ZIP served by
 * the website: site/downloads/clipforge-extension-v<version>.zip
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extDir = path.join(root, 'extension');
const manifestPath = path.join(extDir, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const outDir = path.join(root, 'site', 'downloads');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, `clipforge-extension-v${manifest.version}.zip`);

const zip = new AdmZip();
const files = [];
function walk(dir, prefix = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(full, rel);
    else if (/\.(js|json|html|css|png|svg)$/i.test(entry.name)) files.push({ full, rel });
  }
}
walk(extDir);
files.sort((a, b) => a.rel.localeCompare(b.rel));
for (const file of files) zip.addFile(file.rel, fs.readFileSync(file.full));
zip.writeZip(outFile);

console.log(`Packed ${files.length} files -> ${path.relative(root, outFile)} (${fs.statSync(outFile).size} bytes)`);
for (const file of files) console.log(`  ${file.rel}`);
