import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from https://<user>.github.io/brickout-site/,
// so built files live under that subfolder. The dev server stays at /.
// (`vite preview` serves the build, so it uses the same base.)
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react()],
  base: command === 'build' || isPreview ? '/brickout-site/' : '/',
}));
