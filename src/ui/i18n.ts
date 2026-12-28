import type { Color, PieceType } from '../core/position.ts';
import type { GameEnd } from './game.ts';

/**
 * 画面の文言。英語が既定で、日本語に切り替えられる。
 * ja は en と同じ型なので、片方だけに足すと型エラーになる。
 * `static` は index.html の data-i18n / data-i18n-label に対応する。
 */
type Reasons = Record<GameEnd['reason'], (winner: Color | null) => string>;
type Pieces = Record<PieceType, string>;

const EN_SIDE = ['White', 'Black'] as const;
const EN_PIECES: Pieces = { 1: 'Pawn', 2: 'Knight', 3: 'Bishop', 4: 'Rook', 5: 'Queen', 6: 'King' };
const EN_REASONS: Reasons = {
  checkmate: (w) => `Checkmate by ${EN_SIDE[w!]}.`,
  resign: (w) => `${EN_SIDE[w! ^ 1]} resigned.`,
  stalemate: () => 'The player to move is not in check but has no legal move (stalemate).',
  threefold: () => 'The same position occurred three times.',
  fifty: () => 'Each side made 50 moves in a row with no pawn move and no capture.',
  material: () => 'Neither side has enough pieces left to force checkmate.',
};

const en = {
  static: {
    title: 'Hexa Chess',
    board: 'Board',
    flip: 'Flip',
    threats: 'Threats',
    rules: 'Rules',
    lead: 'Hunt down the king on a hexagonal board of 91 cells.',
    start: 'Start game',
    resume: 'Continue last game',
    moves: 'Move list',
    undo: 'Undo',
    hint: 'Hint',
    resign: 'Resign',
    reset: 'Restart',
    newGame: 'New game',
    menu: 'Menu',
    promote: 'Promote to',
    back: 'Back to the game',
    again: 'Play again',
    change: 'New game with other settings',
    viewBoard: 'View the board',
    close: 'Close',
  },
  /** 切り替え先の言語の名前。その言語で書く */
  otherLang: '日本語',
  view2d: '2D view',
  view3d: '3D view',
  pause: 'Pause',
  unpause: 'Resume',
  side: EN_SIDE as readonly [string, string],
  pieces: EN_PIECES,
  cell: (name: string, color: Color, type: PieceType) =>
    `${name} ${EN_SIDE[color]} ${EN_PIECES[type].toLowerCase()}`,
  emptyCell: (name: string) => `${name} empty`,
  boardLabel: 'Board. Use the arrow keys to choose a cell and Enter to select.',
  reasons: EN_REASONS,
  you: (c: Color) => `${EN_SIDE[c]} · You`,
  ai: (c: Color, level: string) => `${EN_SIDE[c]} · AI (${level})`,
  draw: 'Draw',
  youWin: 'You win',
  youLose: 'You lose',
  wins: (c: Color) => `${EN_SIDE[c]} wins`,
  check: 'Check! ',
  yourTurn: 'Your move',
  turn: (c: Color) => `${EN_SIDE[c]} to move`,
  paused: 'Paused',
  hinting: 'Finding a hint…',
  thinking: (c: Color) => `${EN_SIDE[c]} AI is thinking…`,
  captured: (n: number) => `Captured pieces: ${n}`,
  emptyMoves: 'Select a piece to see where it can move.',
  /** plies: 両者を合わせた手数 */
  ended: (plies: number) => `The game ended on move ${Math.ceil(plies / 2)}.`,
  lose: (plies: number) => `The current game, now on move ${Math.ceil(plies / 2)}, will be lost.`,
  resetAsk: 'Restart the game?',
  resetYes: 'Restart',
  resignAsk: 'Resign the game?',
  resignText: (c: Color) => `${EN_SIDE[c]} will lose.`,
  resignYes: 'Resign',
  setup: {
    mode: 'Mode',
    modes: { ai: 'Play AI', local: '2 players', watch: 'Watch AI' },
    level: 'AI strength',
    side: 'Your side',
    sides: { white: 'White', black: 'Black', random: 'Random' },
  },
  levels: {
    easy: { name: 'Easy', note: 'Looks one move ahead and sometimes blunders.' },
    normal: { name: 'Normal', note: 'Looks two moves ahead.' },
    hard: { name: 'Hard', note: 'Thinks for about 0.6 seconds.' },
    max: { name: 'Max', note: 'Thinks for about 2.5 seconds.' },
  } as Record<string, { name: string; note: string }>,
  demoLabel: (piece: string) => `Where the ${piece.toLowerCase()} can move`,
  rules: {
    goal: 'Goal',
    goalText:
      'White and Black take turns making one move. White goes first. You win by checkmate: attacking the enemy king so that it cannot escape. You may not make a move that leaves your own king open to capture.',
    moves: 'How the pieces move',
    piece: 'Piece',
    demos: {
      6: 'One step to any of the 12 cells around it: the 6 that share an edge, plus the 6 of the same color just beyond each corner. There is no castling.',
      5: 'Any distance in 12 directions, combining the rook and the bishop. The strongest piece.',
      4: 'Any distance in 6 directions, passing through the edges of cells. Think of them as straight rows of touching cells.',
      3: 'Any distance in 6 directions, passing through the corners of cells. Pieces on either side of a corner do not block it. It always lands on its own color, so it can reach only a third of the board. That is why you have three, one for each color.',
      2: 'Two cells straight through the edges, then one more cell after turning 60 degrees. It can reach up to 12 cells and jumps over anything in between.',
      1: 'One cell forward. It may go two from its starting cell, or from the starting cell of any other pawn on its side. It captures only on the two forward diagonals that share an edge with it. The yellow outlines mark pieces it can capture.',
    } as Pieces,
    pawns: 'Special pawn rules',
    pawnItems: [
      '<b>Promotion</b>: a pawn that reaches the far end of its file becomes a queen, rook, bishop or knight.',
      '<b>En passant</b>: if an enemy pawn moves two cells and passes a cell your pawn could have captured on, you may capture it as if it had moved only one. You must do so on your very next move.',
    ],
    draws: 'Draws',
    drawItems: [
      'The player to move is not in check but has no legal move (stalemate)',
      'The same position occurs three times',
      'Each side makes 50 moves in a row with no pawn move and no capture',
      'Neither side can force checkmate: only kings are left, or one side has just a single knight or bishop',
    ],
    chess: 'If you know regular chess',
    chessItems: [
      'There are 91 cells in three colors. Each side has 18 pieces, with one extra bishop and one extra pawn.',
      'There is no castling.',
      'A knight reaches up to 12 cells. Two knights can almost always force checkmate.',
      'Two bishops, or a bishop and a knight, almost never can.',
      'Files run from a to l (there is no j), and ranks count up from the bottom. The center is f6.',
    ],
  },
};
export type Messages = typeof en;

