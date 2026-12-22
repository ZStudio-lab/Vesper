import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      // Keep the dev watcher away from build output and scratch folders. Without
      // this, Electron verification runs writing profiles inside the repo (or
      // electron-builder rewriting release/) crash Vite with EBUSY.
      ignored: [
        '**/node_modules/**',
        '**/.git/**',
        '**/dist/**',
        '**/dist-electron/**',
        '**/release/**',
        '**/shots/**',
        '**/INSP/**',
        '**/.tmp/**',
        '**/.backup/**',
        '**/.github-pages/**',
        '**/android/**',
        '**/website/**',
        '**/Something/**',
        '**/branding/**',
        '**/packaging/**',
      ],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
