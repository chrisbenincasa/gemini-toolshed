import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const bundles = [
  {
    entry: resolve(root, 'plugins/quartermaster/mcp/server.ts'),
    outfile: resolve(root, 'plugins/quartermaster/mcp/dist/server.mjs'),
  },
  {
    entry: resolve(root, 'plugins/quartermaster/hooks/session-start.ts'),
    outfile: resolve(root, 'plugins/quartermaster/hooks/dist/session-start.mjs'),
  },
  {
    entry: resolve(root, 'plugins/quartermaster/hooks/post-tool-use.ts'),
    outfile: resolve(root, 'plugins/quartermaster/hooks/dist/post-tool-use.mjs'),
  },
];

for (const { entry, outfile } of bundles) {
  mkdirSync(dirname(outfile), { recursive: true });
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    minify: false,
    sourcemap: false,
    banner: {
      js: '#!/usr/bin/env node\n// Bundled with esbuild — do not edit directly. Run `npm run build`.\n',
    },
  });
  console.log(`Built ${outfile.replace(root + '/', '')}`);
}
