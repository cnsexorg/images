import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const dataPath = path.join(root, 'data', 'images.jsonl');
const assets = path.join(root, 'assets');
const backup = path.join(process.env.TEMP || '.', 'images-before-720.jsonl');
const rows = fs.readFileSync(dataPath, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);

fs.copyFileSync(dataPath, backup);
let made = 0;
let skipped = 0;
let failed = 0;

async function processRow(row) {
  const src = row.files?.['960-avif'];
  if (!src) { skipped += 1; return; }
  const source = path.join(assets, src);
  if (!fs.existsSync(source)) { skipped += 1; return; }
  const avifOut = src.replace(/-960\.avif$/, '-720.avif');
  const webpOut = (row.files['960-webp'] || src.replace(/-960\.avif$/, '-960.webp')).replace(/-960\.webp$/, '-720.webp');
  const avifPath = path.join(assets, avifOut);
  const webpPath = path.join(assets, webpOut);
  if (!fs.existsSync(avifPath) || !fs.existsSync(webpPath)) {
    const pipeline = sharp(source).resize({ width: 720, withoutEnlargement: true });
    if (!fs.existsSync(avifPath)) {
      await pipeline.clone().avif({ quality: 50, effort: 4 }).toFile(avifPath);
    }
    if (!fs.existsSync(webpPath)) {
      await pipeline.clone().webp({ quality: 80, effort: 4 }).toFile(webpPath);
    }
    made += 1;
  } else {
    skipped += 1;
  }
  row.files['720-avif'] = avifOut;
  row.files['720-webp'] = webpOut;
}

const queue = rows.slice();
const workers = Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const row = queue.shift();
    try {
      await processRow(row);
      if ((made + skipped) % 50 === 0) console.log(`processed ${made + skipped}/${rows.length}`);
    } catch (error) {
      failed += 1;
      console.error(`failed ${row.id}: ${error.message}`);
    }
  }
});
await Promise.all(workers);

fs.writeFileSync(dataPath, `${rows.map((row) => JSON.stringify(row)).join('\n')}\n`);
console.log(`720 variants: made=${made} skipped=${skipped} failed=${failed} total=${rows.length}`);
console.log(`backup: ${backup}`);
