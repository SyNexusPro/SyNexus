/**
 * Builds the private Hera launcher icon from the ultraviolet X on the SyNexus homepage mark.
 */
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public", "synexus-brand-mark.png");
const resRoot = path.join(root, "android", "app", "src", "hera", "res");

const densities = {
  mdpi: { launcher: 48, foreground: 108 },
  hdpi: { launcher: 72, foreground: 162 },
  xhdpi: { launcher: 96, foreground: 216 },
  xxhdpi: { launcher: 144, foreground: 324 },
  xxxhdpi: { launcher: 192, foreground: 432 },
};

async function glyph() {
  const left = 438;
  const top = 572;
  const width = 112;
  const height = 152;
  const { data, info } = await sharp(source)
    .extract({ left, top, width, height })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const purple = b > 70 && r > 50 && b > g + 18 && r + 10 > g && !(r > 140 && g > 140 && b > 140);
      const edge = x < 6 || x > info.width - 8;
      if (!purple || edge) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      }
    }
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .trim()
    .png()
    .toBuffer();
}

async function compose(size, mark, innerRatio) {
  const inner = Math.max(1, Math.round(size * innerRatio));
  const resized = await sharp(mark)
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
  })
    .composite([{ input: resized, gravity: "centre" }])
    .png()
    .toBuffer();
}

const mark = await glyph();
await sharp(mark).png().toFile("/tmp/hera-x-icon-source.png");

for (const [density, sizes] of Object.entries(densities)) {
  const dir = path.join(resRoot, `mipmap-${density}`);
  await mkdir(dir, { recursive: true });
  await sharp(await compose(sizes.launcher, mark, 0.72)).toFile(path.join(dir, "ic_launcher.png"));
  await sharp(await compose(sizes.launcher, mark, 0.72)).toFile(path.join(dir, "ic_launcher_round.png"));
  const foreground = Math.max(1, Math.round(sizes.foreground * 0.46));
  const resized = await sharp(mark)
    .resize(foreground, foreground, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  await sharp({
    create: {
      width: sizes.foreground,
      height: sizes.foreground,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: "centre" }])
    .png()
    .toFile(path.join(dir, "ic_launcher_foreground.png"));
}

console.log("Hera launcher icons written.");
