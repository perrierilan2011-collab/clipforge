/**
 * Generates every ClipForge brand asset from the metallic master logo.
 *
 * The output is intentionally background-free: the emblem is extracted from
 * the master artwork, brightened for dark UI surfaces and centered on a
 * transparent square canvas. No colored tile, no rounded backdrop.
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

/** Extract the C / clapperboard / play emblem (without the wordmark) and
 *  keep its original alpha channel untouched. */
async function extractEmblem() {
  const meta = await sharp(SOURCE).metadata();
  const sx = meta.width >= 1200 ? meta.width / 1254 : 1;
  const sy = meta.height >= 1200 ? meta.height / 1254 : 1;
  const crop = {
    left: Math.round(30 * sx),
    top: Math.round(130 * sy),
    width: Math.round(1198 * sx),
    height: Math.round(685 * sy),
  };
  const region = await sharp(SOURCE).ensureAlpha().extract(crop).png().toBuffer();
  const trimmed = await sharp(region).trim({ threshold: 16 }).png().toBuffer();
  // Lift the dark chrome so the transparent mark stays readable on obsidian UI.
  return sharp(trimmed).linear(1.42, 26).modulate({ saturation: 0.86 }).png().toBuffer();
}

async function makeIcon() {
  const emblem = await extractEmblem();
  const canvas = 1024;
  const targetWidth = 928;
  const resized = await sharp(emblem).resize({ width: targetWidth, kernel: 'lanczos3' }).png().toBuffer();
  const meta = await sharp(resized).metadata();
  return sharp({
    create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: resized,
        left: Math.round((canvas - meta.width) / 2),
        top: Math.round((canvas - meta.height) / 2),
      },
    ])
    .png()
    .toBuffer();
}

/** Monochrome light silhouette for the Windows system tray (transparent bg). */
async function makeTrayIcon(emblem, size) {
  const resized = await sharp(emblem)
    .resize({ width: Math.round(size * 0.92), kernel: 'lanczos3' })
    .png()
    .toBuffer();
  const meta = await sharp(resized).metadata();
  const { data, info } = await sharp(resized).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    // Keep a crisp white silhouette, preserving antialiasing from alpha.
    data[i] = 244;
    data[i + 1] = 246;
    data[i + 2] = 250;
    data[i + 3] = a;
  }
  const silhouette = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: silhouette,
        left: Math.round((size - meta.width) / 2),
        top: Math.round((size - meta.height) / 2),
      },
    ])
    .png()
    .toBuffer();
}

async function writePng(buffer, file, width) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(buffer).resize({ width, kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(file);
}

(async () => {
  const icon = await makeIcon();
  const emblem = await extractEmblem();
  fs.writeFileSync(path.join(ROOT, 'build/icon.png'), icon);
  await sharp(icon).toFile(path.join(ROOT, 'build/brand-icon-transparent.png'));

  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoBuffers = await Promise.all(
    icoSizes.map((size) => sharp(icon).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()),
  );
  fs.writeFileSync(path.join(ROOT, 'build/icon.ico'), await pngToIco(icoBuffers));

  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    await writePng(icon, path.join(ROOT, `resources/icons/icon-${size}.png`), size);
  }
  await sharp(await makeTrayIcon(emblem, 32)).png().toFile(path.join(ROOT, 'resources/icons/tray.png'));
  await sharp(await makeTrayIcon(emblem, 64)).png().toFile(path.join(ROOT, 'resources/icons/tray@2x.png'));

  for (const size of [64, 128, 256, 512]) {
    await writePng(icon, path.join(ROOT, `site/assets/icon-${size}.png`), size);
  }

  console.log('Brand assets generated (transparent, background-free).');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
