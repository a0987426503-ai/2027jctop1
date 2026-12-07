import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { getPrimaryApexOrigin } from './src/lib/apex-origin.ts';

export default defineConfig({
  site: getPrimaryApexOrigin(),
  output: 'static',
  trailingSlash: 'always',
  vite: {
    plugins: [tailwindcss()],
  },
});
