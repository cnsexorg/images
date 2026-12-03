import fs from 'node:fs/promises';
import path from 'node:path';

const ids = process.argv.slice(2);
if (!ids.length) throw new Error('usage: node remove-ids.mjs <id> [...]');
const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const dataPath = path.join(root, 'data', 'images.jsonl');
const lines = (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean);
const keep = [];
const removed = [];
for (const line of lines) {
  const record = JSON.parse(line);
  if (ids.includes(record.id)) {
    removed.push(record);
    for (const rel of Object.values(record.files || {})) {
      const file = path.join(root, 'assets', rel.replace(/^stories\//, 'stories/'));
      await fs.unlink(file).catch(() => {});
    }
  } else {
    keep.push(line);
  }
}
await fs.writeFile(dataPath, keep.join('\n') + '\n');
console.log(`removed ${removed.length}: ${removed.map((r) => r.id).join(', ')}`);
