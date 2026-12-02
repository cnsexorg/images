import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/images';
const storyRoot = 'C:/Users/yuyan/Desktop/cnsex/shan-you-mu/poignant-love-stories/stories';
const temp = 'C:/Users/yuyan/AppData/Local/Temp/sym-factory';
const mapping = JSON.parse(await fs.readFile(`${temp}/cma-selected.json`, 'utf8'));
const metaById = JSON.parse(await fs.readFile(`${temp}/cma-selected-meta.json`, 'utf8'));
const dataPath = path.join(root, 'data', 'images.jsonl');
const downloadDir = path.join(temp, 'cma-downloads');
await fs.mkdir(downloadDir, { recursive: true });

const typeZh = {
  Print: '版画', Painting: '绘画', Sculpture: '雕塑', Ceramic: '陶瓷器', Vessels: '器物',
  Textile: '织物', Garment: '服饰', Basketry: '编织器', Photograph: '照片', Drawing: '素描',
  Jewelry: '首饰', Lacquer: '漆器', 'Musical Instrument': '乐器', Calligraphy: '书法',
  'Bound Volume': '画册', Manuscript: '手稿', Mask: '面具', 'Furniture and woodwork': '家具',
  'Tools and Equipment': '器物', Wood: '木器',
};
const typeEn = {
  Print: 'print', Painting: 'painting', Sculpture: 'sculpture', Ceramic: 'ceramic vessel',
  Vessels: 'vessel', Textile: 'textile', Garment: 'garment', Basketry: 'basket', Photograph: 'photograph',
  Drawing: 'drawing', Jewelry: 'jewelry', Lacquer: 'lacquer object', 'Musical Instrument': 'musical instrument',
  Calligraphy: 'calligraphy', 'Bound Volume': 'album', Manuscript: 'manuscript', Mask: 'mask',
  'Furniture and woodwork': 'furniture', 'Tools and Equipment': 'object', Wood: 'wooden object',
};
const cultureZh = {
  china: '中国', europe: '欧洲', 'middle-east-persia': '中东与波斯', 'south-asia': '南亚',
  'east-asia': '东亚', africa: '非洲', americas: '美洲',
};

const existing = new Set(
  (await fs.readFile(dataPath, 'utf8')).split('\n').filter(Boolean).map((line) => JSON.parse(line).id),
);
let added = 0;
let skipped = 0;
const failed = [];

for (const [key, cmaId] of Object.entries(mapping)) {
  const [door, slug] = key.split('/');
  const storyDir = path.join(storyRoot, door, slug);
  const storyMetaPath = path.join(storyDir, 'meta.json');
  const storyMeta = JSON.parse(await fs.readFile(storyMetaPath, 'utf8'));
  const info = metaById[key];
  if (!info) { failed.push({ key, reason: 'no metadata' }); continue; }
  const id = `cma-${cmaId}-${slug}`;
  if (existing.has(id)) { skipped++; continue; }

  try {
    const jpgPath = path.join(downloadDir, `${cmaId}.jpg`);
    let bytes;
    try {
      bytes = await fs.readFile(jpgPath);
    } catch {
      const res = await fetch(info.image);
      if (!res.ok) throw new Error(`download ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(jpgPath, bytes);
    }
    if (bytes.length < 20000) throw new Error(`image too small: ${bytes.length}`);

    const outDirAbs = path.join(root, 'assets', 'stories', slug);
    await fs.mkdir(outDirAbs, { recursive: true });
    const base = id;
    const widths = [480, 960];
    for (const width of widths) {
      const pipeline = sharp(bytes).rotate().resize({ width, withoutEnlargement: true });
      await pipeline.clone().avif({ quality: 58 }).toFile(path.join(outDirAbs, `${base}-${width}.avif`));
      await pipeline.clone().webp({ quality: 78 }).toFile(path.join(outDirAbs, `${base}-${width}.webp`));
    }
    await sharp(bytes)
      .rotate()
      .resize({ width: 1200, height: 630, fit: 'cover' })
      .jpeg({ quality: 82, mozjpeg: true })
      .toFile(path.join(outDirAbs, `${base}-og.jpg`));

    const stat = await sharp(bytes).resize(1, 1, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    const dominant = `#${stat[0].toString(16).padStart(2, '0')}${stat[1].toString(16).padStart(2, '0')}${stat[2].toString(16).padStart(2, '0')}`;

    const zhType = typeZh[info.type] || '藏品';
    const enType = typeEn[info.type] || 'object';
    const date = info.creation_date || '';
    const technique = (info.technique || '').replace(/;.*$/, '').trim();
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
        '480-avif': `stories/${slug}/${base}-480.avif`,
        '480-webp': `stories/${slug}/${base}-480.webp`,
        '960-avif': `stories/${slug}/${base}-960.avif`,
        '960-webp': `stories/${slug}/${base}-960.webp`,
        og: `stories/${slug}/${base}-og.jpg`,
      },
      story_refs: [storyMeta.id],
      status: 'cleared',
    };
    await fs.appendFile(dataPath, `${JSON.stringify(record)}\n`, 'utf8');
    existing.add(id);

    const ids = Array.isArray(storyMeta.image_ids) ? storyMeta.image_ids : [];
    if (!ids.includes(id)) ids.push(id);
    storyMeta.image_ids = ids;
    storyMeta.image_plan = [`Cleveland Museum of Art, CC0: ${info.title} (${info.accession})`];
    await fs.writeFile(storyMetaPath, `${JSON.stringify(storyMeta, null, 2)}\n`, 'utf8');
    added++;
    console.log(`OK ${added}: ${key} -> ${id}`);
  } catch (error) {
    failed.push({ key, id, reason: error.message });
    console.error(`FAIL ${key}: ${error.message}`);
  }
}
console.log(`DONE added=${added} skipped=${skipped} failed=${failed.length}`);
if (failed.length) console.log(JSON.stringify(failed, null, 2));
