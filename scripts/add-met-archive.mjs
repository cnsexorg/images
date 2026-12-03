import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const dataPath = path.join(root, 'data', 'images.jsonl');
const temp = 'C:/Users/yuyan/AppData/Local/Temp/sym-archive';
const TARGET_PER = Number(process.env.TARGET_PER || 20);
const MAX_PER_BUCKET = 30;

const buckets = [
  { culture: 'china', queries: ['Chinese garden', 'Chinese princess', 'Chinese lovers'] },
  { culture: 'europe', queries: ['European lovers', 'Dido Aeneas', 'courtly love'] },
  { culture: 'middle-east-persia', queries: ['Persian princess', 'Shahnameh', 'Persian lovers'] },
  { culture: 'south-asia', queries: ['Radha Krishna', 'Indian princess', 'nayika'] },
  { culture: 'east-asia', queries: ['Japanese lovers', 'Genji', 'Korean princess'] },
  { culture: 'africa', queries: ['African woman', 'African king', 'African sculpture'] },
  { culture: 'americas', queries: ['Aztec', 'Maya', 'Inca'] },
  { culture: 'southeast-asia', queries: ['Javanese', 'Thai', 'Burmese'] },
  { culture: 'caucasus-central-asia', queries: ['Caucasus', 'Central Asian', 'Persian carpet'] },
  { culture: 'pacific', queries: ['Pacific islands', 'Oceanic', 'Maori'] },
  { culture: 'caribbean', queries: ['Caribbean', 'Haitian', 'Cuban'] },
];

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

async function json(url, tries = 3) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'shan-you-mu-archive/1.0' } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.json();
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
  throw last;
}

async function searchIds(query, limit = 40, offset = 0) {
  const u = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?q=${encodeURIComponent(query)}&hasImages=true&limit=${limit}&offset=${offset}`;
  const data = await json(u);
  return data.objectIDs || [];
}

async function objectInfo(id) {
  return json(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`);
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

const existingLines = (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean);
const existing = new Set(existingLines.map((line) => JSON.parse(line).id));
const usedObjectIds = new Set();
for (const line of existingLines) {
  const m = String(JSON.parse(line).id).match(/^met-(\d+)-/);
  if (m) usedObjectIds.add(Number(m[1]));
}

await fs.mkdir(temp, { recursive: true });
const records = [];
const failures = [];

for (const bucket of buckets) {
  const ids = [];
  const seen = new Set();
  for (const query of bucket.queries) {
    for (const offset of [0, 40, 80]) {
      if (ids.length >= MAX_PER_BUCKET * 3) break;
      try {
        for (const id of await searchIds(query, 40, offset)) {
          if (!seen.has(id)) { seen.add(id); ids.push(id); }
        }
      } catch (error) {
        failures.push({ bucket: bucket.culture, query, offset, reason: error.message });
      }
    }
  }

  let picked = 0;
  let cursor = 0;
  async function worker() {
    while (picked < TARGET_PER && cursor < ids.length) {
      const id = ids[cursor++];
      if (usedObjectIds.has(id)) continue;
      let info;
      try {
        info = await objectInfo(id);
      } catch (error) {
        failures.push({ bucket: bucket.culture, id, reason: `object ${error.message}` });
        continue;
      }
      if (!info || info.isPublicDomain !== true || !info.primaryImage) continue;
      usedObjectIds.add(id);
      const slug = `archive-${bucket.culture}`;
      const key = `met-${id}-archive`;
      pick: {
        if (existing.has(key)) break pick;
        try {
          const jpgPath = path.join(temp, `${id}.jpg`);
          const bytes = await download(info.primaryImage, jpgPath);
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
          const date = info.objectDate || '';
          const medium = info.medium || '';
          const maker = info.artistDisplayName || '';
          const zhType = info.objectName ? `${info.objectName}` : '藏品';
          const record = {
            id: key,
            title,
            title_zh: '',
            creator: maker,
            date,
            culture: bucket.culture,
            medium,
            source_url: info.objectURL,
            license: 'CC0',
            credit: 'The Metropolitan Museum of Art, Open Access',
            alt_zh: `${cultureZh[bucket.culture]}藏品《${title}》${date ? `，${date}` : ''}${medium ? `，${medium}` : ''}。大都会艺术博物馆藏。`,
            alt_en: `${cultureEn[bucket.culture]} object: "${title}"${date ? `, ${date}` : ''}${medium ? `, ${medium}` : ''}. The Metropolitan Museum of Art.`,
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
          picked++;
          console.log(`OK ${bucket.culture} ${picked}/${TARGET_PER} ${key} ${width}x${height} ${title}`);
        } catch (error) {
          failures.push({ bucket: bucket.culture, id, reason: error.message });
        }
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  console.log(`BUCKET ${bucket.culture} picked=${picked}`);
}

records.sort((a, b) => a.id.localeCompare(b.id));
if (records.length) {
  await fs.appendFile(dataPath, records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
}
console.log(`DONE added=${records.length} failures=${failures.length}`);
if (failures.length) console.log(JSON.stringify(failures.slice(0, 30), null, 2));
