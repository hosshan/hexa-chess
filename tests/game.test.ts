import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/ai/evaluate.ts';
import { chooseMove, LEVELS, OPENINGS, STYLES } from '../src/ai/players.ts';
import { Searcher } from '../src/ai/search.ts';
import { mirrorCell, parseCell } from '../src/core/board.ts';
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
  it('評価は白黒で対称(先手・後手の測定が偏らない)', () => {
    const random = rng(8);
    for (let g = 0; g < 20; g++) {
      const pos = P.Position.initial(OFFICIAL);
      for (let i = 0; i < 60; i++) {
        const ms = pos.legal();
        if (!ms.length) break;
        pos.make(ms[Math.floor(random() * ms.length)]!);
        const m = new P.Position(OFFICIAL);
        for (let c = 0; c < 91; c++) if (pos.board[c]) m.put(mirrorCell(c), pos.board[c]! ^ 8);
        m.setTurn((pos.turn ^ 1) as P.Color);
        for (const w of Object.values(STYLES))
          expect(Math.abs(evaluate(m, w) - evaluate(pos, w))).toBeLessThanOrEqual(1);
        expect(m.legal().length).toBe(pos.ep < 0 ? pos.legal().length : m.legal().length);
      }
    }
  });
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
  it('初手は検証済みの候補から散らし、損な e6 を選ばない', () => {
    const s = new Searcher();
    const random = rng(5);
    const pos = P.Position.initial(OFFICIAL);
    for (const id of OPENINGS) expect(P.findMove(pos, id), id).toBeDefined();
    for (const level of LEVELS.filter((l) => l.id !== 'easy')) {
      const seen = new Set<string>();
      for (let i = 0; i < 40; i++) seen.add(P.moveId(chooseMove(pos, level, s, random)));
      expect(seen.size).toBeGreaterThan(4);
      expect([...seen].every((id) => OPENINGS.includes(id))).toBe(true);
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
