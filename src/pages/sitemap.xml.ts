import type { APIRoute } from 'astro';
import { readImages } from '../lib/images';

export const GET: APIRoute = () => {
  const origin = 'https://images.cnsex.org';
  const paths = ['/', '/en/', ...readImages().flatMap((image) => [`/image/${image.id}/`, `/en/image/${image.id}/`])];
  const urls = paths.map((path) => `  <url>\n    <loc>${new URL(path, origin).href}</loc>\n  </url>`).join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
