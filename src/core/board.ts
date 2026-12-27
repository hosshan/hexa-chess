/**
 * 六角盤のジオメトリ。
 *
 * 座標系は軸座標 (q, r)。q は筋 (a..l、左→右)、r は白から見て上方向に増える。
 * セルは flat-top の六角形で、筋は縦にまっすぐ並ぶ。半径 5 なので 91 マス。
 * 計算では 0..90 の連番 index を使い、(q, r) は境界でだけ使う。
 */
export const RADIUS = 5;
export const CELL_COUNT = 91;
/** Gliński 式の筋名。j は使わない。 */
export const FILES = 'abcdefghikl';

export type Vec = readonly [q: number, r: number];

/** 辺で隣り合う 6 方向。上から時計回り。 */
export const EDGE_DIRS = {
  N: [0, 1],
  NE: [1, 0],
  SE: [1, -1],
  S: [0, -1],
  SW: [-1, 0],
  NW: [-1, 1],
} as const satisfies Record<string, Vec>;

/** 頂点の先にある 6 方向(六角形の「斜め」)。同じ色のマスだけを通る。 */
export const VERTEX_DIRS = {
  NNE: [1, 1],
  E: [2, -1],
  SSE: [1, -2],
  SSW: [-1, -1],
  W: [-2, 1],
  NNW: [-1, 2],
} as const satisfies Record<string, Vec>;

export const Q = new Int8Array(CELL_COUNT);
export const R = new Int8Array(CELL_COUNT);
const lookup = new Int8Array(11 * 11).fill(-1);

let n = 0;
for (let q = -RADIUS; q <= RADIUS; q++) {
  for (let r = Math.max(-RADIUS, -RADIUS - q); r <= Math.min(RADIUS, RADIUS - q); r++) {
    Q[n] = q;
    R[n] = r;
    lookup[(q + RADIUS) * 11 + r + RADIUS] = n;
    n++;
  }
}

/** 盤外なら -1。 */
export function cellAt(q: number, r: number): number {
  if (Math.abs(q) > RADIUS || Math.abs(r) > RADIUS || Math.abs(q + r) > RADIUS) return -1;
  return lookup[(q + RADIUS) * 11 + r + RADIUS]!;
}

export const step = (cell: number, v: Vec) => cellAt(Q[cell]! + v[0], R[cell]! + v[1]);

/** 3 色塗り分け (0,1,2)。ビショップは色を変えられない。 */
export const cellColor = (cell: number) => (((Q[cell]! - R[cell]!) % 3) + 3) % 3;

/** 中央からの距離 0..5 */
export const distFromCenter = (cell: number) =>
  Math.max(Math.abs(Q[cell]!), Math.abs(R[cell]!), Math.abs(Q[cell]! + R[cell]!));

export const rankOf = (cell: number) => R[cell]! - Math.max(-RADIUS, -RADIUS - Q[cell]!) + 1;

export const cellName = (cell: number) => FILES[Q[cell]! + RADIUS]! + rankOf(cell);

export function parseCell(name: string): number {
  const q = FILES.indexOf(name[0]!) - RADIUS;
  const rank = Number(name.slice(1));
  if (q < -RADIUS || !Number.isInteger(rank) || rank < 1) return -1;
  return cellAt(q, Math.max(-RADIUS, -RADIUS - q) + rank - 1);
}

/** 上下(白黒)を反転したマス。同じ筋の反対側。 */
export const mirrorCell = (cell: number) => cellAt(Q[cell]!, -R[cell]! - Q[cell]!);

/** 画面座標(六角形の外接円半径 = 1)。x 右、y 上。 */
export const cellXY = (cell: number): [number, number] => [
  Q[cell]! * 1.5,
  (R[cell]! + Q[cell]! / 2) * Math.sqrt(3),
];
