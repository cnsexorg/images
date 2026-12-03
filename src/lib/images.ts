import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { imageSchema, type ImageMeta } from '@shan-you-mu/core/schema';

const dataPath = path.join(process.cwd(), 'data', 'images.jsonl');
const requireFromImages = createRequire(path.join(process.cwd(), 'package.json'));

export const cultureLabels: Record<string, { zh: string; en: string }> = {
  china: { zh: '中国', en: 'China' },
  europe: { zh: '欧洲', en: 'Europe' },
  'middle-east-persia': { zh: '中东与波斯', en: 'Middle East & Persia' },
  'south-asia': { zh: '南亚', en: 'South Asia' },
  'east-asia': { zh: '东亚', en: 'East Asia' },
  africa: { zh: '非洲', en: 'Africa' },
  americas: { zh: '美洲', en: 'Americas' },
  'southeast-asia': { zh: '东南亚', en: 'Southeast Asia' },
  'caucasus-central-asia': { zh: '高加索与中亚', en: 'Caucasus & Central Asia' },
  'pacific': { zh: '太平洋', en: 'Pacific' },
  'caribbean': { zh: '加勒比', en: 'Caribbean' },
};

let cache: ImageMeta[] | undefined;

export function readImages(): ImageMeta[] {
  if (cache) return cache;
  if (!fs.existsSync(dataPath)) {
    cache = [];
    return cache;
  }
  cache = fs
    .readFileSync(dataPath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const result = imageSchema.safeParse(JSON.parse(line));
      if (!result.success) {
        throw new Error(`images.jsonl 第 ${index + 1} 行不符合 schema：${result.error.message}`);
      }
      return result.data;
    })
    .filter((image) => image.status === 'cleared' || image.status === 'published');
  return cache;
}

export function imageUrl(image: ImageMeta, key = '960-webp'): string {
  const file = image.files[key];
  return file ? `/${file}` : '';
}

export function imageAlt(image: ImageMeta, lang: 'zh' | 'en'): string {
  const alt = lang === 'en' ? image.alt_en : image.alt_zh;
  if (lang === 'zh' && image.title_zh && image.title) {
    return alt.replace(image.title, image.title_zh);
  }
  return alt;
}

export function imageTitle(image: ImageMeta, lang: 'zh' | 'en'): string {
  return lang === 'zh' ? image.title_zh || '图像档案' : image.title;
}

export function cultureLabel(culture: string, lang: 'zh' | 'en'): string {
  return cultureLabels[culture]?.[lang] ?? culture;
}

export function archivePayload(lang: 'zh' | 'en') {
  return readImages()
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((image) => ({
      id: image.id,
      title: imageTitle(image, lang),
      culture: image.culture,
      cultureLabel: cultureLabel(image.culture, lang),
      date: image.date || (lang === 'en' ? 'date unknown' : '年代未详'),
      alt: imageAlt(image, lang),
      href: lang === 'en' ? `/en/image/${image.id}/` : `/image/${image.id}/`,
      license: image.license,
      credit: image.credit,
      width: image.width || 960,
      height: image.height || 720,
      webp480: imageUrl(image, '480-webp'),
      webp960: imageUrl(image, '960-webp'),
      avif480: imageUrl(image, '480-avif'),
      avif960: imageUrl(image, '960-avif'),
      width480: Math.min(480, image.width || 480),
      width960: Math.min(960, image.width || 960),
    }));
}

export type StoryRef = {
  id: string;
  slug: string;
  door: string;
  titleZh: string;
  titleEn: string;
};

let storyCache: StoryRef[] | undefined;

function contentRoot(): string {
  try {
    return path.dirname(requireFromImages.resolve('@shan-you-mu/content/package.json'));
  } catch {
    const fallback = path.resolve(process.cwd(), '..', 'poignant-love-stories');
    if (fs.existsSync(path.join(fallback, 'package.json'))) return fallback;
    throw new Error(`无法定位 @shan-you-mu/content：既不在 node_modules，也不在 ${fallback}`);
  }
}

export function readStories(): StoryRef[] {
  if (storyCache) return storyCache;
  const root = path.join(contentRoot(), 'stories');
  if (!fs.existsSync(root)) {
    storyCache = [];
    return storyCache;
  }
  const stories: StoryRef[] = [];
  for (const door of fs.readdirSync(root, { withFileTypes: true })) {
    if (!door.isDirectory()) continue;
    for (const slug of fs.readdirSync(path.join(root, door.name), { withFileTypes: true })) {
      if (!slug.isDirectory()) continue;
      const metaPath = path.join(root, door.name, slug.name, 'meta.json');
      if (!fs.existsSync(metaPath)) continue;
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      stories.push({
        id: meta.id,
        slug: slug.name,
        door: meta.door,
        titleZh: meta.title_zh,
        titleEn: meta.title_en,
      });
    }
  }
  storyCache = stories;
  return storyCache;
}

export function storyForRef(id: string): StoryRef | undefined {
  return readStories().find((story) => story.id === id);
}

export function storyHref(story: StoryRef, lang: 'zh' | 'en'): string {
  return `https://${story.door}.cnsex.org${lang === 'en' ? '/en' : ''}/stories/${story.slug}/`;
}
