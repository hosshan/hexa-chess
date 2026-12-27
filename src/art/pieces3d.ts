import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PieceType } from '../core/position.ts';
import { KNIGHT_OUTLINE } from './icons.ts';
import { COLORS } from './theme.ts';

/**
 * 駒の 3D モデル。すべてコードで生成し、assets/models/ の GLB / STL もここから書き出す。
 * 単位: マスの外接円半径 = 1。原点は底面の中心、Y が上。
 *
 * 造形言語: 六角柱を面取りした塊を積み、継ぎ目に光るスリットを 1 本入れる。
 * 種類は「頭の形」と「高さ」だけで見分けられるようにする。
 */
export type Slot = 'body' | 'trim' | 'glow';
export type PieceModel = Record<Slot, THREE.BufferGeometry>;

type G = THREE.BufferGeometry;
type Pt = [radius: number, y: number];

/** 平らな面のまま陰影がつくように頂点を分ける */
const flat = (g: G): G => {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  n.computeVertexNormals();
  return n;
};
/** 六角形の回転体。角はマスの角と揃う。 */
const lathe = (pts: Pt[], sides = 6, turn = Math.PI / 6) =>
  flat(
    new THREE.LatheGeometry(
      pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)),
      sides,
      turn,
    ),
  );
/** 上下に面取りのある柱 */
const drum = (r0: number, r1: number, y0: number, y1: number, ch = 0.04, sides = 6, turn = Math.PI / 6) =>
  lathe(
    [
      [0, y0],
      [r0 - ch, y0],
      [r0, y0 + ch],
      [r1, y1 - ch],
      [r1 - ch, y1],
      [0, y1],
    ],
    sides,
    turn,
  );
const box = (w: number, h: number, d: number) => flat(new THREE.BoxGeometry(w, h, d));
const ring = (n: number, f: (angle: number) => G) =>
  Array.from({ length: n }, (_, i) => f((i * Math.PI * 2) / n + Math.PI / 6));

const foot = (r: number) => ({
  body: [drum(r, r * 0.94, 0, 0.13)],
  glow: [drum(r * 0.86, r * 0.86, 0.12, 0.18, 0.01)],
  trim: [drum(r * 0.92, r * 0.74, 0.17, 0.27)],
});

/** ビショップの切れ込み: SLIT から上下 0.12 の輪だけを左右に傾ける */
const SLIT = 1.24;
const slant = (g: G) => {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > SLIT - 0.001 && p.getY(i) < SLIT + 0.121) p.setY(i, p.getY(i) + p.getX(i) * 0.45);
  g.computeVertexNormals();
  return g;
};

