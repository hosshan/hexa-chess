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

it('RULES.md の昇格マスとポーンの取り方の例が実装と一致する', () => {
  const list = text.match(/最も奥のマス\(白なら ([^。]+)。黒なら ([^)]+)\)/)!;
  const c = compile(OFFICIAL);
  for (const color of [0, 1] as const) {
    const promo = [...c.promo[color]].flatMap((x, i) => (x ? [cellName(i)] : []));
    expect(cells(list[color + 1]!)).toEqual(promo.sort());
  }
  const ex = text.match(/白の `(\w+)` なら `(\w+)` と `(\w+)`、黒の `(\w+)` なら `(\w+)` と `(\w+)`/)!;
  for (const color of [0, 1] as const) {
    const [from, a, b] = ex.slice(1 + color * 3, 4 + color * 3);
    expect(c.pawnCap[color].map((t) => cellName(t[parseCell(from!)]!)).sort()).toEqual([a, b].sort());
  }
});
