import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const storyRoot = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/poignant-love-stories/stories';
const temp = 'C:/Users/yuyan/AppData/Local/Temp/sym-factory';
const pools = JSON.parse(await fs.readFile(`${temp}/cma-pools.json`, 'utf8'));
const dataPath = path.join(root, 'data', 'images.jsonl');
const allRecords = (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line));
const usedIds = new Set(allRecords.map((x) => Number(String(x.id).split('-')[1])).filter(Boolean));
const usedTitles = new Set(allRecords.map((x) => String(x.title).toLowerCase()));
const usedStoryImages = new Set();
const stories = [];
for (const door of await fs.readdir(storyRoot)) {
  const doorDir = path.join(storyRoot, door);
  if (!(await fs.stat(doorDir)).isDirectory()) continue;
  for (const slug of await fs.readdir(doorDir)) {
    const metaPath = path.join(doorDir, slug, 'meta.json');
    const meta = JSON.parse(await fs.readFile(metaPath, 'utf8'));
    const ids = Array.isArray(meta.image_ids) ? meta.image_ids : [];
    if (new Set(ids).size !== ids.length) stories.push({ key: `${door}/${slug}`, door, slug, meta, ids });
    for (const id of ids) usedStoryImages.add(id);
  }
}
const countryMap = [
  ['法国', 'France'], ['意大利', 'Italy'], ['罗马', 'Italy'], ['英国', 'England'], ['英格兰', 'England'],
  ['伦敦', 'England'], ['德国', 'Germany'], ['西班牙', 'Spain'], ['奥地利', 'Austria'], ['希腊', 'Greece'],
  ['俄罗斯', 'Russia'], ['爱尔兰', 'Ireland'], ['葡萄牙', 'Portugal'], ['瑞士', 'Switzerland'],
  ['荷兰', 'Netherlands'], ['比利时', 'Belgium'], ['波兰', 'Poland'], ['丹麦', 'Denmark'],
  ['挪威', 'Norway'], ['瑞典', 'Sweden'], ['捷克', 'Czech'], ['匈牙利', 'Hungary'],
];
function countryFromPlace(place = '') {
  for (const [zh, en] of countryMap) if (place.includes(zh)) return en;
  return 'Italy';
}
function cultureKey(meta, slug) {
  if (/cleopatra/.test(slug)) return 'Egypt';
  if (meta.culture === 'china') return 'China';
  if (meta.culture === 'europe') return countryFromPlace(meta.place);
  if (meta.culture === 'south-asia') return 'India';
  if (meta.culture === 'africa') return 'Africa';
  if (meta.culture === 'americas') return /frida|malinche|mexico/.test(slug) ? 'Mexico' : 'United States';
  if (meta.culture === 'east-asia') return /korea|chunhyang/.test(slug) ? 'Korea' : 'Japan';
  if (meta.culture === 'middle-east-persia') {
    if (/gilgamesh/.test(slug)) return 'Iraq';
    if (/jacob|rachel|isaac|rebekah|ishmael|generation/.test(slug)) return 'Iraq';
    if (/sheba|solomon|moses|esther/.test(slug)) return 'Egypt';
    return 'Iran';
  }
  return 'China';
}
const stop = new Set(['first-sight', 'secret', 'true', 'love', 'memory', 'story', 'legend', 'history', 'myth', 'oral', 'literature', 'the', 'and']);
function termsFor(meta, slug) {
  const terms = new Set();
  for (const m of meta.motifs || []) {
    const x = String(m).toLowerCase().trim();
    if (x.length > 2 && !stop.has(x)) terms.add(x);
  }
  for (const w of String(meta.title_en || '').toLowerCase().split(/[^a-z]+/)) {
    if (w.length > 3 && !stop.has(w)) terms.add(w);
  }
  if (meta.place) terms.add(String(meta.place).toLowerCase());
  return [...terms];
}
function score(item, terms) {
  const text = `${item.title} ${item.culture} ${item.technique}`.toLowerCase();
  let s = 0;
  for (const term of terms) if (term && text.includes(term)) s += 5;
  if (['Painting', 'Print', 'Drawing', 'Textile', 'Garment', 'Sculpture', 'Ceramic', 'Lacquer', 'Calligraphy'].includes(item.type)) s += 3;
  if (['Manuscript', 'Bound Volume'].includes(item.type)) s -= 2;
  return s;
}
function pick(meta, slug, excludedTypes) {
  const pool = pools[cultureKey(meta, slug)] || pools.China || [];
  const ranked = pool
    .filter((x) => x.image && !usedIds.has(x.id) && !usedTitles.has(String(x.title).toLowerCase()) && !/coin|medal/i.test(String(x.type)))
    .map((x) => ({ x, s: score(x, termsFor(meta, slug)) }))
    .sort((a, b) => b.s - a.s);
  return ranked.find(({ x }) => !excludedTypes.has(x.type))?.x || ranked[0]?.x;
}

