import type { APIRoute } from 'astro';
import { imageTitle, imageUrl, readImages } from '../lib/images';

export const GET: APIRoute = () => {
  const origin = 'https://images.cnsex.org';
  const images = readImages();
  const home = `  <url>\n    <loc>${origin}/</loc>\n    <xhtml:link rel="alternate" hreflang="zh-CN" href="${origin}/" />\n    <xhtml:link rel="alternate" hreflang="en" href="${origin}/en/" />\n  </url>\n  <url>\n    <loc>${origin}/en/</loc>\n    <xhtml:link rel="alternate" hreflang="zh-CN" href="${origin}/" />\n    <xhtml:link rel="alternate" hreflang="en" href="${origin}/en/" />\n  </url>`;
  const urls = images
    .flatMap((image) => {
      const title = imageTitle(image, 'zh').replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const file = imageUrl(image, '960-webp');
      const alternates = `\n    <xhtml:link rel="alternate" hreflang="zh-CN" href="${origin}/image/${image.id}/" />\n    <xhtml:link rel="alternate" hreflang="en" href="${origin}/en/image/${image.id}/" />`;
      const imageNode = `\n    <image:image>\n      <image:loc>${origin}${file}</image:loc>\n      <image:title>${title}</image:title>\n      <image:license>${image.source_url.replace(/&/g, '&amp;')}</image:license>\n    </image:image>`;
      return [
        `  <url>\n    <loc>${origin}/image/${image.id}/</loc>${alternates}${imageNode}\n  </url>`,
        `  <url>\n    <loc>${origin}/en/image/${image.id}/</loc>${alternates}${imageNode}\n  </url>`,
      ];
    })
    .join('\n');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${home}\n${urls}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
