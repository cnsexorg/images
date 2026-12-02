import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://images.cnsex.org',
  output: 'static',
  publicDir: './assets',
  build: {
    format: 'directory',
  },
});
