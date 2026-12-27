import './style.css';
import { LEVELS, STYLES } from '../ai/players.ts';
import { iconSvg } from '../art/icons.ts';
import { CELL_COUNT, cellName, parseCell, Q, R, step } from '../core/board.ts';
import {
  type Color,
  findMove,
  type Move,
  moveFrom,
  moveId,
  movePromo,
  moveTo,
  type PieceType,
  PROMOTIONS,
} from '../core/position.ts';
import { OFFICIAL } from '../core/rules.ts';
import { Ai } from './ai.ts';
import { Board2D } from './board2d.ts';
import { Board3D } from './board3d.ts';
import { DEFAULT_CONFIG, Game, type GameConfig, type GameEnd } from './game.ts';
import { renderRules } from './rules-view.ts';
import type { AnimatedMove, BoardView } from './view.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SIDE = ['白', '黒'] as const;
const JP: Record<PieceType, string> = {
  1: 'ポーン',
  2: 'ナイト',
  3: 'ビショップ',
  4: 'ルーク',
  5: 'クイーン',
  6: 'キング',
};

// --- 保存。使えない環境でもそのまま遊べるようにする ---
const store = {
  get(key: string): unknown {
    try {
      return JSON.parse(localStorage.getItem(`hexa-chess:${key}`) ?? 'null');
    } catch {
      return null;
    }
  },
  set(key: string, v: unknown) {
    try {
      localStorage.setItem(`hexa-chess:${key}`, JSON.stringify(v));
    } catch {
      /* 保存できなくても続ける */
    }
  },
};
/** アーティファクトの更新で再読み込みされたときに状態を引き継ぐ仕組み。他の環境では undefined */
interface Hot {
  snapshot(f: () => unknown): void;
  ready?(f: (d: Record<string, unknown> | undefined) => void): void;
  data?: Record<string, unknown>;
}
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

// --- 状態 ---
let game = new Game(DEFAULT_CONFIG);
let playing = false;
let paused = false;
let flipped = false;
let selected = -1;
let cursor = -1;
let hint: [number, number] | null = null;
let hinting = false;
let showThreats = store.get('threats') === true;
let resultShown = false;
let view: BoardView;
let mode3d = true;
const ai = new Ai();
let timer = 0;

const legalFrom = (cell: number): Move[] => game.pos.legal().filter((m) => moveFrom(m) === cell);
const myTurn = () => playing && !game.isAi() && !game.end();

// --- 描画 ---
function draw(anim?: AnimatedMove) {
  const { pos } = game;
  const last = pos.undo.at(-1)?.move;
  const seen = new Map<number, boolean>();
  if (selected >= 0)
    for (const m of legalFrom(selected)) seen.set(moveTo(m), pos.board[moveTo(m)] !== 0 || m >> 17 === 2);
  // 相手の利き。AI戦では自分から見た相手、2人対戦では手番側から見た相手
  const me = game.config.mode === 'ai' ? game.human : pos.turn;
  const threats: { cell: number; own: boolean }[] = [];
  if (showThreats && playing && !game.end())
    for (let c = 0; c < CELL_COUNT; c++) {
      const p = pos.board[c]!;
      const own = p !== 0 && p >> 3 === me;
      if ((own || !p) && pos.attacked(c, (me ^ 1) as Color)) threats.push({ cell: c, own });
    }
  view.update(
    {
      board: pos.board,
      flipped,
      selected,
      targets: [...seen].map(([cell, capture]) => ({ cell, capture })),
      last: last === undefined ? null : [moveFrom(last), moveTo(last)],
      hint,
      threats,
      check: pos.inCheck() ? pos.kings[pos.turn] : -1,
      cursor,
    },
    anim,
  );
  drawPanel();
}

