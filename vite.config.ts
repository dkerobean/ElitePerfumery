import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Two pages: "/" (Black Friday landing) and "/shop/" (catalogue).
// Each builds to its own index.html, so /shop works on any static host with no rewrites.
// The staff dashboard (/admin/) is only built when BUILD_ADMIN=1, so it stays off the live site until you're ready.
const withAdmin = process.env.BUILD_ADMIN === '1';

export default defineConfig({
  plugins: [react()],
  server: {
    // `pnpm api` runs the backend on :8790; the dev site and dashboard reach it through these paths
    proxy: {
      '/api': 'http://localhost:8790',
      '/uploads': 'http://localhost:8790',
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        shop: resolve(__dirname, 'shop/index.html'),
        catalog: resolve(__dirname, 'catalog/index.html'), // /catalog → redirects to /shop/
        ...(withAdmin ? { admin: resolve(__dirname, 'admin/index.html') } : {}),
      },
      output: {
        // React in its own long-cached file; our code (which changes often) stays separate.
        manualChunks: (id) => (id.includes('node_modules') ? 'react' : undefined),
      },
    },
  },
});
