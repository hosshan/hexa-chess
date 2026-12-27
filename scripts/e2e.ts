/**
 * ビルド済み dist/index.html を実ブラウザで操作する確認。先に npm run build が必要。
 *   node scripts/e2e.ts [スクリーンショットの出力先]
 * Playwright はグローバルに入っているものを使う(CI では npm i --no-save playwright で入れる)。
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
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
      await p.click('#btn-rules');
      await until(`ルールの横幅(${l})`, fits, 3000);
    }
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
