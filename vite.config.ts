import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 開発サーバー1つで、画面と Worker（Durable Object を含む）を動かす。
export default defineConfig({
  plugins: [react(), cloudflare()],
  server: { port: 19520, strictPort: true },
});
