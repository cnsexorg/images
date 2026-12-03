import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const dataPath = path.join(root, 'data', 'images.jsonl');
const temp = 'C:/Users/yuyan/AppData/Local/Temp/sym-archive';
const TARGET_TOTAL = Number(process.env.TARGET_TOTAL || 200);
const DRY = process.env.DRY === '1';

const queries = [
  'love', 'lovers', 'princess', 'prince', 'wedding', 'garden', 'mythology', 'romance',
  'couple', 'family', 'portrait of a woman', 'portrait of a man', 'dance', 'music',
  'Chinese painting', 'Chinese garden', 'Japanese print', 'Korean art', 'Persian miniature',
  'Shahnameh', 'Indian miniature', 'Mughal', 'Ottoman', 'African mask', 'African sculpture',
  'Aztec', 'Maya', 'Inca', 'Javanese', 'Thai', 'Burmese', 'Khmer', 'Caucasus', 'Central Asia',
  'Hawaiian', 'Maori', 'Pacific', 'Caribbean', 'Haitian', 'Cuban', 'Byzantine', 'Roman',
  'Greek', 'Egyptian', 'Nubian', 'Ethiopian', 'Kongo', 'Yoruba', 'Benin', 'Persian carpet',
  'Turkish textile', 'Japanese kimono', 'Chinese robe', 'wedding dress', 'betrothal',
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

const unsafe = /nude|naked|erotic|homoerotic|brothel|harem|concubine|bather|seduction|rape|abduction|orgy|sensual|courtesan/i;
const rules = [
  ['pacific', /hawaii|maori|polynesi|melanesi|micronesi|pacific|oceania|samoa|tonga|fiji/i],
  ['caribbean', /caribbean|haiti|cuba|jamaica|puerto rico|dominican|trinidad/i],
  ['southeast-asia', /java|indonesi|thai|burma|myanmar|khmer|cambodi|vietnam|philippin|malay|batak|borneo|sumatra/i],
  ['caucasus-central-asia', /caucas|georgia|armen|uzbek|kazakh|turkmen|kyrgyz|central asia|bukhara|samarkand/i],
  ['east-asia', /japan|korea|ryukyu/i],
  ['china', /china|chinese/i],
  ['south-asia', /india|mughal|nepal|tibet|sri lanka|pakistan|bangladesh|rajasthan|deccan/i],
  ['middle-east-persia', /persia|iran|ottoman|turkish|islamic|arab|syria|iraq|mesopot|assyria|babylon|afghan/i],
  ['africa', /africa|egypt|nubia|ethiopia|nigeria|ghana|mali|kongo|congo|benin|yoruba|igbo|zulu|madagascar|morocco|tunis|algeria/i],
  ['europe', /europe|france|italy|rome|roman|greek|greece|britain|england|scotland|ireland|germany|spain|portugal|netherlands|flemish|belgium|austria|hungary|poland|russia|denmark|sweden|norway|switzerland|byzant/i],
  ['americas', /aztec|maya|mexico|peru|inca|native american|plains|pueblo|navajo|hopi|amazon|brazil|andean|colombia|guatemala/i],
];

function mapCulture(info) {
  const text = [info.culture, info.country, info.department, info.title, info.classification].filter(Boolean).join(' ');
  for (const [key, re] of rules) if (re.test(text)) return key;
  return null;
}

async function json(url, tries = 3) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'shan-you-mu-archive/1.0' } });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.json();
    } catch (error) {
      last = error;
      await new Promise((r) => setTimeout(r, 400 * i));
    }
  }
  throw last;
}

const ids = [];
const seen = new Set();
for (const query of queries) {
  for (const offset of [0, 40]) {
    try {
      const u = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?q=${encodeURIComponent(query)}&hasImages=true&limit=40&offset=${offset}`;
      const data = await json(u);
      for (const id of data.objectIDs || []) if (!seen.has(id)) { seen.add(id); ids.push(id); }
    } catch (error) {
      console.log(`SEARCH_FAIL ${query} ${offset} ${error.message}`);
    }
  }
}
console.log(`candidate ids ${ids.length}`);

const existingLines = (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean);
const existing = new Set(existingLines.map((line) => JSON.parse(line).id));
const used = new Set();
for (const line of existingLines) {
  const m = String(JSON.parse(line).id).match(/^met-(\d+)-/);
  if (m) used.add(Number(m[1]));
}

const candidates = [];
let cursor = 0;
async function metaWorker() {
  while (cursor < ids.length && candidates.length < TARGET_TOTAL * 3) {
    const id = ids[cursor++];
    if (used.has(id)) continue;
    try {
      const info = await json(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`);
      if (!info || info.isPublicDomain !== true || !info.primaryImage) continue;
      if (unsafe.test(info.title || '')) continue;
      const culture = mapCulture(info);
      if (!culture) continue;
      used.add(id);
      candidates.push({ id, info, culture });
    } catch {}
  }
}
await Promise.all(Array.from({ length: 10 }, () => metaWorker()));

const byCulture = {};
for (const c of candidates) (byCulture[c.culture] ||= []).push(c);
console.log('DRY', DRY, 'candidates', candidates.length);
for (const [k, v] of Object.entries(byCulture).sort((a, b) => b[1].length - a[1].length)) {
  console.log(k, v.length);
}

if (DRY) process.exit(0);

// Select with a soft per-culture cap, then fill from the largest pools.
const selected = [];
const counts = {};
const cap = 24;
for (const [culture, items] of Object.entries(byCulture)) {
  for (const item of items) {
    if (selected.length >= TARGET_TOTAL) break;
    if ((counts[culture] || 0) >= cap) break;
    selected.push({ ...item, culture });
    counts[culture] = (counts[culture] || 0) + 1;
  }
}
if (selected.length < TARGET_TOTAL) {
  for (const c of candidates) {
    if (selected.length >= TARGET_TOTAL) break;
    if (selected.some((s) => s.id === c.id)) continue;
    selected.push(c);
  }
}
console.log('selected', selected.length, counts);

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

await fs.mkdir(temp, { recursive: true });
const records = [];
const failures = [];
let done = 0;

async function processOne({ id, info, culture }) {
  const key = `met-${id}-archive`;
  if (existing.has(key)) return;
  try {
    const jpgPath = path.join(temp, `${id}.jpg`);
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
    const date = info.objectDate || '';
    const medium = info.medium || '';
    const creator = info.artistDisplayName || '';
    const record = {
      id: key,
      title,
      title_zh: '',
      creator,
      date,
      culture,
      medium,
      source_url: info.objectURL,
      license: 'CC0',
      credit: 'The Metropolitan Museum of Art, Open Access',
      alt_zh: `${cultureZh[culture]}藏品《${title}》${date ? `，${date}` : ''}${medium ? `，${medium}` : ''}。大都会艺术博物馆藏。`,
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
    done++;
    console.log(`OK ${done}/${selected.length} ${culture} ${key} ${width}x${height} ${title}`);
  } catch (error) {
    failures.push({ id, culture, reason: error.message });
  }
}

let q = 0;
async function worker() {
  while (q < selected.length) {
    const item = selected[q++];
    await processOne(item);
  }
}
await Promise.all(Array.from({ length: 4 }, () => worker()));
records.sort((a, b) => a.id.localeCompare(b.id));
if (records.length) await fs.appendFile(dataPath, records.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
console.log(`DONE added=${records.length} failures=${failures.length}`);
if (failures.length) console.log(JSON.stringify(failures.slice(0, 30), null, 2));
