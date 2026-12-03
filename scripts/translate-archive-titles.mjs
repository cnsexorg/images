import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dataPath = path.join(root, 'data', 'images.jsonl');
const cachePath = path.join(root, 'data', 'title-zh-cache.json');

const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {};
const records = fs.readFileSync(dataPath, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
const titles = [...new Set(records.filter((record) => !record.title_zh).map((record) => record.title))];
const pending = titles.filter((title) => !(title in cache));
console.log(`unique missing=${titles.length} pending=${pending.length} cached=${Object.keys(cache).length}`);

const hasCjk = (value) => /[\u3400-\u9fff]/.test(value);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function translate(title) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(title)}&langpair=en|zh-CN&de=archive@cnsex.org`;
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (json.responseStatus !== 200) throw new Error(`${json.responseStatus} ${json.responseDetails || ''}`);
      const text = String(json.responseData?.translatedText || '').trim();
      if (text && hasCjk(text) && text.toLowerCase() !== title.toLowerCase()) return text;
      return null;
    } catch (error) {
      if (attempt === 3) {
        console.log(`FAIL ${title} :: ${error.message}`);
        return null;
      }
      await sleep(1200 * attempt);
    }
  }
  return null;
}

let done = 0;
for (const title of pending) {
  cache[title] = await translate(title);
  done += 1;
  if (done % 10 === 0) {
    fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + '\n');
    console.log(`progress ${done}/${pending.length}`);
  }
  await sleep(550);
}
fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + '\n');
const failed = Object.values(cache).filter((value) => !value).length;
console.log(`done=${done} total_cached=${Object.keys(cache).length} failed=${failed}`);
