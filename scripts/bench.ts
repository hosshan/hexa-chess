/** 探索速度の簡易計測: node scripts/bench.ts */
import { Searcher } from '../src/ai/search.ts';
import { moveId, Position } from '../src/core/position.ts';
import { RULESETS } from '../src/core/rules.ts';

for (const r of Object.values(RULESETS)) {
  const pos = Position.initial(r);
  const s = new Searcher();
  for (let i = 0; i < 12; i++) pos.make(s.search(pos, { depth: 3, margin: 20, random: () => 0.5 }).move);
  for (const depth of [2, 3, 4, 5, 6]) {
    s.clear();
    const t = performance.now();
    const x = s.search(pos, { depth });
    const ms = performance.now() - t;
    console.log(
      r.id,
      `d${depth}`,
      moveId(x.move),
      x.score,
      `${x.nodes} nodes`,
      `${ms.toFixed(0)}ms`,
      `${(x.nodes / ms).toFixed(0)}knps`,
    );
  }
}
