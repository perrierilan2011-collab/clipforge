/**
 * Generates every ClipForge brand asset from the metallic master logo.
 *
 * Usage:
 *   node build/make-brand-assets.cjs [source-logo.png]
 *
 * Outputs:
 *   build/icon.png / build/icon.ico
 *   resources/icons/icon-*.png, tray*.png
 *   site/assets/icon-*.png
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const pngToIco = require('png-to-ico').default;

const ROOT = path.resolve(__dirname, '..');
const SOURCE = process.argv[2] || path.join(__dirname, 'brand-logo-metallic.png');

if (!fs.existsSync(SOURCE)) {
  console.error(`Missing logo source: ${SOURCE}`);
  process.exit(1);
}

async function trimmedLogo() {
  const { data, info } = await sharp(SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let minX = info.width;
  let minY = info.height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const alpha = data[(y * info.width + x) * 4 + 3];
      if (alpha > 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const pad = 10;
  const left = Math.max(0, minX - pad);
  const top = Math.max(0, minY - pad);
  const width = Math.min(info.width - left, maxX - minX + 1 + pad * 2);
  const height = Math.min(info.height - top, maxY - minY + 1 + pad * 2);
  return sharp(SOURCE).extract({ left, top, width, height }).png().toBuffer();
}

async function makeIcon() {
  const logo = await trimmedLogo();
  const logoMeta = await sharp(logo).metadata();
  const scaled = await sharp(logo)
    .resize({ width: 900, kernel: 'lanczos3' })
    .png()
    .toBuffer();
  const scaledMeta = await sharp(scaled).metadata();

  const backdropSvg = `<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0b0c12"/>
        <stop offset="0.5" stop-color="#11131c"/>
        <stop offset="1" stop-color="#0a1020"/>
      </linearGradient>
      <radialGradient id="topGlow" cx="0.24" cy="0.14" r="0.62">
        <stop offset="0" stop-color="#8b5cf6" stop-opacity="0.42"/>
        <stop offset="0.55" stop-color="#6d28d9" stop-opacity="0.12"/>
        <stop offset="1" stop-color="#6d28d9" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="bottomGlow" cx="0.82" cy="0.88" r="0.62">
        <stop offset="0" stop-color="#2563eb" stop-opacity="0.4"/>
        <stop offset="0.6" stop-color="#1d4ed8" stop-opacity="0.12"/>
        <stop offset="1" stop-color="#1d4ed8" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="stroke" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#e5e7eb" stop-opacity="0.55"/>
        <stop offset="0.5" stop-color="#94a3b8" stop-opacity="0.16"/>
        <stop offset="1" stop-color="#60a5fa" stop-opacity="0.5"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="1024" height="1024" rx="224" ry="224" fill="url(#base)"/>
    <rect x="0" y="0" width="1024" height="1024" rx="224" ry="224" fill="url(#topGlow)"/>
    <rect x="0" y="0" width="1024" height="1024" rx="224" ry="224" fill="url(#bottomGlow)"/>
    <rect x="7" y="7" width="1010" height="1010" rx="218" ry="218" fill="none" stroke="url(#stroke)" stroke-width="3"/>
  </svg>`;

  const backdrop = await sharp(Buffer.from(backdropSvg)).png().toBuffer();
  const composed = await sharp(backdrop)
    .composite([
      {
        input: scaled,
        left: Math.round((1024 - scaledMeta.width) / 2),
        top: Math.round((1024 - scaledMeta.height) / 2),
      },
    ])
    .png()
    .toBuffer();
  const mask = Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" rx="224" ry="224" fill="#fff"/></svg>');
  const rounded = await sharp(mask).png().toBuffer();
  void logoMeta;
  return sharp(composed).composite([{ input: rounded, blend: 'dest-in' }]).png().toBuffer();
}

async function writePng(buffer, file, width) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(buffer).resize({ width, kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(file);
}

(async () => {
  const icon = await makeIcon();
  fs.writeFileSync(path.join(ROOT, 'build/icon.png'), icon);

  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoBuffers = await Promise.all(
    icoSizes.map((size) => sharp(icon).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()),
  );
  fs.writeFileSync(path.join(ROOT, 'build/icon.ico'), await pngToIco(icoBuffers));

  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    await writePng(icon, path.join(ROOT, `resources/icons/icon-${size}.png`), size);
  }
  await writePng(icon, path.join(ROOT, 'resources/icons/tray.png'), 32);
  await writePng(icon, path.join(ROOT, 'resources/icons/tray@2x.png'), 64);

  for (const size of [64, 128, 256, 512]) {
    await writePng(icon, path.join(ROOT, `site/assets/icon-${size}.png`), size);
  }

  console.log('Brand assets generated.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
