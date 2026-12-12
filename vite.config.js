import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// 화면 헤더의 버전은 package.json 한 곳에서만 온다
const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

// dist/ = Cloudflare Pages 정적 파일. public/_routes.json 이 /assets/* 말고는 모두 Functions(server/) 로 보낸다
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [vue()],
  // 빌드 파일(이름에 해시)은 assets/app/ 에: 1년 캐시는 여기만(public/_headers). public/assets/ 의 아이콘·미리보기는 이름이 고정이라 기본 캐시
  build: { outDir: 'dist', emptyOutDir: true, assetsDir: 'assets/app' },
});
