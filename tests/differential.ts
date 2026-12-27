import { describe, expect, it } from 'vitest';
import * as P from '../src/core/position.ts';
import { rng } from '../src/core/random.ts';
import type { RuleSet } from '../src/core/rules.ts';
import { refInitial, refLegal } from './reference.ts';

const snapshot = (p: P.Position) => [p.lo, p.hi, p.ep, p.half, p.ply, p.turn, ...p.kings, ...p.board];

/** 本体と参照実装の差分テスト。ルールごとに別ファイルから呼び、vitest に並列実行させる。 */
export function differential(r: RuleSet, games = 14) {
  describe(`参照実装との一致: ${r.id}`, () => {
    it('perft(2)', () => {
      const pos = P.Position.initial(r);
      let mine = 0;
      for (const m of pos.legal()) {
        pos.make(m);
        mine += pos.legal().length;
        pos.unmake();
      }
      const ref = refLegal(refInitial(r), r).reduce((a, m) => a + refLegal(m.next, r).length, 0);
      expect(mine).toBe(ref);
    });
    it('ランダム対局の全局面で合法手が一致し、unmakeで完全に戻る', () => {
      const seen = { ep: 0, promo: 0, check: 0 };
      for (let g = 0; g < games; g++) {
        const rand = rng(g * 77 + 5);
        const pos = P.Position.initial(r);
        let ref = refInitial(r);
        for (let i = 0; i < 160; i++) {
          const ms = pos.legal();
          const rm = refLegal(ref, r);
          expect(ms.map(P.moveId).sort()).toEqual(rm.map((m) => m.id).sort());
          if (!ms.length) break;
          if (pos.inCheck()) seen.check++;
          // 特殊な手とポーンの手を優先して踏む
          const ep = ms.filter((m) => P.moveFlag(m) === P.FLAG_EP);
          const promo = ms.filter((m) => P.movePromo(m));
          const pawn = ms.filter((m) => P.typeOf(pos.board[P.moveFrom(m)]!) === P.PAWN);
          const from = ep.length
            ? ep
            : promo.length && rand() < 0.6
              ? promo
              : pawn.length && rand() < 0.4
                ? pawn
                : ms;
          const m = from[Math.floor(rand() * from.length)]!;
          if (P.moveFlag(m) === P.FLAG_EP) seen.ep++;
          if (P.movePromo(m)) seen.promo++;
          const before = snapshot(pos);
          pos.make(m);
          pos.unmake();
          expect(snapshot(pos)).toEqual(before);
          const id = P.moveId(m);
          pos.make(m);
          ref = rm.find((x) => x.id === id)!.next;
        }
      }
      expect(seen.check).toBeGreaterThan(0);
      expect(seen.promo).toBeGreaterThan(0);
      if (r.doubleStep !== 'none') expect(seen.ep).toBeGreaterThan(0);
    }, 60_000);
  });
}
