import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  build: {
    // Emit into the tool's dist next to the server bundle — the editor
    // server serves this directory as static files.
    outDir: '../dist/editor',
    emptyOutDir: true,
  },
});
