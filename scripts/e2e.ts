/**
 * ビルド済み dist/index.html を実ブラウザで操作する確認。先に npm run build が必要。
 *   node scripts/e2e.ts [スクリーンショットの出力先]
 * Playwright はグローバルに入っているものを使う(CI では npm i --no-save playwright で入れる)。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { moveFrom, moveId, movePromo, PAWN, Position, typeOf } from '../src/core/position.ts';
import { rng } from '../src/core/random.ts';
import { OFFICIAL } from '../src/core/rules.ts';

type State = {
  turn: number;
  moves: string[];
  end: { reason: string; winner: number | null } | null;
  legal: string[];
  mode3d: boolean;
};
// biome-ignore lint/suspicious/noExplicitAny: 型定義を持たないグローバルの Playwright を使う
const { chromium } = createRequire(import.meta.url)('playwright') as any;
const shots = process.argv[2];
const url = pathToFileURL(resolve('dist/index.html')).href;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

// biome-ignore lint/suspicious/noExplicitAny: 同上
type Page = any;
const state = (p: Page): Promise<State> => p.evaluate('__hexa.state()');
const click = (p: Page, c: string) => p.evaluate(`__hexa.click('${c}')`);
const load = (p: Page, moves: string[], mode = 'local') =>
  p.evaluate(
    `__hexa.load(${JSON.stringify({ v: 1, rules: 'glinski', config: { mode, level: 'easy', side: 'white' }, human: 0, moves, resigned: null })})`,
  );
const until = async (what: string, f: () => Promise<boolean>, ms = 15000) => {
  const t = Date.now();
  while (!(await f())) {
    assert(Date.now() - t < ms, `timeout: ${what}`);
    await new Promise((r) => setTimeout(r, 60));
  }
};

/** ポーンが昇格できる局面までの手順をランダム対局から作る */
function promotionLine(): string[] {
  for (let seed = 1; ; seed++) {
    const random = rng(seed);
    const pos = Position.initial(OFFICIAL);
    const ids: string[] = [];
    while (pos.ply < 120 && !pos.outcome().over) {
      const all = pos.legal();
      if (all.some(movePromo)) return ids;
      const pawns = all.filter((m) => typeOf(pos.board[moveFrom(m)]!) === PAWN);
      const from = pawns.length ? pawns : all;
      const m = from[Math.floor(random() * from.length)]!;
      ids.push(moveId(m));
      pos.make(m);
    }
  }
}

/** 100 手まで終わらない対局 */
function longLine(): string[] {
  for (let seed = 1; ; seed++) {
    const random = rng(seed);
    const pos = Position.initial(OFFICIAL);
    const ids: string[] = [];
    while (!pos.outcome().over) {
      if (ids.length === 100) return ids;
      const all = pos.legal();
      const m = all[Math.floor(random() * all.length)]!;
      ids.push(moveId(m));
      pos.make(m);
    }
  }
}

