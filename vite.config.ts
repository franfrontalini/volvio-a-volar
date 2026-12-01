import { defineConfig } from 'vite';

// base './' => el build funciona en cualquier subcarpeta (GitHub Pages, Netlify, Vercel).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 800,
  },
});
