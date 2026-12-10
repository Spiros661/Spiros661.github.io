import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { site } from './src/content';

/**
 * Files from the previous site that keep working as-is (the /prep/ dashboard and its data).
 * They are copied into dist/ untouched after each build. Missing ones are skipped.
 */
const PASSTHROUGH = ['CNAME', 'prep', 'prep.js', 'prep.css', 'style.css', 'data', 'resume.pdf'];

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default defineConfig({
  plugins: [
    {
      // Injects title/description from src/content.ts into index.html at build time,
      // so search engines and link previews see real copy without running JS.
      name: 'inject-site-meta',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
          .replace(/%SITE_TITLE%/g, esc(site.title))
          .replace(/%SITE_DESCRIPTION%/g, esc(site.description))
          .replace(/%SITE_URL%/g, esc(site.url))
          .replace(/%SITE_BG%/g, esc(site.background)),
      },
    },
    {
      name: 'copy-legacy-pages',
      apply: 'build',
      closeBundle() {
        for (const p of PASSTHROUGH) {
          if (existsSync(p)) cpSync(p, resolve('dist', p), { recursive: true });
        }
      },
    },
  ],
  build: {
    // Keep generated files away from the root-level legacy files above.
    assetsDir: 'assets',
    target: 'es2020',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          motion: ['gsap', 'lenis'],
        },
      },
    },
  },
  worker: { format: 'es' },
});
