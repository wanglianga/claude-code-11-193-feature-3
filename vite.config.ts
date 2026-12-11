import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

// 固定 8765 端口，与复现附件 README 中的静态托管端口一致。
// 多页入口：根 index.html 为座席台；print/index.html 为独立入口打印清单页（与座席台共用组件）。
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    host: '127.0.0.1',
    port: 8765,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 8765,
    strictPort: true,
  },
  build: {
    target: 'esnext',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        main: `${projectRoot}index.html`,
        print: `${projectRoot}print/index.html`,
      },
    },
  },
});
