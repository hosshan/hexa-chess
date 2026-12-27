import { describe, expect, it } from 'vitest';
import { chooseMove, LEVELS } from '../src/ai/players.ts';
import { Searcher } from '../src/ai/search.ts';
import { parseCell } from '../src/core/board.ts';
import * as P from '../src/core/position.ts';
import { rng } from '../src/core/random.ts';
import { OFFICIAL } from '../src/core/rules.ts';
import { DEFAULT_CONFIG, Game } from '../src/ui/game.ts';

const play = (g: Game, ...ids: string[]) => {
  for (const id of ids) g.play(P.findMove(g.pos, id)!);
};

describe('対局の管理', () => {
  it('保存して読み込むと同じ局面になる', () => {
    const g = new Game({ ...DEFAULT_CONFIG, mode: 'local' });
    play(g, 'e4e6', 'f7f6', 'd1f4');
    const h = Game.load(JSON.parse(JSON.stringify(g.save())))!;
    expect([...h.pos.board]).toEqual([...g.pos.board]);
    expect(h.log).toEqual(g.log);
  });
  it('壊れたデータや反則手を含むデータは読み込まない', () => {
    const ok = new Game(DEFAULT_CONFIG).save();
    for (const bad of [
      null,
      {},
      { ...ok, v: 2 },
      { ...ok, rules: 'x' },
      { ...ok, moves: ['e4e9'] },
      { ...ok, config: null },
    ])
      expect(Game.load(bad)).toBeNull();
  });
  it('待った: AI戦では自分の番まで、2人対戦では1手だけ戻る', () => {
    const a = new Game(DEFAULT_CONFIG);
    play(a, 'e4e6', 'f7f6');
    expect(a.undo()).toBe(2);
    expect(a.pos.turn).toBe(P.WHITE);
    const l = new Game({ ...DEFAULT_CONFIG, mode: 'local' });
    play(l, 'e4e6', 'f7f6');
    expect(l.undo()).toBe(1);
  });
  it('取った駒を数える', () => {
    const g = new Game({ ...DEFAULT_CONFIG, mode: 'local' });
    play(g, 'e4e5', 'f7f6', 'e5f6');
    expect(g.captured(P.WHITE)).toEqual([P.PAWN]);
    expect(g.captured(P.BLACK)).toEqual([]);
  });
});

describe('AI', () => {
  it('どの強さも、読んだ局面を壊さずに合法手を返す', () => {
    const s = new Searcher();
    const random = rng(3);
    const pos = P.Position.initial(OFFICIAL);
    for (let i = 0; i < 24; i++) {
      const level = LEVELS[i % 3]!;
      const before = [pos.lo, pos.hi, pos.undo.length, ...pos.board];
      const m = chooseMove(
        pos,
        level.limits.ms ? { ...level, limits: { depth: 3, ms: 60 } } : level,
        s,
        random,
      );
      expect([pos.lo, pos.hi, pos.undo.length, ...pos.board]).toEqual(before);
      expect(pos.legal()).toContain(m);
      pos.make(m);
    }
  });
  it('1手詰みを見逃さない', () => {
    let tried = 0;
    for (let i = 0; i < 91 * 91 && tried < 12; i += 7) {
      const pos = new P.Position(OFFICIAL);
      const [k, q] = [i % 91, Math.floor(i / 91)];
      if (k === q || [k, q].includes(parseCell('a1'))) continue;
      pos.put(parseCell('a1'), P.KING | 8);
      pos.put(k, P.KING);
      pos.put(q, P.QUEEN);
      if (pos.inCheck(P.WHITE)) continue;
      if (pos.inCheck(P.BLACK)) continue;
      const mates = pos.legal().filter((m) => {
        pos.make(m);
        const o = pos.outcome();
        pos.unmake();
        return o.over && o.reason === 'checkmate';
      });
      if (!mates.length) continue;
      tried++;
      expect(mates).toContain(new Searcher().search(pos, { depth: 3 }).move);
    }
    expect(tried).toBeGreaterThan(0);
  });
});
