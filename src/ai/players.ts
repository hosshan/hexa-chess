import { findMove, type Move, type Position } from '../core/position.ts';
import { BALANCED, type Weights } from './evaluate.ts';
import type { Searcher, SearchLimits } from './search.ts';

/** 仮想プレイヤーの性格。検証では性格を混ぜて、特定の指し方に依存した結果を避ける。 */
export const STYLES: Record<string, Weights> = {
  balanced: BALANCED,
  /** 攻撃的: キング周辺への利きと活動性を重視し、自玉の囲いを軽視 */
  attacker: { ...BALANCED, attack: 16, mobility: 5, shelter: 2 },
  /** 堅実: 囲いと駒得を重視 */
  guardian: { ...BALANCED, attack: 3, shelter: 18, mobility: 2, value: [0, 115, 400, 330, 550, 1050, 0] },
  /** ポーンを前に出したがる */
  pusher: { ...BALANCED, pawnAdvance: 14, center: 2 },
  /**
   * 駒の価値を自己対戦の回帰に寄せたもの。画面の AI はこれを使う。
   * balanced の値は、過去の検証をシードから再現できるよう変えない。
   */
  revalued: { ...BALANCED, value: [0, 100, 330, 280, 620, 1100, 0] },
  /** 駒の損得しか見ない初心者 */
  greedy: { ...BALANCED, attack: 0, shelter: 0, mobility: 0, center: 1, pawnAdvance: 2 },
};

export interface Level {
  id: string;
  name: string;
  note: string;
  limits: SearchLimits;
  margin: number;
  /** この確率で完全ランダムに指す */
  blunder: number;
}

/** 画面で選べる AI の強さ */
export const LEVELS: Level[] = [
  {
    id: 'easy',
    name: 'やさしい',
    note: '1手先だけ読み、ときどき悪手を指します',
    limits: { depth: 1 },
    margin: 90,
    blunder: 0.18,
  },
  { id: 'normal', name: 'ふつう', note: '2手先まで読みます', limits: { depth: 2 }, margin: 35, blunder: 0 },
  {
    id: 'hard',
    name: 'つよい',
    note: '約0.6秒考えます',
    limits: { depth: 12, ms: 600 },
    margin: 6,
    blunder: 0,
  },
  {
    id: 'max',
    name: '最強',
    note: '約2.5秒考えます',
    limits: { depth: 20, ms: 2500 },
    margin: 0,
    blunder: 0,
  },
];

/** 自己対戦で先手得点率が 49% 以上だった初手(docs/playtest/report.md)。探索だけだと e5 と損な e6 に偏る。 */
export const OPENINGS = ['h3h5', 'e4e5', 'g4g5', 'd1f4', 'c2c4', 'f1g2', 'i2i4', 'd3d5'];

export function chooseMove(pos: Position, level: Level, searcher: Searcher, random = Math.random): Move {
  if (level.blunder && random() < level.blunder) {
    const all = pos.legal();
    return all[Math.floor(random() * all.length)]!;
  }
  if (pos.ply === 0 && level.id !== 'easy') {
    const known = OPENINGS.map((id) => findMove(pos, id)).filter((m) => m !== undefined);
    if (known.length) return known[Math.floor(random() * known.length)]!;
  }
  // 序盤は毎回同じ展開にならないよう選択の幅を広げる
  const margin = pos.ply < 8 ? Math.max(level.margin, 15) : level.margin;
  return searcher.search(pos, { ...level.limits, margin, random, weights: STYLES.revalued! }).move;
}
