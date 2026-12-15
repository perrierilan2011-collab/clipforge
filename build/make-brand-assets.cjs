/**
 * Generates every ClipForge brand asset from the two master logos.
 *
 * Usage:
 *   node build/make-brand-assets.cjs "<square logo>" "<wide logo>"
 *
 * Outputs:
 *   build/icon.png / build/icon.ico
 *   resources/icons/icon-*.png, tray*.png
 *   site/assets/icon-*.png, logo-wide.jpg
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const pngToIco = require('png-to-ico').default;

const ROOT = path.resolve(__dirname, '..');
const SQUARE_SRC = process.argv[2] || '';
const WIDE_SRC = process.argv[3] || '';

if (!SQUARE_SRC || !fs.existsSync(SQUARE_SRC)) {
  console.error('Missing square logo path.');
  process.exit(1);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

async function extractMark() {
  const crop = { left: 120, top: 80, width: 1080, height: 660 };
  const { data, info } = await sharp(SQUARE_SRC)
    .extract(crop)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const x = (i / 4) % info.width;
    const y = Math.floor(i / 4 / info.width);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max - min;
    const brightness = Math.max(0, Math.min(1, (max - 48) / 105));
    const chroma = Math.max(0, Math.min(1, (sat - 42) / 95));
    let alpha = Math.pow(Math.max(brightness, chroma * 0.85), 0.85);
    const topLeftMask = 1 - (1 - smoothstep(110, 230, x)) * (1 - smoothstep(240, 380, y));
    const bottomRightMask = smoothstep(960, 1040, x) * smoothstep(560, 630, y);
    alpha *= topLeftMask * (1 - bottomRightMask);
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = Math.round(alpha * 255);
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .modulate({ saturation: 1.12, brightness: 1.08 })
    .png()
    .toBuffer();
}

async function makeIcon() {
  const mark = await extractMark();
  const targetWidth = 920;
  const scaled = await sharp(mark).resize({ width: targetWidth, kernel: 'lanczos3' }).png().toBuffer();
  const scaledMeta = await sharp(scaled).metadata();

  const backdropSvg = `<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#08080d"/>
        <stop offset="0.55" stop-color="#0d0c18"/>
        <stop offset="1" stop-color="#11101f"/>
      </linearGradient>
      <radialGradient id="magenta" cx="0.18" cy="0.16" r="0.55">
        <stop offset="0" stop-color="#a21caf" stop-opacity="0.55"/>
        <stop offset="0.6" stop-color="#701a75" stop-opacity="0.16"/>
        <stop offset="1" stop-color="#701a75" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="blue" cx="0.86" cy="0.84" r="0.6">
        <stop offset="0" stop-color="#2563eb" stop-opacity="0.5"/>
        <stop offset="0.65" stop-color="#1e3a8a" stop-opacity="0.14"/>
        <stop offset="1" stop-color="#1e3a8a" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="stroke" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#f0abfc" stop-opacity="0.5"/>
        <stop offset="0.5" stop-color="#a78bfa" stop-opacity="0.2"/>
        <stop offset="1" stop-color="#38bdf8" stop-opacity="0.5"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="1024" height="1024" rx="222" ry="222" fill="url(#base)"/>
    <rect x="0" y="0" width="1024" height="1024" rx="222" ry="222" fill="url(#magenta)"/>
    <rect x="0" y="0" width="1024" height="1024" rx="222" ry="222" fill="url(#blue)"/>
    <rect x="7" y="7" width="1010" height="1010" rx="216" ry="216" fill="none" stroke="url(#stroke)" stroke-width="3"/>
  </svg>`;

  const backdrop = await sharp(Buffer.from(backdropSvg)).png().toBuffer();
  const composed = await sharp(backdrop)
    .composite([
      {
        input: scaled,
        left: Math.round((1024 - scaledMeta.width) / 2),
        top: Math.round((1024 - scaledMeta.height) / 2 - 8),
      },
    ])
    .png()
    .toBuffer();
  const mask = Buffer.from('<svg width="1024" height="1024"><rect width="1024" height="1024" rx="222" ry="222" fill="#fff"/></svg>');
  const rounded = await sharp(mask).png().toBuffer();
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

  if (WIDE_SRC && fs.existsSync(WIDE_SRC)) {
    await sharp(WIDE_SRC)
      .resize({ width: 1200, height: 675, fit: 'cover', position: 'centre' })
      .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
      .toFile(path.join(ROOT, 'site/assets/logo-wide.jpg'));
  }

  console.log('Brand assets generated.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
