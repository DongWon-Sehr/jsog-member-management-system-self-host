import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// 화면 헤더의 버전은 package.json 한 곳에서만 온다
const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

// dist/ = Cloudflare Pages 정적 파일. public/_routes.json 이 /assets/* 말고는 모두 Functions(server/) 로 보낸다
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [vue()],
  build: { outDir: 'dist', emptyOutDir: true },
});