const REASON: Record<GameEnd['reason'], (w: Color | null) => string> = {
  checkmate: (w) => `${SIDE[w!]}のチェックメイトです。`,
  resign: (w) => `${SIDE[w! ^ 1]}が投了しました。`,
  stalemate: () => '王手はかかっていませんが、指せる手がありません(ステイルメイト)。',
  threefold: () => '同じ局面が3回現れました。',
  fifty: () => '両者あわせて100手、ポーンの前進も駒の取り合いもありませんでした。',
  material: () => 'どちらにも相手を詰ませるだけの駒が残っていません。',
};
const who = (c: Color) => {
  const level = LEVELS.find((l) => l.id === game.config.level)!.name;
  if (game.config.mode === 'local') return SIDE[c];
  return game.isAi(c) ? `${SIDE[c]}・AI(${level})` : `${SIDE[c]}・あなた`;
};
const headline = (e: GameEnd) => {
  if (e.winner === null) return '引き分け';
  if (game.config.mode === 'ai') return e.winner === game.human ? 'あなたの勝ち' : 'あなたの負け';
  return `${SIDE[e.winner]}の勝ち`;
};

function drawPanel() {
  const { pos } = game;
  const end = playing ? game.end() : null;
  const st = $('status');
  st.className = '';
  if (!playing) st.textContent = '';
  else if (end) st.textContent = `${headline(end)}: ${REASON[end.reason](end.winner)}`;
  else {
    const check = pos.inCheck();
    const who = game.config.mode === 'ai' && !game.isAi() ? 'あなたの番です' : `${SIDE[pos.turn]}の番です`;
    st.textContent =
      (check ? 'チェック! ' : '') +
      (paused
        ? '一時停止中'
        : hinting
          ? 'ヒントを考えています…'
          : game.isAi()
            ? `${SIDE[pos.turn]}のAIが考えています…`
            : who);
    if (check) st.className = 'alert';
  }
  if (!playing) return;
  const bottom: Color = flipped ? 1 : 0;
  const worth = STYLES.revalued!.value.map((v) => v / 100);
  const taken = ([0, 1] as Color[]).map((c) => game.captured(c));
  const sum = taken.map((t) => t.reduce((a, x) => a + worth[x]!, 0));
  for (const [id, c] of [
    ['side-top', (bottom ^ 1) as Color],
    ['side-bottom', bottom],
  ] as const) {
    const lead = sum[c]! - sum[c ^ 1]!;
    $(id).className = `side${pos.turn === c && !end ? ' turn' : ''}`;
    $(id).innerHTML =
      `${iconSvg(6, c)}<strong>${who(c)}</strong><div class="taken" aria-label="取った駒 ${taken[c]!.length}個">${taken[
        c
      ]!.map((t) => iconSvg(t as PieceType, (c ^ 1) as Color)).join(
        '',
      )}${lead > 0 ? `<span>+${+lead.toFixed(1)}</span>` : ''}</div>`;
  }
  const n = game.log.length;
  let rows = '';
  for (let i = 0; i < n; i += 2)
    rows += `<li><span>${i / 2 + 1}</span>${[i, i + 1]
      .map((j) => `<span${j === n - 1 ? ' class="now"' : ''}>${game.log[j]?.text ?? ''}</span>`)
      .join('')}</li>`;
  const list = $('moves');
  list.innerHTML = rows || '<li><span class="empty">駒を選ぶと、動けるマスに印が出ます。</span></li>';
  list.scrollTop = list.scrollHeight;
  list.scrollLeft = list.scrollWidth;
  $<HTMLButtonElement>('btn-undo').disabled =
    !n || game.config.mode === 'watch' || (game.config.mode === 'ai' && n === 1 && game.human === 1);
  $<HTMLButtonElement>('btn-hint').disabled = !myTurn() || hinting;
  $<HTMLButtonElement>('btn-resign').disabled = !!end || game.config.mode === 'watch';
  $('btn-pause').textContent = paused ? '再開' : '一時停止';
  $<HTMLButtonElement>('btn-pause').disabled = !!end;
}

// --- 進行 ---
function save() {
  if (playing) store.set('game', game.save());
}
function halt() {
  ai.cancel();
  clearTimeout(timer);
  hinting = false;
}
function deselect() {
  selected = -1;
  hint = null;
}

