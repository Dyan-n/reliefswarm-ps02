/* global console */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { build } from 'vite';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entryHtml = path.join(rootDir, 'standalone.temp.html');
const outDir = path.join(rootDir, 'dist-single');
const targetHtml = path.join(rootDir, 'reliefswarm-ps02-single.html');

const template = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="ReliefSwarm PS 02 — Standalone Single-File Emergency Logistics Platform" />
    <title>ReliefSwarm | Standalone Emergency Logistics Command</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/standalone/standaloneMain.tsx"></script>
  </body>
</html>`;

fs.writeFileSync(entryHtml, template, 'utf8');

try {
  await build({
    configFile: false,
    root: rootDir,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        'node:crypto': path.join(rootDir, 'src/standalone/nodeCryptoShim.ts'),
      },
    },
    build: {
      outDir,
      emptyOutDir: true,
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: false,
      rollupOptions: {
        input: entryHtml,
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  const builtHtmlPath = path.join(outDir, 'standalone.temp.html');
  let html = fs.readFileSync(builtHtmlPath, 'utf8');

  const assetsDir = path.join(outDir, 'assets');
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];

  // Inline all compiled stylesheets
  const cssParts = assetFiles
    .filter((f) => f.endsWith('.css'))
    .map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8'));
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, '');
  if (cssParts.length > 0) {
    const combinedCss = cssParts.join('\n').replace(/<\/style>/gi, '<\\/style>');
    html = html.replace('</head>', () => `<style>${combinedCss}</style>\n</head>`);
  }

  // Inline the single bundled JS module cleanly before </body>
  const jsFiles = assetFiles.filter((f) => f.endsWith('.js'));
  if (jsFiles.length !== 1) {
    throw new Error(`Expected exactly 1 inlined JS bundle, found: ${jsFiles.join(', ')}`);
  }
  const jsCode = fs
    .readFileSync(path.join(assetsDir, jsFiles[0]), 'utf8')
    .replace(/<\/script/gi, '<\\/script');

  html = html.replace(/<script\b[^>]*type=["']module["'][^>]*><\/script>/gi, '');
  // Use function replacer so minified `$'` / `$&` sequences never expand as String.replace tokens
  html = html.replace('</body>', () => `<script type="module">\n${jsCode}\n</script>\n</body>`);

  fs.writeFileSync(targetHtml, html, 'utf8');
  const bytes = fs.statSync(targetHtml).size;
  console.log(`Generated standalone HTML: ${targetHtml} (${bytes} bytes)`);
} finally {
  fs.rmSync(entryHtml, { force: true });
  fs.rmSync(outDir, { recursive: true, force: true });
}
