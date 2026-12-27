import { EDGE_DIRS, VERTEX_DIRS, type Vec } from './board.ts';

export type PieceLetter = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';

/**
 * ルールセットはデータとして表現する。盤・合法手生成・AI・UI はすべてこれを読むだけなので、
 * 新しいルール案は 1 オブジェクト足せば自己対戦まで回せる。
 */
export interface RuleSet {
  id: string;
  name: string;
  summary: string;
  /** 白の初期配置。黒は上下反転。 */
  setup: Record<PieceLetter, string[]>;
  rookDirs: Vec[];
  bishopDirs: Vec[];
  kingDirs: Vec[];
  knightJumps: Vec[];
  /** 白ポーンの取る方向 */
  pawnCaptures: Vec[];
  /** 'start': 自軍ポーンの初期マスにいるとき 2 マス進める / 'none': なし */
  doubleStep: 'start' | 'none';
  /** 2 マス前進できない筋 */
  noDoubleStepFiles: string;
  /** 先手の初手だけ 2 マス前進を禁じる */
  firstMoveSingleStep: boolean;
}

const edge: Vec[] = Object.values(EDGE_DIRS);
const vertex: Vec[] = Object.values(VERTEX_DIRS);

/** 立方座標の成分が {1,2,3} の並べ替えになる 12 か所 */
const knight: Vec[] = [];
for (let q = -3; q <= 3; q++)
  for (let r = -3; r <= 3; r++) {
    const a = [q, r, -q - r].map(Math.abs).sort().join('');
    if (a === '123') knight.push([q, r]);
  }

const glinskiSetup: RuleSet['setup'] = {
  K: ['g1'],
  Q: ['e1'],
  B: ['f1', 'f2', 'f3'],
  N: ['d1', 'h1'],
  R: ['c1', 'i1'],
  P: ['b1', 'c2', 'd3', 'e4', 'f5', 'g4', 'h3', 'i2', 'k1'],
};

const base = {
  rookDirs: edge,
  bishopDirs: vertex,
  kingDirs: [...edge, ...vertex],
  knightJumps: knight,
  doubleStep: 'start',
  noDoubleStepFiles: '',
  firstMoveSingleStep: false,
} satisfies Partial<RuleSet>;

export const GLINSKI: RuleSet = {
  ...base,
  id: 'glinski',
  name: '案A: グリンスキー型',
  summary: 'ポーンは辺で接する斜め前を取る。9ポーン。',
  setup: glinskiSetup,
  pawnCaptures: [EDGE_DIRS.NE, EDGE_DIRS.NW],
};

export const MCCOOEY: RuleSet = {
  ...base,
  id: 'mccooey',
  name: '案B: マクーイ型',
  summary: 'ポーンは頂点の先(同色の斜め前)を取る。7ポーンの密集配置。',
  setup: {
    K: ['g1'],
    Q: ['e1'],
    B: ['f1', 'f2', 'f3'],
    N: ['e2', 'g2'],
    R: ['d1', 'h1'],
    P: ['c1', 'd2', 'e3', 'f4', 'g3', 'h2', 'i1'],
  },
  pawnCaptures: [VERTEX_DIRS.NNE, VERTEX_DIRS.NNW],
  noDoubleStepFiles: 'f',
};

/** 旧 Java 版の動きをそのまま写したもの(バグの整数除算と盤外マスだけ除去)。比較用。 */
export const LEGACY: RuleSet = {
  id: 'legacy',
  name: '案C: 旧Java版準拠',
  summary: '画面上の縦横=ルーク、斜め=ビショップ。ナイトは8か所。2マス前進なし。',
  setup: { ...glinskiSetup, K: ['e1'], Q: ['g1'] },
  rookDirs: [EDGE_DIRS.N, EDGE_DIRS.S, VERTEX_DIRS.E, VERTEX_DIRS.W],
  bishopDirs: [EDGE_DIRS.NE, EDGE_DIRS.SE, EDGE_DIRS.SW, EDGE_DIRS.NW],
  kingDirs: edge,
  knightJumps: [
    [1, 1],
    [-1, 2],
    [1, -2],
    [-1, -1],
    [2, 0],
    [-2, 2],
    [2, -2],
    [-2, 0],
  ],
  pawnCaptures: [EDGE_DIRS.NE, EDGE_DIRS.NW],
  doubleStep: 'none',
  noDoubleStepFiles: '',
  firstMoveSingleStep: false,
};

export const RULESETS: Record<string, RuleSet> = Object.fromEntries(
  [GLINSKI, MCCOOEY, LEGACY].map((r) => [r.id, r]),
);

/** 画面と公開版で使うルール。選定の経緯は docs/adr/0004 と docs/playtest/ */
export const OFFICIAL: RuleSet = GLINSKI;