const JA_SIDE = ['白', '黒'] as const;
const JA_PIECES: Pieces = {
  1: 'ポーン',
  2: 'ナイト',
  3: 'ビショップ',
  4: 'ルーク',
  5: 'クイーン',
  6: 'キング',
};
const ja: Messages = {
  static: {
    title: 'ヘキサチェス',
    board: '盤面',
    flip: '盤を反転',
    threats: '相手の利き',
    rules: 'ルール',
    lead: '91マスの六角形の盤で、相手のキングを追いつめる。',
    start: '対局をはじめる',
    resume: '前回の続きから',
    moves: '棋譜',
    undo: '待った',
    hint: 'ヒント',
    resign: '投了',
    reset: '最初から',
    newGame: '新しい対局',
    menu: 'メニュー',
    promote: 'どの駒に昇格しますか',
    back: '対局に戻る',
    again: '同じ設定でもう一度',
    change: '設定を変えて新しい対局',
    viewBoard: '盤面を見る',
    close: '閉じる',
  },
  otherLang: 'English',
  view2d: '2D表示',
  view3d: '3D表示',
  pause: '一時停止',
  unpause: '再開',
  side: JA_SIDE,
  pieces: JA_PIECES,
  cell: (name, color, type) => `${name} ${JA_SIDE[color]}${JA_PIECES[type]}`,
  emptyCell: (name) => `${name} 空き`,
  boardLabel: '盤。矢印キーでマスを選び、Enterで決定',
  reasons: {
    checkmate: (w) => `${JA_SIDE[w!]}のチェックメイトです。`,
    resign: (w) => `${JA_SIDE[w! ^ 1]}が投了しました。`,
    stalemate: () => '王手はかかっていませんが、指せる手がありません(ステイルメイト)。',
    threefold: () => '同じ局面が3回現れました。',
    fifty: () => '両者あわせて100手、ポーンの前進も駒の取り合いもありませんでした。',
    material: () => 'どちらにも相手を詰ませるだけの駒が残っていません。',
  },
  you: (c) => `${JA_SIDE[c]}・あなた`,
  ai: (c, level) => `${JA_SIDE[c]}・AI(${level})`,
  draw: '引き分け',
  youWin: 'あなたの勝ち',
  youLose: 'あなたの負け',
  wins: (c) => `${JA_SIDE[c]}の勝ち`,
  check: 'チェック! ',
  yourTurn: 'あなたの番です',
  turn: (c) => `${JA_SIDE[c]}の番です`,
  paused: '一時停止中',
  hinting: 'ヒントを考えています…',
  thinking: (c) => `${JA_SIDE[c]}のAIが考えています…`,
  captured: (n) => `取った駒 ${n}個`,
  emptyMoves: '駒を選ぶと、動けるマスに印が出ます。',
  ended: (plies) => `${plies}手で終わりました。`,
  lose: (plies) => `${plies}手まで進んだ対局は残りません。`,
  resetAsk: '最初からやり直しますか',
  resetYes: '最初からやり直す',
  resignAsk: '投了しますか',
  resignText: (c) => `${JA_SIDE[c]}の負けになります。`,
  resignYes: '投了する',
  setup: {
    mode: '遊び方',
    modes: { ai: 'AIと対戦', local: '2人で対戦', watch: 'AIを観戦' },
    level: 'AIの強さ',
    side: 'あなたの駒',
    sides: { white: '白(先手)', black: '黒(後手)', random: 'おまかせ' },
  },
  levels: {
    easy: { name: 'やさしい', note: '1手先だけ読み、ときどき悪手を指します。' },
    normal: { name: 'ふつう', note: '2手先まで読みます。' },
    hard: { name: 'つよい', note: '約0.6秒考えます。' },
    max: { name: '最強', note: '約2.5秒考えます。' },
  },
  demoLabel: (piece) => `${piece}の動ける場所`,
  rules: {
    goal: '目的',
    goalText:
      '白と黒が交互に1手ずつ指し、相手のキングを逃げられない状態(チェックメイト)にしたら勝ちです。白が先手です。自分のキングが取られる状態になる手は指せません。',
    moves: '駒の動き',
    piece: '駒',
    demos: {
      6: '周囲12マスのどれかへ1マス。辺で接する6マスに加え、角の先にある同じ色の6マスへも動けます。キャスリングはありません。',
      5: 'ルークとビショップを合わせた12方向へ、好きなだけ進めます。最強の駒です。',
      4: '辺を通り抜ける6方向へ、好きなだけ進めます。まっすぐ並んだマスの列だと考えてください。',
      3: '角を通り抜ける6方向へ、好きなだけ進めます。角の両脇に駒があっても通れます。必ず同じ色のマスに止まるので、盤の3分の1しか動けません。そのため各色に1体、合計3体います。',
      2: '辺の方向に2マス、そこから斜めに折れて1マス。最大12か所へ、間の駒を飛び越えて動けます。',
      1: '前へ1マス。最初のマス(味方の他のポーンの最初のマスも含む)からは2マス進めます。駒を取るのは、左右の斜め前で辺が接するマスだけです。図の黄色い枠が取れる相手です。',
    },
    pawns: 'ポーンの特別なルール',
    pawnItems: [
      '<b>昇格</b>: 筋の一番奥まで進むと、クイーン・ルーク・ビショップ・ナイトのどれかに変わります。',
      '<b>アンパッサン</b>: 相手のポーンが2マス進んで、自分のポーンが取れるはずだったマスを通り過ぎたとき、直後の1手に限り、1マス進んだものとみなして取れます。',
    ],
    draws: '引き分け',
    drawItems: [
      '王手されていないのに指せる手がない(ステイルメイト)',
      '同じ局面が3回現れた',
      '両者あわせて100手、ポーンが動かず駒も取られなかった',
      'どちらも詰ませられない(キングだけ、または片方にナイトかビショップが1体だけ)',
    ],
    chess: '通常のチェスを知っている人へ',
    chessItems: [
      'マスは91、色は3色。ビショップとポーンが1つずつ多く、18体ずつで戦います。',
      'キャスリングはありません。',
      'ナイトは最大12か所に利きます。ナイト2体なら、ほぼ必ず相手のキングを詰ませられます。',
      '逆に、ビショップ2体やビショップとナイトでは、ほぼ詰ませられません。',
      '筋は a〜l(j は使いません)、段は下から数えます。中央は f6 です。',
    ],
  },
};

export type Lang = 'en' | 'ja';
export const MESSAGES: Record<Lang, Messages> = { en, ja };
export const isLang = (x: unknown): x is Lang => x === 'en' || x === 'ja';

export let lang: Lang = 'en';
/** いまの言語の文言 */
export let t: Messages = en;
export function setLang(l: Lang) {
  lang = l;
  t = MESSAGES[l];
}
/** index.html に直接書かれた文言を入れ替える */
export function translatePage(root: Document) {
  root.documentElement.lang = lang;
  root.title = t.static.title;
  const text = (key: string) => t.static[key as keyof Messages['static']];
  for (const e of root.querySelectorAll<HTMLElement>('[data-i18n]')) e.textContent = text(e.dataset.i18n!);
  for (const e of root.querySelectorAll<HTMLElement>('[data-i18n-label]'))
    e.setAttribute('aria-label', text(e.dataset.i18nLabel!));
}
