import { CELL_COUNT, cellXY, distFromCenter, Q, R } from '../core/board.ts';
import { BISHOP, KING, KNIGHT, PAWN, type Position, QUEEN, ROOK } from '../core/position.ts';

/** 評価の重み。仮想プレイヤーの「性格」はこの差で表現する。 */
export interface Weights {
  /** 添字は駒種 (P=1..K=6) */
  value: readonly number[];
  mobility: number;
  center: number;
  pawnAdvance: number;
  /** 敵キング周辺への利き */
  attack: number;
  /** 自キングを囲む味方 */
  shelter: number;
}

/** 六角盤用の駒の価値(センチポーン)。根拠は docs/playtest/ を参照。 */
export const VALUE = [0, 100, 400, 330, 550, 1050, 0] as const;

export const BALANCED: Weights = {
  value: VALUE,
  mobility: 3,
  center: 5,
  pawnAdvance: 7,
  attack: 7,
  shelter: 8,
};

const DIST = Int8Array.from({ length: CELL_COUNT }, (_, c) => distFromCenter(c));
/** 白から見た高さ 0..20(半マス単位) */
const HEIGHT = Int8Array.from(
  { length: CELL_COUNT },
  (_, c) => Math.round(cellXY(c)[1] / (Math.sqrt(3) / 2)) + 10,
);

const NEAR = new Int8Array(CELL_COUNT * CELL_COUNT);
for (let a = 0; a < CELL_COUNT; a++)
  for (let b = 0; b < CELL_COUNT; b++) {
    const dq = Q[a]! - Q[b]!;
    const dr = R[a]! - R[b]!;
    NEAR[a * CELL_COUNT + b] = Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr));
  }
export const distance = (a: number, b: number) => NEAR[a * CELL_COUNT + b]!;

/** 手番側から見た評価値 */
export function evaluate(p: Position, w: Weights): number {
  const b = p.board;
  const c = p.c;
  let score = 0;
  let phase = 0; // 0 = 終盤
  const material = [0, 0];
  let kingTerm = 0;
  for (let s = 0; s < CELL_COUNT; s++) {
    const pc = b[s]!;
    if (!pc) continue;
    const side = pc >> 3;
    const t = pc & 7;
    const enemyKing = p.kings[side ^ 1]!;
    let v = 0;
    if (t === PAWN) {
      const h = side ? 20 - HEIGHT[s]! : HEIGHT[s]!;
      v = w.value[PAWN]! + ((w.pawnAdvance * h * h) >> 4) + (w.center >> 1) * (5 - Math.abs(Q[s]!));
      if (distance(s, p.kings[side]!) === 1) kingTerm += side ? -w.shelter : w.shelter;
    } else if (t !== KING) {
      v = w.value[t]!;
      let mob = 0;
      let near = 0;
      if (t === KNIGHT) {
        phase += 1;
        for (const tb of c.knight) {
          const to = tb[s]!;
          if (to < 0) continue;
          const x = b[to]!;
          if (!x || x >> 3 !== side) mob++;
          if (distance(to, enemyKing) <= 1) near++;
        }
      } else {
        phase += t === QUEEN ? 4 : t === ROOK ? 2 : 1;
        for (const tb of t === ROOK ? c.rook : t === BISHOP ? c.bishop : c.queen) {
          let to = tb[s]!;
          while (to >= 0) {
            mob++;
            if (distance(to, enemyKing) <= 1) near++;
            if (b[to]) break;
            to = tb[to]!;
          }
        }
        if (t === QUEEN) mob >>= 1;
      }
      v += w.mobility * mob + w.attack * near;
      if (t !== ROOK) v += w.center * (5 - DIST[s]!);
    }
    material[side]! += t === KING ? 0 : w.value[t]!;
    score += side ? -v : v;
  }
  // キング: 中盤は端、終盤は中央。phase は初期配置で 24 前後
  const [wk, bk] = p.kings as [number, number];
  const mg = Math.min(phase, 20);
  const kingPos = (cell: number) => (DIST[cell]! * 9 * (mg - 7)) / 13;
  score += kingPos(wk) - kingPos(bk) + (kingTerm * mg) / 20;
  // 裸のキングは端へ追い、自分のキングを近づける
  if (material[1] === 0 && material[0]! > 300) score += 25 * DIST[bk]! - 12 * distance(wk, bk);
  if (material[0] === 0 && material[1]! > 300) score -= 25 * DIST[wk]! - 12 * distance(wk, bk);
  return Math.round(p.turn ? -score : score);
}
