import { iconInner, iconSvg } from '../art/icons.ts';
import { COLORS } from '../art/theme.ts';
import { CELL_COUNT, cellColor, cellXY, parseCell } from '../core/board.ts';
import { moveFlag, moveFrom, moveTo, type PieceType, Position } from '../core/position.ts';
import { OFFICIAL } from '../core/rules.ts';
import { hexPoints } from './board2d.ts';

/** ルール画面の「駒の動き」。図は実際のエンジンの合法手から描くので、実装とずれない。 */
const DEMOS: { type: PieceType; name: string; at: string; others: [string, number][]; text: string }[] = [
  {
    type: 6,
    name: 'キング',
    at: 'f6',
    others: [],
    text: '周囲12マスのどれかへ1マス。辺で接する6マスに加え、角の先にある同じ色の6マスへも動けます。キャスリングはありません。',
  },
  {
    type: 5,
    name: 'クイーン',
    at: 'f6',
    others: [],
    text: 'ルークとビショップを合わせた12方向へ、好きなだけ進めます。最強の駒です。',
  },
  {
    type: 4,
    name: 'ルーク',
    at: 'f6',
    others: [],
    text: '辺を通り抜ける6方向へ、好きなだけ進めます。まっすぐ並んだマスの列だと考えてください。',
  },
  {
    type: 3,
    name: 'ビショップ',
    at: 'f6',
    others: [],
    text: '角を通り抜ける6方向へ、好きなだけ進めます。必ず同じ色のマスに止まるので、盤の3分の1しか動けません。そのため各色に1体、合計3体います。',
  },
  {
    type: 2,
    name: 'ナイト',
    at: 'f6',
    others: [],
    text: '辺の方向に2マス、そこから斜めに折れて1マス。最大12か所へ、間の駒を飛び越えて動けます。',
  },
  {
    type: 1,
    name: 'ポーン',
    at: 'e4',
    others: [
      ['d5', 9],
      ['f5', 9],
    ],
    text: '前へ1マス。最初のマス(味方の他のポーンの最初のマスも含む)からは2マス進めます。駒を取るのは、左右の斜め前で辺が接するマスだけです。図の黄色い枠が取れる相手です。',
  },
];

function demoSvg(d: (typeof DEMOS)[number]): string {
  const pos = new Position(OFFICIAL);
  pos.put(parseCell('a1'), d.type === 6 ? 0 : 6);
  pos.put(parseCell('l6'), 14);
  const from = parseCell(d.at);
  pos.put(from, d.type);
  for (const [c, p] of d.others) pos.put(parseCell(c), p);
  pos.ply = 10;
  if (d.type !== 6) pos.put(parseCell('a1'), 0);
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
  return `<svg viewBox="-172 -194 344 388" role="img" aria-label="${d.name}の動ける場所">${s}</svg>`;
}

export function renderRules(root: HTMLElement) {
  root.innerHTML = `
<section><h3>目的</h3>
<p>白と黒が交互に1手ずつ指し、相手のキングを逃げられない状態(チェックメイト)にしたら勝ちです。白が先手です。自分のキングが取られる状態になる手は指せません。</p></section>
<section id="r-moves"><h3>駒の動き</h3>
<div class="move-demo"><div id="demo-svg"></div><div>
<div class="choices" role="radiogroup" aria-label="駒">${DEMOS.map(
    (d, i) =>
      `<label><input type="radio" name="demo" id="demo-${d.type}" value="${i}" ${i ? '' : 'checked'}><span>${iconSvg(d.type, 0, 'width="34" height="34" style="width:34px"')}<br>${d.name}</span></label>`,
  ).join('')}</div>
<p id="demo-text"></p></div></div></section>
<section><h3>ポーンの特別なルール</h3><ul>
<li><b>昇格</b>: 筋の一番奥まで進むと、クイーン・ルーク・ビショップ・ナイトのどれかに変わります。</li>
<li><b>アンパッサン</b>: 相手のポーンが2マス進んで、自分のポーンが取れるはずだったマスを通り過ぎたとき、直後の1手に限り、1マス進んだものとみなして取れます。</li></ul></section>
<section><h3>引き分け</h3><ul>
<li>王手されていないのに指せる手がない(ステイルメイト)</li>
<li>同じ局面が3回現れた</li>
<li>両者あわせて100手、ポーンが動かず駒も取られなかった</li>
<li>どちらも詰ませられない(キングだけ、または片方にナイトかビショップが1体だけ)</li></ul></section>
<section><h3>通常のチェスを知っている人へ</h3><ul>
<li>マスは91、色は3色。ビショップとポーンが1つずつ多く、18体ずつで戦います。</li>
<li>キャスリングはありません。</li>
<li>ナイトは最大12か所に利き、ルークに迫る強さです。ナイト2体なら相手のキングを詰ませられます。</li>
<li>逆に、ビショップ2体やビショップとナイトでは、ほぼ詰ませられません。</li>
<li>筋は a〜l(j は使いません)、段は下から数えます。中央は f6 です。</li></ul></section>`;
  const show = (i: number) => {
    root.querySelector('#demo-svg')!.innerHTML = demoSvg(DEMOS[i]!);
    root.querySelector('#demo-text')!.textContent = DEMOS[i]!.text;
  };
  root.addEventListener('change', (e) => show(Number((e.target as HTMLInputElement).value)));
  show(0);
}
