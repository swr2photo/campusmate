import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildId = Date.now().toString(36);

function readVersionMeta() {
  try {
    const appJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../app.json'), 'utf8'));
    const version = String(appJson?.expo?.version || '').trim();
    const build = String(appJson?.expo?.android?.versionCode || appJson?.expo?.ios?.buildNumber || '').trim();
    if (version) return { version, build: build || 'web' };
  } catch {}
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, './package.json'), 'utf8'));
    return { version: String(pkg?.version || '1.0.0'), build: 'web' };
  } catch {
    return { version: '1.0.0', build: 'web' };
  }
}

const versionMeta = readVersionMeta();

function buildVersionFile() {
  return {
    name: 'build-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId }) + '\n' });
    },
  };
}

export default defineConfig({
  plugins: [buildVersionFile(), react(), tailwindcss()],
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
    __APP_VERSION__: JSON.stringify(versionMeta.version),
    __APP_BUILD__: JSON.stringify(versionMeta.build),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../public'),
    emptyOutDir: false,
    assetsDir: 'hosted-assets',
    rollupOptions: {
      input: {
        admin: path.resolve(__dirname, 'admin.html'),
        app: path.resolve(__dirname, 'app.html'),
        promo: path.resolve(__dirname, 'promo.html'),
        reset: path.resolve(__dirname, 'reset.html'),
        'email-verified': path.resolve(__dirname, 'email-verified.html'),
        index: path.resolve(__dirname, 'index.html'),
        'auth-action': path.resolve(__dirname, 'auth-action.html'),
        '404': path.resolve(__dirname, '404.html'),
      },
    },
  },
});