const typeZh = { Print: '版画', Painting: '绘画', Sculpture: '雕塑', Ceramic: '陶瓷器', Textile: '织物', Garment: '服饰', Photograph: '照片', Drawing: '素描', Jewelry: '首饰', Lacquer: '漆器', Calligraphy: '书法', 'Bound Volume': '画册', Manuscript: '手稿' };
const typeEn = { Print: 'print', Painting: 'painting', Sculpture: 'sculpture', Ceramic: 'ceramic vessel', Textile: 'textile', Garment: 'garment', Photograph: 'photograph', Drawing: 'drawing', Jewelry: 'jewelry', Lacquer: 'lacquer object', Calligraphy: 'calligraphy', 'Bound Volume': 'album', Manuscript: 'manuscript' };
const added = [];

for (const { key, slug, meta, ids } of stories) {
  const unique = [...new Set(ids)];
  const existingTypes = new Set(unique.map((id) => {
    const rec = allRecords.find((x) => x.id === id);
    return rec?.medium || '';
  }));
  // Existing records do not store type; derive visual type from likely object if needed.
  let item;
  for (let attempt = 0; attempt < 5 && !item; attempt++) {
    item = pick(meta, slug, existingTypes);
    if (item) {
      const clash = [...usedStoryImages].some((id) => id.includes(`-${item.id}-`));
      if (clash) item = null;
    }
  }
  if (!item) { console.error(`NO CANDIDATE ${key}`); continue; }
  const id = `cma-${item.id}-${slug}`;
  const jpgPath = path.join(temp, 'cma-downloads2', `${item.id}.jpg`);
  let bytes;
  try {
    bytes = await fs.readFile(jpgPath);
  } catch {
    const res = await fetch(item.image);
    if (!res.ok) throw new Error(`download ${res.status}`);
    bytes = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(jpgPath, bytes);
  }
  const outDir = path.join(root, 'assets', 'stories', slug);
  await fs.mkdir(outDir, { recursive: true });
  for (const width of [480, 960]) {
    const pipeline = sharp(bytes).rotate().resize({ width, withoutEnlargement: true });
    await pipeline.clone().avif({ quality: 58 }).toFile(path.join(outDir, `${id}-${width}.avif`));
    await pipeline.clone().webp({ quality: 78 }).toFile(path.join(outDir, `${id}-${width}.webp`));
  }
  await sharp(bytes).rotate().resize({ width: 1200, height: 630, fit: 'cover' }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(outDir, `${id}-og.jpg`));
  const stat = await sharp(bytes).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const dominant = `#${stat[0].toString(16).padStart(2, '0')}${stat[1].toString(16).padStart(2, '0')}${stat[2].toString(16).padStart(2, '0')}`;
  const date = item.date || '';
  const technique = String(item.technique || '').replace(/;.*$/, '').trim();
  const zhType = typeZh[item.type] || '藏品';
  const enType = typeEn[item.type] || 'object';
  const record = {
    id, title: item.title, title_zh: '', creator: '', date, culture: meta.culture, medium: item.technique,
    source_url: item.url, license: 'CC0', credit: 'Cleveland Museum of Art, Open Access',
    alt_zh: `${zhType}《${item.title}》，${date}${technique ? `，${technique}` : ''}。克利夫兰艺术博物馆藏。`,
    alt_en: `${enType.charAt(0).toUpperCase() + enType.slice(1)}: "${item.title}", ${date}${technique ? `, ${technique}` : ''}. Cleveland Museum of Art.`,
    focal_point: '50% 50%', dominant_color: dominant,
    files: { '480-avif': `stories/${slug}/${id}-480.avif`, '480-webp': `stories/${slug}/${id}-480.webp`, '960-avif': `stories/${slug}/${id}-960.avif`, '960-webp': `stories/${slug}/${id}-960.webp`, og: `stories/${slug}/${id}-og.jpg` },
    story_refs: [meta.id], status: 'cleared',
  };
  await fs.appendFile(dataPath, `${JSON.stringify(record)}\n`, 'utf8');
  usedIds.add(item.id);
  usedTitles.add(String(item.title).toLowerCase());
  usedStoryImages.add(id);
  meta.image_ids = [...unique, id];
  meta.image_plan = meta.image_ids.map((imageId) => {
    if (imageId === id) return `Cleveland Museum of Art, CC0: ${item.title} (${item.accession || item.id})`;
    return `Cleveland Museum of Art, CC0: collection image`;
  });
  await fs.writeFile(path.join(storyRoot, meta.door, slug, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  added.push({ key, id, title: item.title, type: item.type });
}
console.log(JSON.stringify({ fixed: stories.length, added }, null, 2));
