import fs from 'node:fs';
import path from 'node:path';

const cachePath = path.resolve(import.meta.dirname, '..', 'data', 'title-zh-cache.json');
const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
const fixes = new Map([
  ['Figure Pair (asye usu)', '一对人像（asye usu）'],
  ["A Woman's Work", '女子的劳作'],
  ['Power figure (nkisi)', '神力像（恩基西）'],
  ['Kerchief (tensifa)', '头巾（tensifa）'],
  ['Crown (adéńlá)', '冠（adéńlá）'],
]);
let changed = 0;
for (const [title, value] of Object.entries(cache)) {
  if (fixes.has(title)) {
    cache[title] = fixes.get(title);
    changed += 1;
    continue;
  }
  if (typeof value === 'string') {
    const next = value
      .replace(/^数字对/g, '双人像')
      .replace(/力量雕像/g, '神力像')
      .replace(/女人的工作/g, '女子的劳作');
    if (next !== value) {
      cache[title] = next;
      changed += 1;
    }
  }
}
fs.writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`);
console.log(`fixed=${changed} total=${Object.keys(cache).length}`);
