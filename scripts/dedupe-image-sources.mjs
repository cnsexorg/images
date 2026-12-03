import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const imagesPath = path.join(root, 'images', 'data', 'images.jsonl');
const storiesRoot = path.join(root, 'poignant-love-stories', 'stories');
const apply = process.argv.includes('--apply');

const records = fs.readFileSync(imagesPath, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const bySource = new Map();
for (const record of records) {
  const key = record.source_url || `__no_source__:${record.id}`;
  if (!bySource.has(key)) bySource.set(key, []);
  bySource.get(key).push(record);
}

const mapping = new Map();
for (const [source, group] of bySource) {
  if (group.length < 2) continue;
  const primary = [...group].sort((a, b) => {
    const refs = (record) => (Array.isArray(record.story_refs) ? record.story_refs.length : 0);
    return refs(b) - refs(a) || String(a.id).localeCompare(String(b.id));
  })[0];
  for (const record of group) {
    if (record.id !== primary.id) mapping.set(record.id, primary.id);
  }
  const union = new Set(group.flatMap((record) => (Array.isArray(record.story_refs) ? record.story_refs : [])));
  primary.story_refs = [...union];
  console.log(`${source}: ${group.map((record) => record.id).join(' + ')} -> ${primary.id} (${primary.story_refs.length} refs)`);
}

if (!mapping.size) {
  console.log('no duplicate sources');
  process.exit(0);
}

let updatedStories = 0;
for (const door of fs.readdirSync(storiesRoot)) {
  const doorDir = path.join(storiesRoot, door);
  if (!fs.statSync(doorDir).isDirectory()) continue;
  for (const slug of fs.readdirSync(doorDir)) {
    const metaPath = path.join(doorDir, slug, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    const ids = Array.isArray(meta.image_ids) ? meta.image_ids : [];
    const next = [...new Set(ids.map((id) => mapping.get(id) || id))];
    if (next.join('|') !== ids.join('|')) {
      updatedStories += 1;
      if (apply) {
        meta.image_ids = next;
        fs.writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
      }
    }
  }
}

if (apply) {
  const kept = records.filter((record) => !mapping.has(record.id));
  fs.writeFileSync(imagesPath, `${kept.map((record) => JSON.stringify(record)).join('\n')}\n`);
}
console.log(`mapped=${mapping.size} stories_updated=${updatedStories} images=${records.length - mapping.size}${apply ? '' : ' (dry run)'}`);
