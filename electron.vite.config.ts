import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

// CSP only in builds: the dev server's React refresh preamble is an inline script.
const csp: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<head>',
      `<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">`,
    ),
};

export default defineConfig({
  main: { build: { rollupOptions: { external: ['koffi'] } } },
  preload: {},
  renderer: { plugins: [react(), csp], build: { minify: true } },
});
