/**
 * 共有用の画像とアプリのアイコンを public/ に書き出す:
 * og.png(1200×630)・favicon.svg・apple-touch-icon.png・icon-192/512.png・icon-maskable-512.png。
 * 盤は dist/index.html の 3D 表示をそのまま撮るので、先に npm run build が必要。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { iconInner } from '../src/art/icons.ts';
import { COLORS } from '../src/art/theme.ts';

mkdirSync('public', { recursive: true });

// アイコン: 六角のマスにナイト
const knight = `<g transform="translate(8.6 7.4) scale(0.64)">${iconInner(2, 0)}</g>`;
const favicon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><title>ヘキサチェス</title>` +
  `<polygon points="47,24 35.5,44 12.5,44 1,24 12.5,4 35.5,4" fill="${COLORS.frame}"/>${knight}</svg>`;
writeFileSync('public/favicon.svg', `${favicon}\n`);

// AI 同士の対局の序盤 10 手。すべての種類の駒が見える
const MOVES = ['g4g5', 'e7e6', 'e4e5', 'c7c5', 'i1d4', 'd9e7', 'd4f4', 'b7b5', 'b1b2', 'e10e8'];

// biome-ignore lint/suspicious/noExplicitAny: 型定義を持たないグローバルの Playwright を使う
const { chromium } = createRequire(import.meta.url)('playwright') as any;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const fonts = await (
  await fetch(
    'https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@700&family=Zen+Kaku+Gothic+New:wght@500;700&text=' +
      encodeURIComponent(
        'HEXACHESS Chess on a hexagonal board 91 cells. Play the AI or a friend, right in your browser.',
      ),
  )
).text();
// ブラウザから外へ出ずに済むよう、フォントは埋め込む
const files = [...new Set([...fonts.matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]!))];
let css = fonts;
for (const f of files) {
  const data = Buffer.from(await (await fetch(f)).arrayBuffer()).toString('base64');
  css = css.replaceAll(f, `data:font/ttf;base64,${data}`);
}

const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
await page.route(/^https?:/, (r: { abort(): void }) => r.abort());
await page.goto(pathToFileURL(resolve('dist/index.html')).href);
await page.waitForFunction('window.__hexa');
const loaded = await page.evaluate(
  `__hexa.load(${JSON.stringify({ v: 1, rules: 'glinski', config: { mode: 'local', level: 'easy', side: 'white' }, human: 0, moves: MOVES, resigned: null })}) && __hexa.state().moves.length`,
);
if (loaded !== MOVES.length) throw new Error(`局面を作れない: ${loaded} 手目で止まった`);
await page.addStyleTag({
  content: `${css}
  #app { display: block !important; }
  #app > :not(#stage), #status, #view-tools, #btn-lang { display: none !important; }
  #stage { position: fixed !important; inset: 0; width: auto !important; height: auto !important;
    background: radial-gradient(circle at 68% 42%, #2f8a88, ${COLORS.ground} 58%) !important; }
  #board canvas { mask-image: none !important; }
  #board { padding: 0 !important; position: absolute !important; inset: auto !important; left: 470px !important; top: 8px !important;
    width: 700px !important; height: 614px !important; }
  #og { position: fixed; left: 64px; top: 0; height: 630px; display: flex; flex-direction: column; justify-content: center; color: #fff; }
  #og b { font: 700 104px/0.92 'Chakra Petch'; letter-spacing: -0.01em; }
  #og strong { font: 700 31px/1 'Zen Kaku Gothic New'; margin-top: 30px; }
  #og span { font: 500 24px/1.6 'Zen Kaku Gothic New'; margin-top: 22px; color: ${COLORS.cells[0]}; }`,
});
await page.evaluate(`{
  const d = document.createElement('div');
  d.id = 'og';
  d.innerHTML = '<b>HEXA<br>CHESS</b><strong>Chess on a hexagonal board</strong><span>91 cells. Play the AI or a friend,<br>right in your browser.</span>';
  document.body.append(d);
}`);
await page.evaluate('document.fonts.ready');
await page.waitForTimeout(1200);
await page.screenshot({ path: 'public/og.png' });

/** scale: アイコンに占める六角形の幅。maskable は端末が丸く切り抜くので、中央 80% の円に収める */
const ICONS: [file: string, size: number, scale: number, background: string | null][] = [
  ['apple-touch-icon.png', 180, 0.86, COLORS.ground],
  ['icon-192.png', 192, 1, null],
  ['icon-512.png', 512, 1, null],
  ['icon-maskable-512.png', 512, 0.76, COLORS.ground],
];
for (const [file, size, scale, background] of ICONS) {
  const icon = await browser.newPage({ viewport: { width: size, height: size } });
  const px = Math.round(size * scale);
  await icon.setContent(
    `<body style="margin:0;background:${background ?? 'transparent'};display:grid;place-items:center;height:${size}px">${favicon.replace('<svg ', `<svg width="${px}" height="${px}" `)}`,
  );
  await icon.screenshot({ path: `public/${file}`, omitBackground: !background });
  await icon.close();
}
await browser.close();
for (const f of ['og.png', 'favicon.svg', ...ICONS.map(([f]) => f)])
  console.log(f, readFileSync(`public/${f}`).length, 'bytes');
