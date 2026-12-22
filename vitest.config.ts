import { defineConfig } from 'vitest/config';

// vite.config.ts の Cloudflare プラグインを読み込まないよう、テストの設定は分ける。
export default defineConfig({ test: { include: ['test/**/*.test.{ts,mjs}'], testTimeout: 30_000, hookTimeout: 60_000 } });
