/**
 * 終盤の完全解析(後退解析)。「この戦力差で本当に詰ませられるか」を総当たりで確かめる。
 *
 *   node scripts/endgame.ts            # 既定の組を並列実行
 *   node scripts/endgame.ts R          # キング+ルーク 対 キング
 *   node scripts/endgame.ts NN BB
 *
 * ポーンがいなければ盤は 12 通りの回転・鏡映で不変なので、黒キングの位置を 1/12 に絞る。
 */
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cellAt, CELL_COUNT as N, Q, R } from '../src/core/board.ts';
import { compile } from '../src/core/position.ts';
import { GLINSKI } from '../src/core/rules.ts';

const c = compile(GLINSKI);
const list = (t: Int8Array[]) =>
  Array.from({ length: N }, (_, s) => Int8Array.from(t.map((x) => x[s]!).filter((x) => x >= 0)));
const kingTo = list(c.king);
const knightTo = list(c.knight);

/** 12 個の対称変換(セル番号の置換) */
const syms: Int8Array[] = [];
for (const flip of [false, true])
  for (let k = 0; k < 6; k++)
    syms.push(
      Int8Array.from({ length: N }, (_, s) => {
        let [q, r] = [Q[s]!, R[s]!];
        for (let i = 0; i < k; i++) [q, r] = [-r, q + r];
        if (flip) [q, r] = [r, q];
        return cellAt(q, r);
      }),
    );
const domain: number[] = [];
const canonSym = new Int8Array(N);
const canonIdx = new Int8Array(N);
for (let s = 0; s < N; s++) {
  let best = 0;
  for (let k = 1; k < 12; k++) if (syms[k]![s]! < syms[best]![s]!) best = k;
  const rep = syms[best]![s]!;
  if (!domain.includes(rep)) domain.push(rep);
  canonSym[s] = best;
  canonIdx[s] = domain.indexOf(rep);
}

