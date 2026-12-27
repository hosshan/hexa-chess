import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// JS・CSS・Worker をすべて index.html に埋め込む。
// GitHub Pages とアーティファクトに同じ 1 ファイルを置くため(docs/adr/0001)。
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
