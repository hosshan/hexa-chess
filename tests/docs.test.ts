import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cellName, mirrorCell, parseCell } from '../src/core/board.ts';
import { compile } from '../src/core/position.ts';
import { OFFICIAL } from '../src/core/rules.ts';

const text = readFileSync('docs/rules/RULES.md', 'utf8');
const cells = (s: string) => (s.match(/[a-l]\d+/g) ?? []).sort();

it('RULES.md の初期配置が実装と一致する', () => {
  const names = {
    キング: 'K',
    クイーン: 'Q',
    ルーク: 'R',
    ビショップ: 'B',
    ナイト: 'N',
    ポーン: 'P',
  } as const;
  for (const [jp, k] of Object.entries(names)) {
    const row = text.match(new RegExp(`^\\| ${jp} +\\| ([a-l0-9, ]+)\\| ([a-l0-9, ]+)\\|$`, 'm'))!;
    expect(cells(row[1]!)).toEqual([...OFFICIAL.setup[k]].sort());
    expect(cells(row[2]!)).toEqual(OFFICIAL.setup[k].map((c) => cellName(mirrorCell(parseCell(c)))).sort());
  }
});

it('RULES.md の昇格マスが実装と一致する', () => {
  const list = text.match(/最も奥のマス\(白なら ([^)]+)\)/)![1]!;
  const promo = [...compile(OFFICIAL).promo[0]].flatMap((x, c) => (x ? [cellName(c)] : []));
  expect(cells(list)).toEqual(promo.sort());
});