function commit(m: Move) {
  halt();
  deselect();
  const anim = game.play(m);
  draw(anim);
  save();
  advance();
}

/** 終局なら結果を出し、AI の番なら考えさせる */
function advance() {
  const end = game.end();
  if (end) {
    if (!resultShown) timer = window.setTimeout(() => showResult(end), 700);
    return;
  }
  if (!game.isAi() || paused) return;
  const started = performance.now();
  ai.ask({ rules: OFFICIAL.id, moves: game.log.map((l) => l.id), level: game.config.level }, (id) => {
    // 速すぎると何が起きたか追えないので、最低限の間を置く
    const wait = Math.max(0, (game.config.mode === 'watch' ? 750 : 450) - (performance.now() - started));
    timer = window.setTimeout(() => {
      const m = findMove(game.pos, id);
      if (m !== undefined) commit(m);
    }, wait);
  });
}

async function onCell(cell: number) {
  if (!myTurn()) return;
  const moves = selected >= 0 ? legalFrom(selected).filter((m) => moveTo(m) === cell) : [];
  if (moves.length) {
    const m = moves.length > 1 && movePromo(moves[0]!) ? await askPromotion(moves) : moves[0]!;
    if (m !== null) return commit(m);
    return;
  }
  const p = game.pos.board[cell]!;
  selected = p && p >> 3 === game.pos.turn && cell !== selected ? cell : -1;
  hint = null;
  draw();
}

function start(g: Game) {
  halt();
  game = g;
  playing = true;
  paused = false;
  resultShown = false;
  deselect();
  cursor = -1;
  flipped = g.config.mode === 'ai' && g.human === 1;
  $('app').className = 'play';
  $('setup').hidden = true;
  $('play').hidden = false;
  $('btn-pause').hidden = g.config.mode !== 'watch';
  $('btn-hint').hidden = $('btn-undo').hidden = g.config.mode === 'watch';
  view.setAttract(false);
  draw();
  save();
  advance();
}

function toSetup() {
  halt();
  const saved = playing && game.log.length ? game : Game.load(store.get('game'));
  playing = false;
  deselect();
  cursor = -1;
  flipped = false;
  $('app').className = 'setup';
  $('setup').hidden = false;
  $('play').hidden = true;
  const canResume = !!saved?.log.length && !saved.end();
  $('btn-resume').hidden = !canResume;
  $('btn-resume').onclick = () => saved && start(saved);
  game = new Game(DEFAULT_CONFIG);
  view.setAttract(true);
  draw();
}

// --- ダイアログ ---
const dialog = (id: string) => $<HTMLDialogElement>(id);

function askPromotion(moves: Move[]): Promise<Move | null> {
  const d = dialog('dlg-promo');
  const color = game.pos.turn;
  return new Promise((resolve) => {
    let picked: Move | null = null;
    $('promo-options').innerHTML = PROMOTIONS.map(
      (t) => `<button type="button" id="promo-${t}" data-t="${t}">${iconSvg(t, color)}${JP[t]}</button>`,
    ).join('');
    $('promo-options').onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      picked = moves.find((m) => movePromo(m) === Number(b.dataset.t)) ?? null;
      d.close();
    };
    d.onclose = () => resolve(picked);
    d.showModal();
  });
}

function confirmDialog(title: string, text: string, yes: string): Promise<boolean> {
  const d = dialog('dlg-confirm');
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
  return new Promise((resolve) => {
    let ok = false;
    $('confirm-yes').onclick = () => {
      ok = true;
      d.close();
    };
    $('confirm-no').onclick = () => d.close();
    d.onclose = () => resolve(ok);
    d.showModal();
  });
}
/** 対局が進んでいるときだけ確認する */
const confirmLoss = async (title: string, yes: string) =>
  game.log.length < 2 ||
  !!game.end() ||
  confirmDialog(title, `${game.log.length}手まで進んだ対局は残りません。`, yes);

