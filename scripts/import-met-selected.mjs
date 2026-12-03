import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const dataPath = path.join(root, 'data', 'images.jsonl');
const temp = 'C:/Users/yuyan/AppData/Local/Temp/sym-archive';
const selectedPath = path.join(temp, 'selected.json');
const target = Number(process.env.TARGET_TOTAL || 200);

const cultureZh = {
  china: '中国', europe: '欧洲', 'middle-east-persia': '中东与波斯', 'south-asia': '南亚',
  'east-asia': '东亚', africa: '非洲', americas: '美洲', 'southeast-asia': '东南亚',
  'caucasus-central-asia': '高加索与中亚', pacific: '太平洋', caribbean: '加勒比',
};
const cultureEn = {
  china: 'China', europe: 'Europe', 'middle-east-persia': 'the Middle East and Persia',
  'south-asia': 'South Asia', 'east-asia': 'East Asia', africa: 'Africa', americas: 'the Americas',
  'southeast-asia': 'Southeast Asia', 'caucasus-central-asia': 'the Caucasus and Central Asia',
  pacific: 'the Pacific', caribbean: 'the Caribbean',
};

const selected = JSON.parse(await fs.readFile(selectedPath, 'utf8'));
const existingLines = (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean);
const existing = new Set(existingLines.map((line) => JSON.parse(line).id));
const used = new Set();
for (const line of existingLines) {
  const m = String(JSON.parse(line).id).match(/^met-(\d+)-/);
  if (m) used.add(Number(m[1]));
}

const byCulture = new Map();
for (const item of selected) {
  if (used.has(item.object_id)) continue;
  if (!byCulture.has(item.culture)) byCulture.set(item.culture, []);
  byCulture.get(item.culture).push(item);
}

async function getInfo(id) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`, {
        headers: { 'user-agent': 'shan-you-mu-archive/1.0' },
      });
      if (res.status === 403 || res.status === 429) throw new Error(`rate ${res.status}`);
      if (!res.ok) throw new Error(`status ${res.status}`);
      return await res.json();
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
}

const ready = new Map();
for (const [culture, items] of byCulture) {
  const list = [];
  for (const item of items) {
    if (list.length >= 26) break;
    try {
      const info = await getInfo(item.object_id);
      if (!info || info.isPublicDomain !== true || !info.primaryImage) continue;
      list.push({ ...item, info });
      process.stdout.write(`META ${culture} ${list.length}\r`);
    } catch (error) {
      console.log(`META_FAIL ${item.object_id} ${error.message}`);
    }
    await new Promise((r) => setTimeout(r, 260));
  }
  ready.set(culture, list);
  console.log(`\nREADY ${culture} ${list.length}`);
}

async function download(url, outPath) {
  try {
    const stat = await fs.stat(outPath);
    if (stat.size > 20000) return fs.readFile(outPath);
  } catch {}
  let last;
  for (let i = 1; i <= 3; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'shan-you-mu-archive/1.0' } });
      if (!res.ok) throw new Error(`download ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length < 20000) throw new Error(`too small ${bytes.length}`);
      await fs.writeFile(outPath, bytes);
      return bytes;
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 700 * i));
    }
  }
  throw last;
}

function zhTitle(title) {
  const first = title.split('|')[0].trim();
  return /[\u3400-\u9fff]/.test(first) ? first : '';
}

const records = [];
const failures = [];
let processing = 0;
const cultures = [...ready.keys()];

async function processOne(culture, item) {
  const key = `met-${item.object_id}-archive`;
  if (existing.has(key)) return;
  const info = item.info;
  try {
    const jpgPath = path.join(temp, `${item.object_id}.jpg`);
    const bytes = await download(info.primaryImage, jpgPath);
    const slug = `archive-${culture}`;
    const outDirAbs = path.join(root, 'assets', 'stories', slug);
    await fs.mkdir(outDirAbs, { recursive: true });
    const widths = [480, 960, 1440, 1920];
    let width = 0;
    let height = 0;
    for (const w of widths) {
      const pipeline = sharp(bytes).rotate().resize({ width: w, withoutEnlargement: true });
      const meta = await pipeline.clone().webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
      await fs.writeFile(path.join(outDirAbs, `${key}-${w}.webp`), meta.data);
      await pipeline.clone().avif({ quality: 60 }).toFile(path.join(outDirAbs, `${key}-${w}.avif`));
      if (w === 1920) { width = meta.info.width; height = meta.info.height; }
    }
    await sharp(bytes)
      .rotate()
      .resize({ width: 1200, height: 630, fit: 'cover' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(outDirAbs, `${key}-og.jpg`));
    const stat = await sharp(bytes).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    const dominant = `#${stat[0].toString(16).padStart(2, '0')}${stat[1].toString(16).padStart(2, '0')}${stat[2].toString(16).padStart(2, '0')}`;
    const title = info.title || info.objectName || 'Untitled';
    const titleZh = zhTitle(title);
    const date = info.objectDate || item.date || '';
    const medium = info.medium || item.medium || '';
    const creator = info.artistDisplayName || item.creator || '';
    const record = {
      id: key,
      title,
      title_zh: titleZh,
      creator,
      date,
      culture,
      medium,
      source_url: info.objectURL,
      license: 'CC0',
      credit: 'The Metropolitan Museum of Art, Open Access',
      alt_zh: `${cultureZh[culture]}藏品《${titleZh || title}》${date ? `，${date}` : ''}${medium ? `，${medium}` : ''}。大都会艺术博物馆藏。`,
      alt_en: `${cultureEn[culture]} object: "${title}"${date ? `, ${date}` : ''}${medium ? `, ${medium}` : ''}. The Metropolitan Museum of Art.`,
      focal_point: '50% 50%',
      dominant_color: dominant,
      files: Object.fromEntries(widths.flatMap((w) => [
        [`${w}-avif`, `stories/${slug}/${key}-${w}.avif`],
        [`${w}-webp`, `stories/${slug}/${key}-${w}.webp`],
      ]).concat([['og', `stories/${slug}/${key}-og.jpg`]])),
      story_refs: [],
      status: 'cleared',
      width,
      height,
    };
    records.push(record);
    existing.add(key);
    processing++;
    console.log(`OK ${processing}/${target} ${culture} ${key} ${width}x${height} ${title.slice(0, 60)}`);
    try { await fs.unlink(jpgPath); } catch {}
  } catch (error) {
    failures.push({ id: item.object_id, culture, reason: error.message });
    console.log(`FAIL ${item.object_id} ${culture} ${error.message}`);
  }
}

// Round-robin across cultures so the archive stays balanced.
const cursors = new Map(cultures.map((c) => [c, 0]));
let active = 0;
async function worker() {
  while (processing < target) {
    const candidates = cultures.filter((c) => (cursors.get(c) || 0) < (ready.get(c) || []).length);
    if (!candidates.length) break;
    const culture = candidates[active++ % candidates.length];
    const i = cursors.get(culture) || 0;
    cursors.set(culture, i + 1);
    const item = ready.get(culture)[i];
    await processOne(culture, item);
  }
}
await Promise.all(Array.from({ length: 3 }, () => worker()));

records.sort((a, b) => a.id.localeCompare(b.id));
if (records.length) await fs.appendFile(dataPath, records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
console.log(`DONE added=${records.length} failures=${failures.length}`);
if (failures.length) console.log(JSON.stringify(failures.slice(0, 20), null, 2));
