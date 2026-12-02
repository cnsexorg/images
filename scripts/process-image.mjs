import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const [source, outDirArg, base, widthsArg = '480,960'] = process.argv.slice(2);

if (!source || !outDirArg || !base) {
  console.error('Usage: node scripts/process-image.mjs <source> <outDir> <base> [widths]');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(root, outDirArg);
const widths = widthsArg
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0);

await fs.mkdir(outDir, { recursive: true });

for (const width of widths) {
  const pipeline = sharp(source).rotate().resize({ width, withoutEnlargement: true });
  await pipeline.clone().avif({ quality: 58 }).toFile(path.join(outDir, `${base}-${width}.avif`));
  await pipeline.clone().webp({ quality: 78 }).toFile(path.join(outDir, `${base}-${width}.webp`));
}

await sharp(source)
  .rotate()
  .resize({ width: 1200, height: 630, fit: 'cover' })
  .jpeg({ quality: 82, mozjpeg: true })
  .toFile(path.join(outDir, `${base}-og.jpg`));

console.log(`processed ${base}: ${widths.join(', ')} avif/webp + og`);
