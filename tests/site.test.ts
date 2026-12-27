import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const SITE = 'https://hosshan.github.io/hexa-chess/';
const html = readFileSync('index.html', 'utf8');
const og = (name: string) => html.match(new RegExp(`property="og:${name}" content="([^"]+)"`))?.[1];

it('共有用の画像が公開先に置かれ、宣言した大きさと一致する', () => {
  expect(og('url')).toBe(SITE);
  const image = og('image')!;
  expect(image.startsWith(SITE)).toBe(true);
  const png = readFileSync(`public/${image.slice(SITE.length)}`);
  expect(png.toString('latin1', 1, 4)).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
    Number(og('image:width')),
    Number(og('image:height')),
  ]);
  expect(png.length).toBeLessThan(1_000_000);
});
it('アイコンのファイルがある', () => {
  const hrefs = [...html.matchAll(/rel="(?:icon|apple-touch-icon)"[^>]*href="\.\/([^"]+)"/g)].map(
    (m) => m[1]!,
  );
  expect(hrefs).toHaveLength(2);
  for (const f of hrefs) expect(existsSync(`public/${f}`), f).toBe(true);
});
