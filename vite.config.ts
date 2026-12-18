import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function stampServiceWorker(): Plugin {
  return {
    name: 'stamp-service-worker',
    closeBundle() {
      const swPath = path.resolve(rootDir, 'dist', 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const content = fs.readFileSync(swPath, 'utf8');
      const stamped = content.replace('__BUILD_TS__', Date.now().toString(36));
      fs.writeFileSync(swPath, stamped, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), stampServiceWorker()],
  test: {
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts'],
  },
});
