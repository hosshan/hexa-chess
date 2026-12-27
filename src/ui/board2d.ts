import { iconInner } from '../art/icons.ts';
import { COLORS } from '../art/theme.ts';
import { CELL_COUNT, cellAt, cellColor, cellName, cellXY, FILES } from '../core/board.ts';
import { moveFrom, moveTo, type PieceType } from '../core/position.ts';
import { t } from './i18n.ts';
import type { AnimatedMove, BoardState, BoardView, CellHandler } from './view.ts';

const NS = 'http://www.w3.org/2000/svg';
const S = 24;
const el = (name: string, attrs: Record<string, string | number> = {}, parent?: Element) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e as SVGElement;
};
export const hexPoints = (r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
const frame = Array.from({ length: 6 }, (_, i) => {
  const a = (i * Math.PI) / 3 + Math.PI / 6;
  return `${(S * 10.35 * Math.cos(a)).toFixed(1)},${(S * 10.35 * Math.sin(a)).toFixed(1)}`;
}).join(' ');

const pos = (cell: number, flipped: boolean): [number, number] => {
  const [x, y] = cellXY(cell);
  return flipped ? [-x * S, y * S] : [x * S, -y * S];
};

/** マス名のラベル位置(筋の文字と段の数字)。[文字, 基準マス, dx, dy](白が下の向き、単位はマス) */
export const LABELS: [string, number, number, number][] = [];
for (let q = -5; q <= 5; q++) {
  const bottom = cellAt(q, Math.max(-5, -5 - q));
  LABELS.push([FILES[q + 5]!, bottom, q * 0.05, -1.17]);
  if (q <= 0) {
    const top = cellAt(q, 5);
    const names = q === -5 ? [1, 2, 3, 4, 5, 6] : [6 + q + 5];
    for (const n of names) LABELS.push([String(n), q === -5 ? cellAt(-5, n - 1) : top, -0.95, 0.62]);
  }
}

export class Board2D implements BoardView {
  private svg: SVGElement;
  private cells: SVGElement[] = [];
  private marks: SVGElement;
  private pieces: SVGElement;
  private labels: SVGElement;
  private at = new Map<number, { g: SVGElement; code: number }>();
  private flipped = false;

  constructor(host: HTMLElement, onCell: CellHandler) {
    this.svg = el('svg', {
      viewBox: '-219 -252 438 504',
      class: 'board2d',
      role: 'img',
      'aria-label': t.static.board,
    });
    el('polygon', { points: frame, fill: COLORS.frame }, this.svg);
    const cells = el('g', {}, this.svg);
    for (let c = 0; c < CELL_COUNT; c++) {
      const p = el(
        'polygon',
        { points: hexPoints(S * 0.975), fill: COLORS.cells[cellColor(c)]!, 'data-cell': cellName(c) },
        cells,
      );
      this.cells.push(p);
    }
    this.marks = el('g', { 'pointer-events': 'none' }, this.svg);
    this.labels = el('g', { class: 'labels', 'pointer-events': 'none' }, this.svg);
    this.pieces = el('g', { 'pointer-events': 'none' }, this.svg);
    this.svg.addEventListener('click', (e) => {
      const i = this.cells.indexOf(e.target as SVGElement);
      if (i >= 0) onCell(i);
    });
    host.append(this.svg);
  }

  setAttract() {}
  dispose() {
    this.svg.remove();
  }

  private place(g: Element, cell: number) {
    const [x, y] = pos(cell, this.flipped);
    (g as SVGElement).style.transform = `translate(${x}px, ${y}px)`;
  }

  update(s: BoardState, anim?: AnimatedMove) {
    const turned = s.flipped !== this.flipped || !this.labels.childNodes.length;
    this.flipped = s.flipped;
    if (turned) {
      for (let c = 0; c < CELL_COUNT; c++) this.place(this.cells[c]!, c);
      this.labels.replaceChildren();
      const k = s.flipped ? -1 : 1;
      for (const [text, cell, dx, dy] of LABELS) {
        const [x, y] = pos(cell, s.flipped);
        el('text', { x: x + k * dx * S, y: y - k * dy * S }, this.labels).textContent = text;
      }
    }
    if (anim && !turned) {
      const from = moveFrom(anim.move);
      const p = this.at.get(from);
      if (p) {
        if (anim.captured >= 0) {
          this.at.get(anim.captured)?.g.remove();
          this.at.delete(anim.captured);
        }
        this.at.delete(from);
        this.at.set(moveTo(anim.move), p);
        this.pieces.append(p.g);
        // DOM の付け替えで transition が切れないよう一度レイアウトを確定させる
        p.g.getBoundingClientRect();
      }
    }
    for (let c = 0; c < CELL_COUNT; c++) {
      const code = s.board[c]!;
      const cur = this.at.get(c);
      if (cur && cur.code !== code) {
        cur.g.remove();
        this.at.delete(c);
      }
      if (code && !this.at.has(c)) {
        const g = el('g', { class: 'piece' }, this.pieces);
        const inner = el(
          'g',
          { transform: `translate(${-S * 0.76} ${-S * 0.8}) scale(${(S * 1.52) / 48})` },
          g,
        );
        inner.innerHTML = iconInner((code & 7) as PieceType, (code >> 3) as 0 | 1);
        this.place(g, c);
        this.at.set(c, { g, code });
      } else if (code) this.place(this.at.get(c)!.g, c);
    }
    this.marks.replaceChildren();
    const mark = (cell: number, r: number, attrs: Record<string, string | number>) =>
      cell >= 0 && this.place(el('polygon', { points: hexPoints(S * r), ...attrs }, this.marks), cell);
    const line = (color: string, w = 3) => ({ fill: 'none', stroke: color, 'stroke-width': w });
    for (const c of s.last ?? []) mark(c, 0.88, line(COLORS.select, 2.5));
    for (const c of s.hint ?? []) mark(c, 0.84, { ...line(COLORS.select, 5), 'stroke-dasharray': '7 4' });
    for (const t of s.threats) mark(t.cell, t.own ? 0.84 : 0.5, line(COLORS.danger, t.own ? 4 : 1.8));
    mark(s.check, 0.84, line(COLORS.danger, 5));
    mark(s.selected, 0.97, { fill: COLORS.select });
    for (const t of s.targets)
      mark(
        t.cell,
        t.capture ? 0.82 : 0.32,
        t.capture ? line(COLORS.select, 6) : { fill: COLORS.select, stroke: '#12353a', 'stroke-width': 1.2 },
      );
    mark(s.cursor, 0.95, line('#12353a', 3));
  }
}
