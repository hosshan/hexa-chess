import type { Move } from '../core/position.ts';

/** 盤の描画に必要な状態。3D / 2D の両ビューが同じものを受け取る。 */
export interface BoardState {
  board: Int8Array;
  flipped: boolean;
  selected: number;
  /** 選択中の駒が動けるマス */
  targets: { cell: number; capture: boolean }[];
  last: [number, number] | null;
  hint: [number, number] | null;
  /** 王手されているキングのマス。なければ -1 */
  check: number;
  /** 相手の利き。own は自分の駒が取られうるマス */
  threats: { cell: number; own: boolean }[];
  /** キーボード操作のカーソル。非表示なら -1 */
  cursor: number;
}

/** 直前の 1 手。アニメーションに使う */
export interface AnimatedMove {
  move: Move;
  /** 取られた駒のマス。なければ -1 */
  captured: number;
}

export interface BoardView {
  update(s: BoardState, anim?: AnimatedMove): void;
  /** タイトル画面でゆっくり回す(3D のみ) */
  setAttract(on: boolean): void;
  dispose(): void;
}

export type CellHandler = (cell: number) => void;

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
