import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildId = Date.now().toString(36);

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
        reset: path.resolve(__dirname, 'reset.html'),
        'email-verified': path.resolve(__dirname, 'email-verified.html'),
        index: path.resolve(__dirname, 'index.html'),
        'auth-action': path.resolve(__dirname, 'auth-action.html'),
      },
    },
  },
});