const tests: Record<string, (p: Page) => Promise<void>> = {
  'AI戦: 自分が指すとAIが応じ、待った・ヒント・最初からが効く': async (p) => {
    await p.click('#btn-start');
    await click(p, 'e4');
    await click(p, 'e6');
    await until('AIの返事', async () => (await state(p)).moves.length === 2);
    await p.click('#btn-undo');
    assert.equal((await state(p)).moves.length, 0);
    await p.click('#btn-hint');
    await until('ヒント', async () => !(await p.isDisabled('#btn-hint')));
    await click(p, 'f5');
    await click(p, 'f6');
    await until('AIの返事', async () => (await state(p)).moves.length === 2);
    await p.click('#btn-reset');
    await p.click('#confirm-no');
    assert.equal((await state(p)).moves.length, 2);
    await p.click('#btn-reset');
    await p.click('#confirm-yes');
    await until('最初から', async () => (await state(p)).moves.length === 0);
  },
  黒番を選ぶとAIが先に指す: async (p) => {
    await p.check('#side-black', { force: true });
    await p.click('#btn-start');
    await until('AIの初手', async () => (await state(p)).moves.length === 1);
    assert.equal((await state(p)).turn, 1);
  },
  '2人対戦: 実際のクリックで指せる(2D)、反則は無視される、投了で結果画面': async (p) => {
    await p.check('#mode-local', { force: true });
    await p.click('#btn-start');
    await p.click('#btn-view');
    assert.equal((await state(p)).mode3d, false);
    await p.click('[data-cell="e4"]');
    await p.click('[data-cell="e8"]');
    assert.equal((await state(p)).moves.length, 0);
    await p.click('[data-cell="e4"]');
    await p.click('[data-cell="e5"]');
    await p.click('[data-cell="e7"]');
    await p.click('[data-cell="e6"]');
    assert.deepEqual((await state(p)).moves, ['e4e5', 'e7e6']);
    await p.click('#btn-resign');
    await p.click('#confirm-yes');
    await p.waitForSelector('#dlg-result[open]');
    assert.equal(await p.textContent('#result-title'), 'Black wins');
    if (shots) await p.screenshot({ path: `${shots}/result.png` });
    await p.click('#result-new');
    assert(await p.isVisible('#setup'));
  },
  相手の利きを表示できる: async (p) => {
    await p.check('#mode-local', { force: true });
    await p.click('#btn-start');
    await p.click('#btn-view');
    const red = () => p.locator('.board2d polygon[stroke="#ff5a43"]').count();
    assert.equal(await red(), 0);
    await p.click('#btn-threats');
    assert((await red()) > 5);
    if (shots) await p.screenshot({ path: `${shots}/threats2d.png` });
    await p.click('#btn-view');
    if (shots) {
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${shots}/threats3d.png` });
    }
  },
  '3Dの盤をクリックして指せる': async (p) => {
    await p.check('#mode-local', { force: true });
    await p.click('#btn-start');
    assert.equal((await state(p)).mode3d, true);
    for (const c of ['f5', 'f6', 'd9', 'f8']) {
      const [x, y] = await p.evaluate(`__hexa.screen('${c}')`);
      await p.mouse.click(x, y);
    }
    assert.deepEqual((await state(p)).moves, ['f5f6', 'd9f8']);
  },
  キーボードだけで指せる: async (p) => {
    await p.check('#mode-local', { force: true });
    await p.click('#btn-start');
    await p.focus('#board');
    // 最初のカーソルはキング g1。上へ 3 → g4 のポーン → 選んで 1 マス前へ
    for (const k of ['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowUp', 'Enter'])
      await p.keyboard.press(k);
    assert.deepEqual((await state(p)).moves, ['g4g5']);
  },
  再読み込みしても続きから遊べる: async (p) => {
    await load(p, ['e4e6']);
    await p.reload();
    await p.click('#btn-resume');
    assert.deepEqual((await state(p)).moves, ['e4e6']);
  },
  '観戦モードはAI同士で進み、一時停止できる': async (p) => {
    await p.check('#mode-watch', { force: true });
    await p.check('#level-easy', { force: true });
    await p.click('#btn-start');
    await until('3手進む', async () => (await state(p)).moves.length >= 3);
    await p.click('#btn-pause');
    const n = (await state(p)).moves.length;
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal((await state(p)).moves.length, n);
  },
  昇格の選択ができる: async (p) => {
    const moves = promotionLine();
    await load(p, moves);
    const s = await state(p);
    const promo = s.legal.find((m) => m.endsWith('N'))!;
    const [, from, to] = promo.match(/^([a-l]\d+)([a-l]\d+)N$/)!;
    await click(p, from!);
    p.evaluate(`void __hexa.click('${to}')`);
    await p.waitForSelector('#dlg-promo[open]');
    if (shots) await p.screenshot({ path: `${shots}/promo.png` });
    await p.click('#promo-2');
    await until('昇格', async () => (await state(p)).moves.at(-1) === promo);
  },
  'ルール画面が開き、駒を切り替えられる': async (p) => {
    await p.click('#btn-rules');
    await p.check('#demo-2', { force: true });
    assert.match(await p.textContent('#demo-text'), /jumps over/);
    if (shots) await p.screenshot({ path: `${shots}/rules.png` });
    await p.click('#rules-close');
  },
  '英語で始まり、対局を保ったまま日本語に切り替わり、選択を覚える': async (p) => {
    const lang = () => p.evaluate('document.documentElement.lang');
    assert.equal(await lang(), 'en');
    assert.equal(await p.title(), 'Hexa Chess');
    await p.check('#mode-local', { force: true });
    await p.click('#btn-lang');
    assert.equal(await p.textContent('#btn-start'), '対局をはじめる');
    assert(await p.isChecked('#mode-local'), '設定の選択が残る');
    await p.click('#btn-lang');
    await p.click('#btn-start');
    await click(p, 'e4');
    await click(p, 'e5');
    assert.equal(await p.textContent('#status'), 'Black to move');
    await p.click('#btn-lang');
    assert.equal(await p.textContent('#status'), '黒の番です');
    assert.deepEqual((await state(p)).moves, ['e4e5']);
    await p.click('#btn-rules');
    assert.match(await p.textContent('#rules-body'), /アンパッサン/);
    await p.click('#rules-close');
    await p.reload();
    assert.equal(await lang(), 'ja');
    // URL の指定は保存した選択より優先し、ボタンを押したら外れる
    await p.goto(`${url}?lang=en`);
    assert.equal(await lang(), 'en');
    await p.click('#btn-lang');
    assert.equal(await p.evaluate('location.search'), '');
    assert.equal(await lang(), 'ja');
  },
  '設定画面の盤は指で動かず、描画がヘッダーの下で切れない': async (p) => {
    await p.setViewportSize({ width: 380, height: 640 });
    // 画面の大きさを変えた直後は、まだ描き直していないことがある
    const rects = () =>
      p.evaluate(`['#stage', '#board canvas'].map((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [r.left, r.top, r.right, r.bottom].map(Math.round).join();
      })`);
    const same = async () => new Set(await rects()).size === 1;
    await until('設定画面の描画範囲', same, 3000);
    const f6 = () =>
      p.evaluate("JSON.stringify(['a1', 'f11', 'l6'].map((c) => __hexa.screen(c).map(Math.round)))");
    const before = await f6();
    await p.mouse.move(150, 90);
    await p.mouse.down();
    await p.mouse.move(280, 160, { steps: 4 });
    await p.mouse.up();
    await p.mouse.wheel(0, -500);
    assert.equal(await f6(), before);
    await p.click('#btn-start');
    await until('対局中の描画範囲', same, 3000);
    // 盤の奥の角が、手番の表示より下にある
    const [, y] = await p.evaluate("__hexa.screen('f11')");
    assert(y > (await p.evaluate("document.querySelector('#status').getBoundingClientRect().bottom")));
  },
  'ホーム画面のアプリとして、オフラインでも遊べる': async (p) => {
    const types: Record<string, string> = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.webmanifest': 'application/manifest+json',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
    };
    let down = false;
    // GitHub Pages と同じく /hexa-chess/ の下に置く
    const server = createServer((q, s) => {
      const path = new URL(q.url!, 'http://x').pathname.replace('/hexa-chess/', '') || 'index.html';
      try {
        if (down) throw new Error('停止中');
        const body = readFileSync(join('dist', path));
        s.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
      } catch {
        s.writeHead(down ? 503 : 404).end();
      }
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const home = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hexa-chess/`;
      // ローカルのサーバーへの通信だけ許す
      await p.unroute(/^https?:/);
      await p.route(/^https:/, (r: Page) => r.abort());
      await p.goto(home);
      await p.evaluate('navigator.serviceWorker.ready.then(() => {})');
      await until('有効化', () => p.evaluate('!!navigator.serviceWorker.controller'));
      down = true;
      await p.goto(`${home}?lang=ja`);
      assert.equal(await p.title(), 'ヘキサチェス', '障害中は保存した版を使う');
      await p.context().setOffline(true);
      await p.reload();
      await p.waitForFunction('window.__hexa');
      await p.click('#btn-start');
      await click(p, 'e4');
      await click(p, 'e5');
      await until('オフラインでのAIの返事', async () => (await state(p)).moves.length === 2);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  },
  'スマホの対局中は盤が幅いっぱいになり、ほかの操作はメニューにある': async (p) => {
    // iPhone のブラウザで、上下のバーを除いた大きさ
    await p.setViewportSize({ width: 380, height: 531 });
    await p.click('#btn-start');
    await click(p, 'e4');
    await click(p, 'e5');
    await until('AIの返事', async () => (await state(p)).moves.length === 2);
    assert(!(await p.isVisible('#btn-resign')), '投了はメニューの中');
    // メニューから選ぶと閉じて、すぐ盤に反映される
    await p.click('#btn-menu');
    await p.click('#btn-view');
    assert(!(await p.isVisible('#dlg-menu')));
    const width =
      "(() => { const r = document.querySelector('.board2d').getBoundingClientRect(); return Math.min(r.width, (r.height * 438) / 504); })()";
    assert((await p.evaluate(width)) > 360, '盤が画面の幅いっぱい');
    await p.click('#btn-undo');
    assert.equal((await state(p)).moves.length, 0);
    // 言語を変えてもメニューは開いたまま
    await p.click('#btn-menu');
    await p.click('#btn-lang');
    assert(await p.isVisible('#dlg-menu'));
    assert.equal(await p.textContent('#menu-title'), 'メニュー');
    // 画面を広げると、いつもの配置に戻る
    await p.setViewportSize({ width: 1200, height: 800 });
    await until('PCの配置', () => p.isVisible('#stage #btn-lang'));
    assert(!(await p.isVisible('#dlg-menu')) && !(await p.isVisible('#btn-menu')));
    assert(await p.isVisible('#play #btn-resign'));
    // スマホに戻し、メニューから新しい対局へ
    await p.setViewportSize({ width: 380, height: 531 });
    await p.click('#btn-menu');
    await p.click('#btn-new');
    await until('設定画面', () => p.isVisible('#btn-start'));
    assert(await p.isVisible('#stage #btn-lang'));
  },
  '長い対局でも棋譜が重ならず、最後の手が見える': async (p) => {
    const moves = longLine();
    // 手どうしが重ならず、最後の手が棋譜の枠の中に見えている(最後の手の背景は左に 6px 広い)
    const readable = () =>
      p.evaluate(`(() => {
        const list = document.querySelector('#moves');
        const box = list.getBoundingClientRect();
        const r = [...list.querySelectorAll('span')].filter((e) => e.textContent).map((e) => e.getBoundingClientRect());
        const apart = r.every((a, i) => !i || a.right <= r[i - 1].left + 1 || a.left >= r[i - 1].right - 7 || a.top >= r[i - 1].bottom - 1);
        const now = list.querySelector('.now').getBoundingClientRect();
        return r.length > 100 && apart && now.left >= box.left - 7 && now.right <= box.right + 1 && now.top >= box.top - 1 && now.bottom <= box.bottom + 1;
      })()`);
    await load(p, moves);
    await until('PC', readable, 3000);
    // 盤の下に出る縦長、メニューに出る低い画面、横向き
    for (const [width, height] of [
      [393, 852],
      [380, 531],
      [852, 393],
    ] as const) {
      await p.setViewportSize({ width, height });
      if (height === 531) await p.click('#btn-menu');
      await until(`${width}×${height}`, readable, 3000);
      if (height === 531) await p.click('#menu-close');
    }
  },
  '右端に時計の帯がある画面では、帯が操作欄と同じ白になる': async (p) => {
    const bg = () =>
      p.evaluate(
        `['body', '#panel'].map((s) => getComputedStyle(document.querySelector(s)).backgroundColor).join()`,
      );
    const white = 'rgb(243, 246, 241)';
    assert.equal(await bg(), `rgb(29, 106, 107),${white}`, 'ふつうの画面では変えない');
    const ctx = await browser.newContext({
      viewport: { width: 382, height: 678 },
      screen: { width: 466, height: 678 },
      hasTouch: true,
      isMobile: true,
    });
    const duo = await ctx.newPage();
    await duo.route(/^https?:/, (r: Page) => r.abort());
    await duo.goto(url);
    await duo.waitForFunction('window.__hexa');
    const seen = await duo.evaluate(`getComputedStyle(document.body).backgroundColor`);
    await ctx.close();
    assert.equal(seen, white);
  },
  'ダイアログを開いても、ボタンに枠線が出ない': async (p) => {
    // キーボードを使った後は枠線が出る条件になる。iPhone は指だけでもこの条件になる
    await p.keyboard.press('Tab');
    const ids = await p.evaluate("[...document.querySelectorAll('dialog')].map((d) => d.id)");
    assert.equal(ids.length, 5);
    for (const id of ids) {
      const seen = await p.evaluate(`(() => {
        const d = document.getElementById('${id}');
        d.showModal();
        const e = document.activeElement;
        const seen = [e.tagName, d.contains(e), getComputedStyle(e).outlineStyle].join();
        d.close();
        return seen;
      })()`);
      assert.equal(seen, 'H2,true,none', id);
    }
    // キーボードでは、次の Tab でボタンに進み、枠線も出る
    await p.click('#btn-rules');
    await p.keyboard.press('Tab');
    const next = '[document.activeElement.id, getComputedStyle(document.activeElement).outlineStyle].join()';
    assert.equal(await p.evaluate(next), 'rules-close,solid');
  },
  幅360pxでも横にはみ出さない: async (p) => {
    await p.setViewportSize({ width: 360, height: 700 });
    // 画面全体と、文言が入る部品の中の両方を見る
    const fits = () =>
      p.evaluate(`document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('button, .choices label')].every((e) => {
          const r = e.getBoundingClientRect();
          return !r.width || (r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth + 1);
        })`);
    for (const l of ['en', 'ja']) {
      await p.goto(`${url}?lang=${l}`);
      await until(`設定の横幅(${l})`, fits, 3000);
      await p.click('#btn-start');
      await until(`対局の横幅(${l})`, fits, 3000);
      await p.click('#btn-menu');
      await until(`メニューの横幅(${l})`, fits, 3000);
      await p.click('#btn-rules');
      await until(`ルールの横幅(${l})`, fits, 3000);
    }
    // 小さいスマホの横向き
    await p.setViewportSize({ width: 667, height: 375 });
    await p.goto(`${url}?lang=ja`);
    await p.click('#btn-start');
    await until('横向きの対局の横幅', fits, 3000);
  },
};

let failed = 0;
// 3D の描画は GPU のない環境では CPU を取り合う。全部を同時に開くと遅い CI で読み込みが時間切れになる
const PARALLEL = Number(process.env.E2E_PARALLEL ?? 2);
const queue = Object.entries(tests);
const worker = async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, run] = next;
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 }, reducedMotion: 'reduce' });
    const p = await ctx.newPage();
    const errors: string[] = [];
    p.on('pageerror', (e: Error) => errors.push(e.message));
    // 外部フォントには依存しない
    await p.route(/^https?:/, (r: Page) => r.abort());
    try {
      await p.goto(url);
      await p.waitForFunction('window.__hexa');
      await run(p);
      assert.deepEqual(errors, []);
      console.log(`✓ ${name}`);
    } catch (e) {
      failed++;
      console.log(`✗ ${name}\n  ${(e as Error).message.split('\n').slice(0, 6).join('\n  ')}`);
    }
    await ctx.close();
  }
};
await Promise.all(Array.from({ length: PARALLEL }, worker));
await browser.close();
process.exit(failed ? 1 : 0);
