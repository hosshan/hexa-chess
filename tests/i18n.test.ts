import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { LEVELS } from '../src/ai/players.ts';
import { MESSAGES } from '../src/ui/i18n.ts';

const html = readFileSync('index.html', 'utf8');
const JAPANESE = /[ぁ-んァ-ヶ一-龠]/;

/** 関数は代表的な引数で呼び、すべての文言を「場所 → 文字列」に開く */
function flatten(x: unknown, path = '', out: Record<string, string> = {}): Record<string, string> {
  if (typeof x === 'string') out[path] = x;
  else if (typeof x === 'function') out[path] = /cell|demoLabel/i.test(path) ? x('E4', 1, 2) : x(1, 'x');
  else for (const [k, v] of Object.entries(x as object)) flatten(v, `${path}.${k}`, out);
  return out;
}
const en = flatten(MESSAGES.en);
const ja = flatten(MESSAGES.ja);

it('英語と日本語で同じ文言がそろい、空や混在がない', () => {
  expect(Object.keys(ja).sort()).toEqual(Object.keys(en).sort());
  for (const [k, v] of Object.entries(en)) {
    expect(v, k).not.toMatch(/undefined|^$/);
    expect(ja[k], k).not.toMatch(/undefined|^$/);
    // 切り替え先の言語名だけは、相手の言語で書く
    if (k !== '.otherLang') expect(v, k).not.toMatch(JAPANESE);
  }
  for (const l of LEVELS) for (const m of Object.values(MESSAGES)) expect(m.levels[l.id]).toBeDefined();
});

it('index.html に書いた文言は英語の辞書と一致する(読み込み直後にちらつかない)', () => {
  expect(html).toContain('<html lang="en">');
  const s = MESSAGES.en.static as Record<string, string>;
  const found = [
    ...[...html.matchAll(/data-i18n="(\w+)">([^<]*)</g)].map((m) => [m[1]!, m[2]!]),
    ...[...html.matchAll(/aria-label="([^"]*)" data-i18n-label="(\w+)"/g)].map((m) => [m[2]!, m[1]!]),
  ];
  expect(found.length).toBeGreaterThan(15);
  for (const [key, text] of found) expect(s[key!], key).toBe(text);
  expect(new Set(found.map(([k]) => k))).toEqual(new Set(Object.keys(s)));
});