function solve(set: string) {
  const [pa, pb] = [set[0]!, set[1]]; // 白の駒 1〜2 枚
  const NB = pb ? N : 1;
  const D = domain.length;
  const idx = (d: number, wk: number, a: number, b: number) => ((d * N + wk) * N + a) * NB + b;
  const size = D * N * N * NB;
  /** 0 = 未解決/引き分け, n = あと n-1 手(片側1手単位)で白の勝ち */
  const W = new Uint8Array(size);
  const B = new Uint8Array(size);
  const bad = new Uint8Array(size); // 1: ありえない配置, 2: 黒が王手されている
  const rays = { R: c.rook, B: c.bishop, Q: c.queen } as Record<string, Int8Array[]>;

  const hits = (p: string, from: number, target: number, o1: number, o2: number) => {
    if (p === 'N') return knightTo[from]!.includes(target);
    for (const t of rays[p]!) {
      let s = t[from]!;
      while (s >= 0) {
        if (s === target) return true;
        if (s === o1 || s === o2) break;
        s = t[s]!;
      }
    }
    return false;
  };
  const near = (x: number, y: number) => x === y || kingTo[x]!.includes(y);

  for (let d = 0; d < D; d++)
    for (let wk = 0; wk < N; wk++)
      for (let a = 0; a < N; a++)
        for (let b = 0; b < NB; b++) {
          const bk = domain[d]!;
          const i = idx(d, wk, a, b);
          const b2 = pb ? b : -1;
          if (near(bk, wk) || a === wk || a === bk || b2 === wk || b2 === bk || a === b2) bad[i] = 1;
          else if (hits(pa, a, bk, wk, b2) || (pb && hits(pb, b, bk, wk, a))) bad[i] = 2;
        }

  /** 黒キングが to へ動いた後の状態番号を正規化して返す */
  const after = (to: number, wk: number, a: number, b: number) => {
    const s = syms[canonSym[to]!]!;
    return idx(canonIdx[to]!, s[wk]!, s[a]!, pb ? s[b]! : 0);
  };
  let mates = 0;
  let stalemates = 0;
  /** 黒番の評価。全ての合法手が白勝ちに落ちるなら最長手数+1、そうでなければ 0 */
  const blackLoses = (bk: number, wk: number, a: number, b: number, inCheck: boolean, first: boolean) => {
    let worst = 0;
    let legal = 0;
    for (const to of kingTo[bk]!) {
      if (near(to, wk)) continue;
      // 駒を取れるなら(守られていなければ)引き分け以上
      if (to === a || (pb && to === b)) {
        const other = to === a ? (pb ? b : -1) : a;
        const op = to === a ? pb : pa;
        if (op && other >= 0 && hits(op, other, to, wk, -1)) continue;
        return 0;
      }
      const n = after(to, wk, a, b);
      if (bad[n] === 2) continue; // 自分から王手に入る
      legal++;
      if (first) return 0;
      const v = W[n]!;
      if (!v) return 0;
      if (v > worst) worst = v;
    }
    if (!legal) {
      if (first) inCheck ? mates++ : stalemates++;
      return inCheck ? 1 : 0;
    }
    return worst + 1;
  };
  const each = (f: (i: number, bk: number, wk: number, a: number, b: number) => void) => {
    let i = 0;
    for (let d = 0; d < D; d++)
      for (let wk = 0; wk < N; wk++)
        for (let a = 0; a < N; a++)
          for (let b = 0; b < NB; b++, i++) if (bad[i] !== 1) f(i, domain[d]!, wk, a, b);
  };
  each((i, bk, wk, a, b) => {
    B[i] = blackLoses(bk, wk, a, b, bad[i] === 2, true);
  });

  const slideWins = (
    p: string,
    from: number,
    o1: number,
    o2: number,
    o3: number,
    get: (to: number) => number,
    n: number,
  ) => {
    if (p === 'N') {
      for (const to of knightTo[from]!)
        if (to !== o1 && to !== o2 && to !== o3 && B[get(to)] === n) return true;
      return false;
    }
    for (const t of rays[p]!) {
      let to = t[from]!;
      while (to >= 0 && to !== o1 && to !== o2 && to !== o3) {
        if (B[get(to)] === n) return true;
        to = t[to]!;
      }
    }
    return false;
  };

  let longest = 0;
  for (let n = 1; n < 250; n += 2) {
    let changed = 0;
    each((i, bk, wk, a, b) => {
      if (W[i] || bad[i]) return;
      const d = canonIdx[bk]!;
      const b2 = pb ? b : -1;
      let win = slideWins(pa, a, wk, bk, b2, (to) => idx(d, wk, to, b), n);
      if (!win && pb) win = slideWins(pb, b, wk, bk, a, (to) => idx(d, wk, a, to), n);
      if (!win)
        for (const to of kingTo[wk]!)
          if (to !== a && to !== b2 && !near(to, bk) && B[idx(d, to, a, b)] === n) {
            win = true;
            break;
          }
      if (win) {
        W[i] = n + 1;
        changed++;
      }
    });
    if (!changed) break;
    longest = n;
    each((i, bk, wk, a, b) => {
      if (!B[i]) B[i] = blackLoses(bk, wk, a, b, bad[i] === 2, false) && n + 2;
    });
  }
  let total = 0;
  let won = 0;
  each((i) => {
    if (bad[i]) return;
    total++;
    if (W[i]) won++;
  });
  return {
    pieces: `K+${[...set].join('+')} vs K`,
    matePositions: mates,
    stalematePositions: stalemates,
    whiteToMoveWins: `${((100 * won) / total).toFixed(1)}%`,
    longestMateInMoves: longest ? Math.ceil(longest / 2) : null,
  };
}

const args = process.argv.slice(2);
if (args.length === 1) console.log(JSON.stringify(solve(args[0]!)));
else {
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    (args.length ? args : ['Q', 'R', 'B', 'N', 'BB', 'BN', 'NN']).map(
      (s) =>
        new Promise<void>((res, rej) =>
          execFile(process.execPath, [self, s], (e, out) => {
            if (e) return rej(e);
            process.stdout.write(out);
            res();
          }),
        ),
    ),
  );
}