type Parts = Record<Slot, G[]>;
const build: Record<PieceType, () => Parts> = {
  // 低くずんぐりした塊に平らな頭。首を作らず、ビショップと輪郭から変える
  1: () => {
    const p = foot(0.4);
    p.body.push(
      lathe([
        [0.29, 0.27],
        [0.2, 0.42],
        [0.2, 0.46],
      ]),
      lathe([
        [0, 0.46],
        [0.2, 0.46],
        [0.3, 0.58],
        [0.3, 0.7],
        [0.2, 0.8],
        [0, 0.8],
      ]),
    );
    return p;
  },
  2: () => {
    const p = foot(0.5);
    const k = 1.18 / 34;
    const shape = new THREE.Shape(
      KNIGHT_OUTLINE.map(([x, y]) => new THREE.Vector2((x - 24) * k, (37 - y) * k)),
    );
    const head = (depth: number, bevel: number) => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel * 1.6,
        bevelSegments: 1,
        steps: 1,
      });
      return flat(g.translate(0, 0.27, -depth / 2));
    };
    p.body.push(head(0.2, 0.05));
    // たてがみと目
    const mane = new THREE.Shape(
      [
        [27, 7],
        [35, 12],
        [39, 22],
        [37, 34],
        [34, 34],
        [35, 22],
        [32, 14],
      ].map(([x, y]) => new THREE.Vector2((x! - 24) * k, (37 - y!) * k)),
    );
    p.trim.push(
      flat(new THREE.ExtrudeGeometry(mane, { depth: 0.14, bevelEnabled: false }).translate(0, 0.27, -0.07)),
    );
    for (const s of [-1, 1]) p.glow.push(box(0.13, 0.05, 0.04).translate(-0.1, 1.02, s * 0.18));
    return p;
  },
  // 高く尖った司教冠。斜めの切れ込みが光る
  3: () => {
    const p = foot(0.47);
    p.body.push(
      lathe([
        [0.32, 0.27],
        [0.15, 0.6],
        [0.13, 0.84],
      ]),
      drum(0.27, 0.23, 0.8, 0.88, 0.02),
      slant(
        lathe([
          [0, 0.88],
          [0.15, 0.88],
          [0.34, 1.08],
          [0.34, SLIT],
          [0, SLIT],
        ]),
      ),
      slant(
        lathe([
          [0, SLIT + 0.12],
          [0.31, SLIT + 0.12],
          [0.045, 1.88],
          [0, 1.89],
        ]),
      ),
    );
    p.glow.push(
      slant(
        lathe([
          [0, SLIT],
          [0.335, SLIT],
          [0.325, SLIT + 0.12],
          [0, SLIT + 0.12],
        ]),
      ),
    );
    return p;
  },
  4: () => {
    const p = foot(0.52);
    p.body.push(
      lathe([
        [0.4, 0.27],
        [0.31, 0.42],
        [0.31, 0.82],
        [0.43, 0.93],
        [0.43, 0.98],
        [0, 0.98],
      ]),
      ...ring(3, (a) => {
        const g = drum(0.17, 0.15, 0.96, 1.22, 0.03);
        return g.translate(Math.sin(a) * 0.27, 0, Math.cos(a) * 0.27);
      }),
    );
    p.glow.push(drum(0.325, 0.325, 0.56, 0.62, 0.005), drum(0.12, 0.12, 0.97, 1.04, 0.01));
    return p;
  },
  5: () => {
    const p = foot(0.55);
    p.body.push(
      lathe([
        [0.4, 0.27],
        [0.2, 0.66],
        [0.17, 1.02],
      ]),
      drum(0.3, 0.26, 1.0, 1.08, 0.02),
      lathe([
        [0, 1.08],
        [0.18, 1.08],
        [0.33, 1.34],
        [0.24, 1.36],
        [0, 1.26],
      ]),
      // 6 本の冠
      ...ring(6, (a) =>
        flat(new THREE.ConeGeometry(0.085, 0.3, 4))
          .rotateX(0.32)
          .rotateY(a)
          .translate(Math.sin(a) * 0.33, 1.46, Math.cos(a) * 0.33),
      ),
    );
    p.glow.push(
      flat(new THREE.OctahedronGeometry(0.13)).translate(0, 1.52, 0),
      drum(0.215, 0.215, 0.62, 0.67, 0.005),
    );
    return p;
  },
  6: () => {
    const p = foot(0.57);
    p.body.push(
      lathe([
        [0.43, 0.27],
        [0.24, 0.62],
        [0.21, 1.08],
      ]),
      drum(0.34, 0.3, 1.06, 1.15, 0.02),
      lathe([
        [0, 1.15],
        [0.21, 1.15],
        [0.37, 1.42],
        [0.33, 1.48],
        [0, 1.54],
      ]),
      box(0.12, 0.44, 0.12).translate(0, 1.74, 0),
      box(0.36, 0.12, 0.12).translate(0, 1.78, 0),
    );
    p.trim.push(drum(0.13, 0.1, 1.5, 1.57, 0.01));
    p.glow.push(drum(0.255, 0.255, 0.68, 0.74, 0.005), drum(0.352, 0.352, 1.36, 1.41, 0.005));
    return p;
  },
};

const cache = new Map<PieceType, PieceModel>();
export function pieceModel(type: PieceType): PieceModel {
  let m = cache.get(type);
  if (!m) {
    const p = build[type]();
    m = { body: mergeGeometries(p.body), trim: mergeGeometries(p.trim), glow: mergeGeometries(p.glow) };
    cache.set(type, m);
  }
  return m;
}

export function pieceMaterials(color: 0 | 1): Record<Slot, THREE.MeshStandardMaterial> {
  const c = color ? COLORS.black : COLORS.white;
  return {
    body: new THREE.MeshStandardMaterial({
      color: c.body,
      roughness: color ? 0.38 : 0.45,
      metalness: color ? 0.35 : 0.05,
    }),
    trim: new THREE.MeshStandardMaterial({ color: c.trim, roughness: 0.4, metalness: 0.5 }),
    glow: new THREE.MeshStandardMaterial({
      color: c.glow,
      emissive: c.glow,
      emissiveIntensity: 0.9,
      roughness: 0.6,
    }),
  };
}

export const PIECE_NAMES: Record<PieceType, string> = {
  1: 'pawn',
  2: 'knight',
  3: 'bishop',
  4: 'rook',
  5: 'queen',
  6: 'king',
};
