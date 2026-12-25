import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const outFile = path.resolve('dist-server/server.cjs');
fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [path.resolve('server.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: outFile,
  external: ['vite', '@vitejs/plugin-react', 'esbuild', 'fsevents'],
  define: {
    'import.meta.url': '__heliumImportMetaUrl',
  },
  banner: {
    js: "const __heliumImportMetaUrl = require('node:url').pathToFileURL(__filename).href;",
  },
});

console.log(`[build:server] Bundled ${outFile}`);
