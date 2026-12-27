import { iconInner, iconSvg } from '../art/icons.ts';
import { COLORS } from '../art/theme.ts';
import { CELL_COUNT, cellColor, cellXY, parseCell } from '../core/board.ts';
import { moveFlag, moveFrom, moveTo, type PieceType, Position } from '../core/position.ts';
import { OFFICIAL } from '../core/rules.ts';
import { hexPoints } from './board2d.ts';
import { t } from './i18n.ts';

/** ルール画面の「駒の動き」。図は実際のエンジンの合法手から描くので、実装とずれない。 */
export const DEMOS: {
  type: PieceType;
  at: string;
  others: [string, number][];
}[] = [
  {
    type: 6,
    at: 'f6',
    others: [],
  },
  {
    type: 5,
    at: 'f6',
    others: [],
  },
  {
    type: 4,
    at: 'f6',
    others: [],
  },
  {
    type: 3,
    at: 'f6',
    others: [],
  },
  {
    type: 2,
    at: 'f6',
    others: [],
  },
  {
    type: 1,
    at: 'e4',
    others: [
      ['d5', 9],
      ['f5', 9],
    ],
  },
];

export function demoSvg(d: (typeof DEMOS)[number], label = t.demoLabel(t.pieces[d.type])): string {
  const pos = new Position(OFFICIAL);
  const from = parseCell(d.at);
  pos.put(from, d.type);
  for (const [c, p] of d.others) pos.put(parseCell(c), p);
  pos.ply = 10;
  // 図では自玉がいなくてもよいので、王手の判定を通さない手をそのまま使う
  const moves = pos.pseudo([]).filter((m) => moveFrom(m) === from && moveFlag(m) !== 2);
  const S = 20;
  const xy = (c: number) => {
    const [x, y] = cellXY(c);
    return `${(x * S).toFixed(1)} ${(-y * S).toFixed(1)}`;
  };
  let s = '';
  for (let c = 0; c < CELL_COUNT; c++)
    s += `<polygon transform="translate(${xy(c)})" points="${hexPoints(S * 0.97)}" fill="${c === from ? COLORS.select : COLORS.cells[cellColor(c)]}"/>`;
  for (const m of moves) {
    const cap = pos.board[moveTo(m)];
    s += cap
      ? `<polygon transform="translate(${xy(moveTo(m))})" points="${hexPoints(S * 0.82)}" fill="none" stroke="${COLORS.select}" stroke-width="5"/>`
      : `<polygon transform="translate(${xy(moveTo(m))})" points="${hexPoints(S * 0.42)}" fill="${COLORS.frame}"/>`;
  }
  for (const [c, p] of [[d.at, d.type] as [string, number], ...d.others])
    s += `<g transform="translate(${xy(parseCell(c))}) translate(-15 -16) scale(.63)">${iconInner((p & 7) as PieceType, (p >> 3) as 0 | 1)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-172 -194 344 388" role="img" aria-label="${label}">${s}</svg>`;
}

export function renderRules(root: HTMLElement) {
  const r = t.rules;
  const list = (title: string, items: string[]) =>
    `<section><h3>${title}</h3><ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul></section>`;
  root.innerHTML = `
<section><h3>${r.goal}</h3><p>${r.goalText}</p></section>
<section id="r-moves"><h3>${r.moves}</h3>
<div class="move-demo"><div id="demo-svg"></div><div>
<div class="choices" role="radiogroup" aria-label="${r.piece}">${DEMOS.map(
    (d, i) =>
      `<label><input type="radio" name="demo" id="demo-${d.type}" value="${i}" ${i ? '' : 'checked'}><span>${iconSvg(d.type, 0, 'width="34" height="34" style="width:34px"')}<br>${t.pieces[d.type]}</span></label>`,
  ).join('')}</div>
<p id="demo-text"></p></div></div></section>
${list(r.pawns, r.pawnItems)}${list(r.draws, r.drawItems)}${list(r.chess, r.chessItems)}`;
  const show = (i: number) => {
    root.querySelector('#demo-svg')!.innerHTML = demoSvg(DEMOS[i]!);
    root.querySelector('#demo-text')!.textContent = r.demos[DEMOS[i]!.type];
  };
  // 言語を切り替えると描き直すので、addEventListener で重ねない
  root.onchange = (e) => show(Number((e.target as HTMLInputElement).value));
  show(0);
}
