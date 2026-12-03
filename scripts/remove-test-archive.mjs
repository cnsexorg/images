import fs from 'node:fs';
import path from 'node:path';
const dataPath = 'data/images.jsonl';
const lines = fs.readFileSync(dataPath, 'utf8').split('\n').filter(Boolean);
const keep = [];
let removed = 0;
for (const line of lines) {
  const r = JSON.parse(line);
  if (/^met-\d+-archive$/.test(r.id) && (!r.story_refs || r.story_refs.length === 0)) { removed++; continue; }
  keep.push(line);
}
fs.writeFileSync(dataPath, keep.join('\n') + '\n');
for (const dir of fs.readdirSync('assets/stories')) {
  if (dir.startsWith('archive-')) fs.rmSync(path.join('assets/stories', dir), { recursive: true, force: true });
}
console.log('removed records', removed, 'remaining', keep.length);
