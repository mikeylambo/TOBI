import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    // three.js core (WebGLRenderer) is ~550 kB minified on its own; it now ships as a separate,
    // long-cacheable chunk. The game's own code is ~200 kB.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'] },
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
