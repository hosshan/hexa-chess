import type { PieceType } from '../core/position.ts';
import { COLORS } from './theme.ts';

/**
 * 2D アイコン。48×48 の多角形だけで描く。3D モデルと同じ造形言語(六角柱を面取りした塊+光るスリット)。
 * body: 塗り、mark: 光るスリットの線。
 */
interface Icon {
  body: string[];
  mark: string;
}
const base = '9,44 39,44 36,38 12,38';
const hex = (x: number, y: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return `${+(x + r * Math.cos(a)).toFixed(2)},${+(y + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');

export const KNIGHT_OUTLINE: [number, number][] = [
  [14, 37],
  [17, 30],
  [23, 23],
  [16, 26],
  [11, 23],
  [12, 17],
  [20, 10],
  [21, 4],
  [26, 8],
  [33, 13],
  [36, 22],
  [34, 37],
];

export const ICONS: Record<PieceType, Icon> = {
  1: { body: [hex(24, 23, 7.5), '18,30 30,30 33,37 15,37', base], mark: 'M17 34H31' },
  2: { body: [KNIGHT_OUTLINE.map((p) => p.join(',')).join(' '), base], mark: 'M19 16L23 14M28 34L30 21' },
  3: {
    body: [
      '24,1 35,14 33,23 29,27 19,27 15,23 13,14',
      '15,28 33,28 31,32 17,32',
      '19,32 29,32 33,37 15,37',
      base,
    ],
    mark: 'M22.5 20L31.5 9',
  },
  4: {
    body: [
      '12,8 18,8 18,13 21.5,13 21.5,8 26.5,8 26.5,13 30,13 30,8 36,8 36,18 32,21 33,37 15,37 16,21 12,18',
      base,
    ],
    mark: 'M18 24H30',
  },
  5: {
    body: ['7,12 16,21 17,7 24,18 31,7 32,21 41,12 35,29 13,29', '15,30 33,30 34,37 14,37', base],
    mark: 'M16 26H32',
  },
  6: {
    body: [
      '22,2 26,2 26,6 30,6 30,10 26,10 26,14 22,14 22,10 18,10 18,6 22,6',
      '11,16 37,16 33,28 34,37 14,37 15,28',
      base,
    ],
    mark: 'M16 21H32M24 21V33',
  },
};

/** <svg> の中身。viewBox は 0 0 48 48 */
export function iconInner(type: PieceType, color: 0 | 1): string {
  const c = color ? COLORS.black : COLORS.white;
  const edge = color ? '#e9f3f0' : '#12353a';
  const polys = ICONS[type].body.map((p) => `<polygon points="${p}"/>`).join('');
  return (
    `<g fill="${edge}" stroke="${edge}" stroke-width="3.4" stroke-linejoin="round">${polys}</g>` +
    `<g fill="${c.body}">${polys}</g>` +
    `<path d="${ICONS[type].mark}" fill="none" stroke="${c.glow}" stroke-width="2.4"/>`
  );
}
export const iconSvg = (type: PieceType, color: 0 | 1, attrs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" ${attrs}>${iconInner(type, color)}</svg>`;
