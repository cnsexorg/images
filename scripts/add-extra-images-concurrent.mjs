import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const storyRoot = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/poignant-love-stories/stories';
const temp = 'C:/Users/yuyan/AppData/Local/Temp/sym-factory';
const mapping = JSON.parse(await fs.readFile(`${temp}/cma-extra.json`, 'utf8'));
const dataPath = path.join(root, 'data', 'images.jsonl');
const downloadDir = path.join(temp, 'cma-downloads2');
await fs.mkdir(downloadDir, { recursive: true });

const typeZh = {
  Print: '版画', Painting: '绘画', Sculpture: '雕塑', Ceramic: '陶瓷器', Vessels: '器物',
  Textile: '织物', Garment: '服饰', Basketry: '编织器', Photograph: '照片', Drawing: '素描',
  Jewelry: '首饰', Lacquer: '漆器', 'Musical Instrument': '乐器', Calligraphy: '书法',
  'Bound Volume': '画册', Manuscript: '手稿', Mask: '面具', 'Furniture and woodwork': '家具',
  'Tools and Equipment': '器物', Wood: '木器', Embroidery: '刺绣', Glass: '玻璃器',
};
const typeEn = {
  Print: 'print', Painting: 'painting', Sculpture: 'sculpture', Ceramic: 'ceramic vessel',
  Vessels: 'vessel', Textile: 'textile', Garment: 'garment', Basketry: 'basket', Photograph: 'photograph',
  Drawing: 'drawing', Jewelry: 'jewelry', Lacquer: 'lacquer object', 'Musical Instrument': 'musical instrument',
  Calligraphy: 'calligraphy', 'Bound Volume': 'album', Manuscript: 'manuscript', Mask: 'mask',
  'Furniture and woodwork': 'furniture', 'Tools and Equipment': 'object', Wood: 'wooden object',
  Embroidery: 'embroidery', Glass: 'glass vessel',
};

const existing = new Set(
  (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line).id),
);
let added = 0;
const failed = [];

async function processImage(info, slug, storyMeta) {
  const id = `cma-${info.id}-${slug}`;
  if (existing.has(id)) return id;
  try {
    const jpgPath = path.join(downloadDir, `${info.id}.jpg`);
    let bytes;
    try {
      bytes = await fs.readFile(jpgPath);
    } catch {
      let lastError;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await fetch(info.image);
          if (!res.ok) throw new Error(`download ${res.status}`);
          bytes = Buffer.from(await res.arrayBuffer());
          await fs.writeFile(jpgPath, bytes);
          break;
        } catch (error) {
          lastError = error;
          await new Promise((r) => setTimeout(r, 600 * attempt));
        }
      }
      if (!bytes) throw lastError || new Error('no bytes');
    }
    if (bytes.length < 20000) throw new Error(`image too small: ${bytes.length}`);

    const outDirAbs = path.join(root, 'assets', 'stories', slug);
    await fs.mkdir(outDirAbs, { recursive: true });
    for (const width of [480, 960]) {
      const pipeline = sharp(bytes).rotate().resize({ width, withoutEnlargement: true });
      await pipeline.clone().avif({ quality: 58 }).toFile(path.join(outDirAbs, `${id}-${width}.avif`));
      await pipeline.clone().webp({ quality: 78 }).toFile(path.join(outDirAbs, `${id}-${width}.webp`));
    }
    await sharp(bytes)
      .rotate()
      .resize({ width: 1200, height: 630, fit: 'cover' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(outDirAbs, `${id}-og.jpg`));

    const stat = await sharp(bytes).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    const dominant = `#${stat[0].toString(16).padStart(2, '0')}${stat[1].toString(16).padStart(2, '0')}${stat[2].toString(16).padStart(2, '0')}`;
    const zhType = typeZh[info.type] || '藏品';
    const enType = typeEn[info.type] || 'object';
    const date = info.date || '';
    const technique = String(info.technique || '').replace(/;.*$/, '').trim();
    const record = {
      id,
      title: info.title,
      title_zh: '',
      creator: '',
      date,
      culture: storyMeta.culture,
      medium: info.technique,
      source_url: info.url,
      license: 'CC0',
      credit: 'Cleveland Museum of Art, Open Access',
      alt_zh: `${zhType}《${info.title}》，${date}${technique ? `，${technique}` : ''}。克利夫兰艺术博物馆藏。`,
      alt_en: `${enType.charAt(0).toUpperCase() + enType.slice(1)}: "${info.title}", ${date}${technique ? `, ${technique}` : ''}. Cleveland Museum of Art.`,
      focal_point: '50% 50%',
      dominant_color: dominant,
      files: {
        '480-avif': `stories/${slug}/${id}-480.avif`,
        '480-webp': `stories/${slug}/${id}-480.webp`,
        '960-avif': `stories/${slug}/${id}-960.avif`,
        '960-webp': `stories/${slug}/${id}-960.webp`,
        og: `stories/${slug}/${id}-og.jpg`,
      },
      story_refs: [storyMeta.id],
      status: 'cleared',
    };
    await fs.appendFile(dataPath, `${JSON.stringify(record)}\n`, 'utf8');
    existing.add(id);
    added++;
    if (added % 10 === 0) console.log(`OK ${added} / 489`);
    return id;
  } catch (error) {
    failed.push({ key: `${slug}`, id, reason: error.message });
    console.error(`FAIL ${slug} ${id}: ${error.message}`);
    return null;
  }
}

const jobs = Object.entries(mapping).map(([key, items]) => ({ key, items }));
let cursor = 0;
async function worker() {
  while (cursor < jobs.length) {
    const job = jobs[cursor++];
    const [door, slug] = job.key.split('/');
    const storyDir = path.join(storyRoot, door, slug);
    const storyMetaPath = path.join(storyDir, 'meta.json');
    const storyMeta = JSON.parse(await fs.readFile(storyMetaPath, 'utf8'));
    const oldIds = Array.isArray(storyMeta.image_ids) ? [...storyMeta.image_ids] : [];
    const newIds = [];
    for (const item of job.items) {
      const id = await processImage(item, slug, storyMeta);
      if (id) newIds.push(id);
    }
    if (newIds.length) {
      if (oldIds.length === 1) {
        storyMeta.image_ids = [...oldIds, ...newIds].slice(0, 3);
      } else if (oldIds.length === 3 && storyMeta.culture === 'middle-east-persia') {
        storyMeta.image_ids = [...newIds, ...oldIds].slice(0, 3);
      } else if (oldIds.length === 3) {
        storyMeta.image_ids = [...newIds, ...oldIds].slice(0, 3);
      }
      storyMeta.image_plan = storyMeta.image_ids.map((imageId) => {
        const item = job.items.find((x) => imageId === `cma-${x.id}-${slug}`);
        return item ? `Cleveland Museum of Art, CC0: ${item.title} (${item.accession || item.id})` : 'The Metropolitan Museum of Art, series image';
      });
      await fs.writeFile(storyMetaPath, `${JSON.stringify(storyMeta, null, 2)}\n`, 'utf8');
    }
  }
}
await Promise.all(Array.from({ length: 6 }, () => worker()));
console.log(`DONE added=${added} failed=${failed.length}`);
if (failed.length) console.log(JSON.stringify(failed, null, 2));
