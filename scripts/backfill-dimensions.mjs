import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const dataPath = path.join(root, 'data', 'images.jsonl');
const lines = fs.readFileSync(dataPath, 'utf8').split('\n').filter((line) => line.trim());
const output = [];

for (const line of lines) {
  const image = JSON.parse(line);
  if (!image.width || !image.height) {
    const candidates = [
      image.files['960-webp'],
      image.files['960-avif'],
      image.files['480-webp'],
      image.files['480-avif'],
    ].filter(Boolean);
    for (const relative of candidates) {
      const filePath = path.join(root, 'assets', relative);
      if (!fs.existsSync(filePath)) continue;
      const metadata = await sharp(filePath).metadata();
      if (metadata.width && metadata.height) {
        image.width = metadata.width;
        image.height = metadata.height;
        break;
      }
    }
  }
  output.push(JSON.stringify(image));
}

fs.writeFileSync(dataPath, `${output.join('\n')}\n`);
console.log(`updated ${output.length} records; ${output.filter((line) => JSON.parse(line).width).length} with dimensions`);
