import { describe, expect, it } from 'vitest';
import {
  CELL_COUNT,
  cellColor,
  cellName,
  EDGE_DIRS,
  mirrorCell,
  parseCell,
  step,
  VERTEX_DIRS,
} from '../src/core/board.ts';
import * as P from '../src/core/position.ts';
import { RULESETS, type RuleSet } from '../src/core/rules.ts';

const rules = RULESETS.glinski!;

/** "wKf1 bQe5" のような文字列から局面を作る */
function setup(text: string, turn: P.Color = P.WHITE, r: RuleSet = rules) {
  const pos = new P.Position(r);
  for (const s of text.split(' ')) {
    const t = P.LETTERS.indexOf(s[1]!);
    pos.put(parseCell(s.slice(2)), t | (s[0] === 'b' ? 8 : 0));
  }
  pos.setTurn(turn);
  pos.ply = 10;
  return pos;
}
const targets = (pos: P.Position, from: string) =>
  pos
    .legal()
    .filter((m) => cellName(P.moveFrom(m)) === from)
    .map((m) => cellName(P.moveTo(m)))
    .sort();
const play = (pos: P.Position, ...ids: string[]) => {
  for (const id of ids) {
    const m = P.findMove(pos, id);
    if (m === undefined) throw new Error(`illegal ${id}`);
    pos.make(m);
  }
};

describe('盤', () => {
  it('91マスで、名前とindexが往復する', () => {
    const names = Array.from({ length: CELL_COUNT }, (_, i) => cellName(i));
    expect(new Set(names).size).toBe(91);
    for (const [i, n] of names.entries()) expect(parseCell(n)).toBe(i);
    for (const bad of ['a7', 'j1', 'f12', 'f0', 'z1']) expect(parseCell(bad)).toBe(-1);
  });
  it('3色塗り分け: 辺で隣なら別の色、頂点の先は同じ色', () => {
    const counts = [0, 0, 0];
    for (let c = 0; c < CELL_COUNT; c++) {
      counts[cellColor(c)]!++;
      for (const v of Object.values(EDGE_DIRS)) {
        const s = step(c, v);
        if (s >= 0) expect(cellColor(s)).not.toBe(cellColor(c));
      }
      for (const v of Object.values(VERTEX_DIRS)) {
        const s = step(c, v);
        if (s >= 0) expect(cellColor(s)).toBe(cellColor(c));
      }
    }
    expect(counts.sort()).toEqual([30, 30, 31]);
  });
  it('上下反転は同じ筋で、2回で元に戻る', () => {
    expect(cellName(mirrorCell(parseCell('g1')))).toBe('g10');
    expect(cellName(mirrorCell(parseCell('b1')))).toBe('b7');
    for (let c = 0; c < CELL_COUNT; c++) expect(mirrorCell(mirrorCell(c))).toBe(c);
  });
});

describe('初期局面', () => {
  it('グリンスキー型の初手は51通り', () => {
    expect(P.Position.initial(rules).legal().length).toBe(51);
  });
  it('3体のビショップは互いに異なる色のマスにいる', () => {
    expect(new Set(rules.setup.B.map((c) => cellColor(parseCell(c)))).size).toBe(3);
  });
});

describe('駒の動き(中央 f6)', () => {
  const count = (l: string) => targets(setup(`w${l}f6 wKb1 bKb7`), 'f6').length;
  it('空いた盤でのマス数', () => {
    expect(count('N')).toBe(12);
    expect(count('R')).toBe(30);
    expect(count('B')).toBe(12);
    expect(count('Q')).toBe(42);
  });
  it('キングは12方向', () => {
    expect(targets(setup('wKf6 bKa1'), 'f6').length).toBe(12);
  });
});

describe('ポーン', () => {
  it('アンパッサンは直後の1手だけ', () => {
    const base = 'wKg1 bKg10 wPe5 bPf7 bPa6 wPl1';
    const a = setup(base, P.BLACK);
    play(a, 'f7f5');
    expect(targets(a, 'e5')).toContain('f6');
    play(a, 'e5f6');
    expect(a.board[parseCell('f5')]).toBe(0);

    const b = setup(base, P.BLACK);
    play(b, 'f7f5', 'l1l2', 'a6a5');
    expect(targets(b, 'e5')).not.toContain('f6');
  });
  it('筋の一番奥で4種類に昇格する', () => {
    const pos = setup('wKg1 bKa1 wPd8');
    expect(
      pos
        .legal()
        .filter((m) => P.moveFrom(m) === parseCell('d8'))
        .map(P.moveId)
        .sort(),
    ).toEqual(['d8d9B', 'd8d9N', 'd8d9Q', 'd8d9R']);
  });
});

describe('終局', () => {
  it('チェックメイト', () => {
    // 隅のキング a1 をクイーンとキングで詰ませる局面を総当たりで探して確認する
    let mates = 0;
    for (let q = 0; q < CELL_COUNT; q++) {
      const n = cellName(q);
      if (n === 'a1' || n === 'b3') continue;
      const pos = setup(`bKa1 wKb3 wQ${n}`, P.BLACK);
      const o = pos.outcome();
      if (o.over && o.reason === 'checkmate') {
        mates++;
        expect(o.winner).toBe(P.WHITE);
      }
    }
    expect(mates).toBeGreaterThan(0);
  });
  it('ステイルメイトは引き分け', () => {
    let found = 0;
    for (let k = 0; k < CELL_COUNT; k++)
      for (let q = 0; q < CELL_COUNT; q++) {
        const [kn, qn] = [cellName(k), cellName(q)];
        if (k === q || kn === 'a1' || qn === 'a1') continue;
        const pos = setup(`bKa1 wK${kn} wQ${qn}`, P.BLACK);
        if (pos.inCheck(P.WHITE)) continue;
        const o = pos.outcome();
        if (o.over && o.reason === 'stalemate') {
          found++;
          expect(o.winner).toBeNull();
        }
      }
    expect(found).toBeGreaterThan(0);
  });
  it('同一局面3回で引き分け', () => {
    const pos = P.Position.initial(rules);
    const cycle = ['d1f4', 'd9f8', 'f4d1', 'f8d9'];
    const knightOk = P.findMove(pos, cycle[0]!) !== undefined;
    expect(knightOk).toBe(true);
    play(pos, ...cycle);
    expect(pos.outcome().over).toBe(false);
    play(pos, ...cycle);
    expect(pos.outcome()).toMatchObject({ over: true, reason: 'threefold' });
  });
  it('駒不足と50手ルール', () => {
    expect(setup('wKg1 bKg10 wNf5').outcome()).toMatchObject({ reason: 'material' });
    expect(setup('wKg1 bKg10 wRf5').outcome().over).toBe(false);
    const pos = setup('wKg1 bKg10 wRf5');
    pos.half = 100;
    expect(pos.outcome()).toMatchObject({ reason: 'fifty' });
  });
});
