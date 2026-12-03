import { defineConfig } from 'astro/config';
import shanYouMu from '@shan-you-mu/core/integration';
import site from './site.config.mjs';

export default defineConfig({
  site: 'https://images.cnsex.org',
  output: 'static',
  publicDir: './assets',
  build: {
    format: 'directory',
  },
  integrations: [shanYouMu({ site })],
});
