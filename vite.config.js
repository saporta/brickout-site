import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from https://<user>.github.io/brickout-site/,
// so built files live under that subfolder. The dev server stays at /.
// (`vite preview` serves the build, so it uses the same base.)
// Two pages: the landing page and /shop (a real folder, so it works on Pages
// without any server routing).
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  base: command === 'build' || isPreview ? '/brickout-site/' : '/',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        shop: fileURLToPath(new URL('./shop/index.html', import.meta.url)),
      },
    },
  },
}));
