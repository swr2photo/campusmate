import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../web/node_modules/vite/dist/node/index.js';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Isolated build: do not load the production config's hosted-assets cleanup plugin.
await build({
  configFile: false,
  root: path.join(root, 'web'),
  build: {
    outDir: path.join(root, 'artifacts/observability-20261103/web-build'),
    emptyOutDir: false,
    rollupOptions: { input: path.join(root, 'web/admin.html') },
  },
});