function showResult(end: GameEnd) {
  resultShown = true;
  $('result-icon').innerHTML = end.winner === null ? iconSvg(6, 0) + iconSvg(6, 1) : iconSvg(6, end.winner);
  $('result-title').textContent = headline(end);
  $('result-text').textContent = `${REASON[end.reason](end.winner)} ${game.log.length}手で終わりました。`;
  const d = dialog('dlg-result');
  if (!d.open) d.showModal();
}

const restart = () => start(new Game(game.config));

// --- 設定フォーム ---
function buildSetup(config: GameConfig) {
  const group = (name: string, legend: string, options: [string, string][], value: string, n: number) =>
    `<fieldset id="fs-${name}"><legend>${legend}</legend><div class="choices" style="--n:${n}">${options
      .map(
        ([v, t]) =>
          `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}" ${v === value ? 'checked' : ''}><span>${t}</span></label>`,
      )
      .join('')}</div>${name === 'level' ? '<p class="note" id="level-note"></p>' : ''}</fieldset>`;
  $('setup-fields').innerHTML =
    group(
      'mode',
      '遊び方',
      [
        ['ai', 'AIと対戦'],
        ['local', '2人で対戦'],
        ['watch', 'AIを観戦'],
      ],
      config.mode,
      3,
    ) +
    group(
      'level',
      'AIの強さ',
      LEVELS.map((l) => [l.id, l.name]),
      config.level,
      4,
    ) +
    group(
      'side',
      'あなたの駒',
      [
        ['white', '白(先手)'],
        ['black', '黒(後手)'],
        ['random', 'おまかせ'],
      ],
      config.side,
      3,
    );
  const sync = () => {
    const c = readSetup();
    $('fs-level').hidden = c.mode === 'local';
    $('fs-side').hidden = c.mode !== 'ai';
    $('level-note').textContent = `${LEVELS.find((l) => l.id === c.level)!.note}。`;
  };
  $('setup').addEventListener('change', sync);
  sync();
}
const readSetup = (): GameConfig => {
  const f = new FormData($<HTMLFormElement>('setup'));
  return { mode: f.get('mode'), level: f.get('level'), side: f.get('side') } as unknown as GameConfig;
};

// --- 盤の表示切り替え ---
function mountView(want3d: boolean) {
  view?.dispose();
  const host = $('board');
  mode3d = want3d;
  if (want3d)
    try {
      view = new Board3D(host, onCell);
    } catch {
      mode3d = false;
    }
  if (!mode3d) view = new Board2D(host, onCell);
  $('btn-view').textContent = mode3d ? '2D表示' : '3D表示';
  view.setAttract(!playing);
  draw();
}

function wire() {
  $('setup').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = readSetup();
    store.set('config', c);
    start(new Game(c));
  });
  $('btn-view').onclick = () => {
    mountView(!mode3d);
    store.set('view', mode3d ? '3d' : '2d');
  };
  $('btn-flip').onclick = () => {
    flipped = !flipped;
    draw();
  };
  const syncThreats = () => $('btn-threats').setAttribute('aria-pressed', String(showThreats));
  $('btn-threats').onclick = () => {
    showThreats = !showThreats;
    store.set('threats', showThreats);
    syncThreats();
    draw();
  };
  syncThreats();
  $('btn-rules').onclick = () => {
    if (!$('rules-body').childElementCount) renderRules($('rules-body'));
    dialog('dlg-rules').showModal();
  };
  $('rules-close').onclick = () => dialog('dlg-rules').close();
  $('btn-undo').onclick = () => {
    halt();
    game.undo();
    resultShown = false;
    deselect();
    draw();
    save();
    advance();
  };
  $('btn-hint').onclick = () => {
    hinting = true;
    selected = -1;
    drawPanel();
    ai.ask({ rules: OFFICIAL.id, moves: game.log.map((l) => l.id), level: 'hard' }, (id) => {
      hinting = false;
      const m = findMove(game.pos, id);
      if (m === undefined) return;
      hint = [moveFrom(m), moveTo(m)];
      draw();
    });
  };
  $('btn-pause').onclick = () => {
    paused = !paused;
    halt();
    drawPanel();
    if (!paused) advance();
  };
  $('btn-resign').onclick = async () => {
    const loser = game.config.mode === 'ai' ? game.human : game.pos.turn;
    if (!(await confirmDialog('投了しますか', `${SIDE[loser]}の負けになります。`, '投了する')) || game.end())
      return;
    halt();
    game.resigned = loser;
    deselect();
    draw();
    save();
    advance();
  };
  $('btn-reset').onclick = async () => {
    if (await confirmLoss('最初からやり直しますか', '最初からやり直す')) restart();
  };
  // 途中の対局は保存されていて「前回の続きから」で戻れるので、確認は要らない
  $('btn-new').onclick = toSetup;
  $('result-again').onclick = () => {
    dialog('dlg-result').close();
    restart();
  };
  $('result-new').onclick = () => {
    dialog('dlg-result').close();
    toSetup();
  };
  $('result-view').onclick = () => dialog('dlg-result').close();

  // キーボード: 上下で筋に沿って、左右で隣の筋へ
  const host = $('board');
  host.tabIndex = 0;
  host.setAttribute('role', 'application');
  host.setAttribute('aria-label', '盤。矢印キーでマスを選び、Enterで決定');
  host.addEventListener('keydown', (e) => {
    const dirs: Record<string, [number, number][]> = {
      ArrowUp: [[0, 1]],
      ArrowDown: [[0, -1]],
      ArrowRight: [
        [1, 0],
        [1, -1],
      ],
      ArrowLeft: [
        [-1, 1],
        [-1, 0],
      ],
    };
    if (!playing) return;
    if (e.key in dirs) {
      e.preventDefault();
      if (cursor < 0) cursor = game.pos.kings[game.pos.turn];
      else {
        // 左右は高さが交互になるので、中央に近づく側を選んで横一列に進めるようにする
        const opts = dirs[e.key]!.map(([q, r]) => step(cursor, flipped ? [-q, -r] : [q, r])).filter(
          (c) => c >= 0,
        );
        const h = (c: number) => Math.abs(R[c]! + Q[c]! / 2);
        opts.sort((a, b) => h(a) - h(b));
        cursor = opts[0] ?? cursor;
      }
      draw();
      const p = game.pos.board[cursor]!;
      host.setAttribute(
        'aria-label',
        `${cellName(cursor)} ${p ? SIDE[(p >> 3) as Color] + JP[(p & 7) as PieceType] : '空き'}`,
      );
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor >= 0) {
      e.preventDefault();
      onCell(cursor);
    } else if (e.key === 'Escape' && selected >= 0) {
      deselect();
      draw();
    }
  });
}

function boot(data?: Record<string, unknown>) {
  buildSetup({ ...DEFAULT_CONFIG, ...((store.get('config') as Partial<GameConfig> | null) ?? {}) });
  wire();
  mountView(store.get('view') !== '2d');
  const resumed = data?.playing ? Game.load(data.game) : null;
  if (resumed) start(resumed);
  else toSetup();
  hot?.snapshot(() => ({ playing, game: game.save() }));
  // 自動テスト用の入口
  (window as unknown as Record<string, unknown>).__hexa = {
    state: () => ({
      turn: game.pos.turn,
      moves: game.log.map((l) => l.id),
      end: game.end(),
      legal: game.pos.legal().map(moveId),
      mode3d,
    }),
    click: (name: string) => onCell(parseCell(name)),
    /** 3D 表示でのマスの画面座標 */
    screen: (name: string) => (view as Board3D).screen(parseCell(name)),
    load: (g: unknown) => {
      const x = Game.load(g);
      if (x) start(x);
      return !!x;
    },
  };
}
if (hot?.ready) hot.ready(boot);
else boot(hot?.data);
