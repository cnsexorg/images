import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataPath = path.join(root, 'data', 'images.jsonl');
const cachePath = path.join(root, 'data', 'title-zh-cache.json');
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};

const records = fs.readFileSync(dataPath, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
let translated = 0;
let already = 0;
let unresolved = 0;
const unresolvedTitles = [];

for (const record of records) {
  if (String(record.title_zh || '').trim()) {
    already += 1;
  } else if (cache[record.title]) {
    record.title_zh = cache[record.title];
    translated += 1;
  } else {
    unresolved += 1;
    unresolvedTitles.push(record.title);
  }
  record.archive_only = !Array.isArray(record.story_refs) || record.story_refs.length === 0;
}

fs.writeFileSync(dataPath, `${records.map((record) => JSON.stringify(record)).join('\n')}\n`);
console.log(`records=${records.length} already=${already} translated=${translated} unresolved=${unresolved} archive_only=${records.filter((record) => record.archive_only).length}`);
if (unresolvedTitles.length) {
  console.log('unresolved titles:');
  for (const title of [...new Set(unresolvedTitles)].slice(0, 80)) console.log(`- ${title}`);
}
