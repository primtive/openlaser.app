/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

const PORT = 5190;

export default defineConfig(({ mode }) => ({
  // Relative base so the same build runs from a GitHub Pages project path or a custom domain.
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      $lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
      $app: fileURLToPath(new URL('./src/app', import.meta.url)),
      // The app builds from libopenlaser's source, so a change there shows up at once.
      libopenlaser: fileURLToPath(new URL('./packages/libopenlaser/src', import.meta.url)),
    },
    conditions: mode === 'test' ? ['browser'] : undefined,
  },
  plugins: [svelte()],
  // harfbuzzjs finds its .wasm next to itself (import.meta.url); pre-bundling would move it.
  optimizeDeps: { exclude: ['harfbuzzjs'] },
  worker: { format: 'es' },
  server: { port: PORT, strictPort: true, proxy: { '/api': process.env.INNO_API ?? 'http://127.0.0.1:8095' } },
  preview: { port: PORT, strictPort: true, proxy: { '/api': process.env.INNO_API ?? 'http://127.0.0.1:8095' } },
  test: {
    include: ['tests/unit/**/*.test.ts', 'packages/libopenlaser/test/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30_000,
  },
}));
