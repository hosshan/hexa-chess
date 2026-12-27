/**
 * 仮想プレイヤー同士の自己対戦。ルールの破綻と先手・後手の有利不利を測る。
 *
 *   node scripts/arena.ts --rules glinski,mccooey --games 300 --nodes 3000
 *   node scripts/arena.ts --rules glinski --white balanced@8000 --black balanced@2000   # 強さの差
 *
 * 性格は毎局ランダムに組み合わせる(--white/--black で固定)。同じ --seed なら同じ結果になる。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { STYLES } from '../src/ai/players.ts';
import { Searcher } from '../src/ai/search.ts';
import { findMove, moveFrom, moveId, movePromo, Position, typeOf } from '../src/core/position.ts';
import { rng } from '../src/core/random.ts';
import { RULESETS } from '../src/core/rules.ts';

export interface GameLog {
  rules: string;
  seed: number;
  white: string;
  black: string;
  /** 白の得点 1 / 0.5 / 0 */
  score: number;
  reason: string;
  plies: number;
  branching: number;
  firstCapture: number;
  checks: number;
  promotions: number;
  /** 駒種ごとの着手回数 P,N,B,R,Q,K */
  use: number[];
  moves: string;
  /** [N,B,R,Q,P の枚数差(白−黒)] を数手ごとに採取 */
  samples: number[][];
}
interface Job {
  rules: string;
  seed: number;
  white: string;
  black: string;
  nodes: number;
  /** 序盤 10 手の選択の幅(センチポーン) */
  noise: number;
  /** 最初に固定で指す手順。空白区切り */
  open: string;
}

const MAX_PLIES = 400;

function playGame(job: Job, s: Searcher): GameLog {
  const rules = RULESETS[job.rules]!;
  const pos = Position.initial(rules);
  const random = rng(job.seed);
  s.clear();
  const side = [job.white, job.black].map((d) => {
    const [style, nodes] = d.split('@');
    return { weights: STYLES[style!]!, nodes: Number(nodes ?? job.nodes) };
  });
  const log: GameLog = {
    rules: job.rules,
    seed: job.seed,
    white: job.white,
    black: job.black,
    score: 0.5,
    reason: 'maxplies',
    plies: 0,
    branching: 0,
    firstCapture: 0,
    checks: 0,
    promotions: 0,
    use: [0, 0, 0, 0, 0, 0],
    moves: '',
    samples: [],
  };
  const ids: string[] = [];
  for (const id of job.open.split(' ').filter(Boolean)) {
    const m = findMove(pos, id);
    if (m === undefined) throw new Error(`--open の ${id} は指せません`);
    ids.push(id);
    pos.make(m);
  }
  let branch = 0;
  while (pos.ply < MAX_PLIES) {
    const legal = pos.legal();
    const o = pos.outcome(legal);
    if (o.over) {
      log.reason = o.reason;
      log.score = o.winner === null ? 0.5 : o.winner === 0 ? 1 : 0;
      break;
    }
    if (o.check) log.checks++;
    branch += legal.length;
    if (pos.ply >= 16 && pos.ply % 8 === 0) {
      const n = [0, 0, 0, 0, 0, 0, 0];
      for (const p of pos.board) if (p) n[p & 7]! += p >> 3 ? -1 : 1;
      log.samples.push([n[2]!, n[3]!, n[4]!, n[5]!, n[1]!]);
    }
    const me = side[pos.turn]!;
    // 序盤だけ選択の幅を広げて対局を散らす。両者に同じ条件なので先手有利の測定は歪まない
    const margin = pos.ply < 10 ? job.noise : pos.ply < 20 ? Math.min(15, job.noise) : 4;
    const { move } = s.search(pos, { depth: 12, nodes: me.nodes, weights: me.weights, margin, random });
    log.use[typeOf(pos.board[moveFrom(move)]!) - 1]!++;
    if (movePromo(move)) log.promotions++;
    ids.push(moveId(move));
    pos.make(move);
    if (!log.firstCapture && pos.undo.at(-1)!.captured) log.firstCapture = pos.ply;
  }
  log.plies = pos.ply;
  log.branching = branch / Math.max(1, pos.ply);
  log.moves = ids.join(' ');
  return log;
}

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;

export function summarize(logs: GameLog[]) {
  const n = logs.length;
  const s = logs.map((l) => l.score);
  const m = mean(s);
  const se = Math.sqrt(mean(s.map((x) => (x - m) ** 2)) / n);
  const reasons: Record<string, number> = {};
  for (const l of logs) reasons[l.reason] = (reasons[l.reason] ?? 0) + 1;
  const use = [0, 1, 2, 3, 4, 5].map((i) => mean(logs.map((l) => l.use[i]! / l.plies)));
  return {
    games: n,
    whiteScore: pct(m),
    ci95: `±${(196 * se).toFixed(1)}pt`,
    white: pct(s.filter((x) => x === 1).length / n),
    draw: pct(s.filter((x) => x === 0.5).length / n),
    black: pct(s.filter((x) => x === 0).length / n),
    medianPlies: median(logs.map((l) => l.plies)),
    maxPlies: Math.max(...logs.map((l) => l.plies)),
    branching: mean(logs.map((l) => l.branching)).toFixed(1),
    firstCapture: median(logs.map((l) => l.firstCapture)),
    checksPerGame: mean(logs.map((l) => l.checks)).toFixed(1),
    promotionsPerGame: mean(logs.map((l) => l.promotions)).toFixed(2),
    reasons,
    use: Object.fromEntries([...'PNBRQK'].map((k, i) => [k, pct(use[i]!)])),
    byFirstMove: Object.fromEntries(
      [...Map.groupBy(logs, (l) => l.moves.split(' ')[0]!)]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([m, g]) => {
          const x = g.map((l) => l.score);
          const avg = mean(x);
          const e = Math.sqrt(mean(x.map((v) => (v - avg) ** 2)) / x.length);
          return [m, `${pct(avg)} ±${(196 * e).toFixed(1)} (${x.length}局)`];
        }),
    ),
    uniqueGames: new Set(logs.map((l) => l.moves)).size,
  };
}

/** 駒の枚数差 → 勝敗のロジスティック回帰。ポーン=1 に正規化した駒の価値を返す。 */
export function pieceValues(logs: GameLog[]) {
  const X: number[][] = [];
  const y: number[] = [];
  for (const l of logs)
    for (const x of l.samples) {
      X.push(x);
      y.push(l.score);
    }
  const w = [1, 1, 1.5, 3, 0.4];
  for (let it = 0; it < 600; it++) {
    const g = [0, 0, 0, 0, 0];
    for (let i = 0; i < X.length; i++) {
      const x = X[i]!;
      let z = 0;
      for (let k = 0; k < 5; k++) z += w[k]! * x[k]!;
      const e = 1 / (1 + Math.exp(-z)) - y[i]!;
      for (let k = 0; k < 5; k++) g[k]! += e * x[k]!;
    }
    for (let k = 0; k < 5; k++) w[k]! -= (2 * g[k]!) / X.length;
  }
  return Object.fromEntries(['N', 'B', 'R', 'Q', 'P'].map((k, i) => [k, +(w[i]! / w[4]!).toFixed(2)]));
}

async function main() {
  const { values: a } = parseArgs({
    options: {
      rules: { type: 'string', default: 'glinski' },
      games: { type: 'string', default: '100' },
      nodes: { type: 'string', default: '3000' },
      noise: { type: 'string', default: '45' },
      /** 初手の候補をカンマ区切りで。--games はそれぞれの局数になる */
      open: { type: 'string', default: '' },
      seed: { type: 'string', default: '1' },
      white: { type: 'string' },
      black: { type: 'string' },
      workers: { type: 'string', default: String(availableParallelism()) },
      out: { type: 'string' },
      csv: { type: 'boolean', default: false },
    },
  });
  const styles = ['balanced', 'attacker', 'guardian', 'pusher'];
  const jobs: Job[] = [];
  const rand = rng(Number(a.seed));
  const pick = () => styles[Math.floor(rand() * styles.length)]!;
  const opens = a.open.split(',');
  for (const rules of a.rules.split(','))
    for (let i = 0; i < Number(a.games) * opens.length; i++)
      jobs.push({
        open: opens[i % opens.length]!,
        rules,
        seed: Math.floor(rand() * 2 ** 31),
        white: a.white ?? pick(),
        black: a.black ?? pick(),
        nodes: Number(a.nodes),
        noise: Number(a.noise),
      });
  const logs: GameLog[] = [];
  const queue = [...jobs];
  await Promise.all(
    Array.from(
      { length: Number(a.workers) },
      () =>
        new Promise<void>((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), { workerData: 'arena' });
          const next = () => {
            const j = queue.shift();
            if (j) w.postMessage(j);
            else w.terminate().then(() => resolve());
          };
          w.on('message', (l: GameLog) => {
            logs.push(l);
            next();
          });
          w.on('error', reject);
          next();
        }),
    ),
  );
  logs.sort((x, y) => x.seed - y.seed);
  for (const rules of a.rules.split(',')) {
    const mine = logs.filter((l) => l.rules === rules);
    const report = {
      rules,
      nodes: a.nodes,
      noise: a.noise,
      players: a.white || a.black ? `${a.white ?? 'mix'} vs ${a.black ?? 'mix'}` : 'mix',
      seed: a.seed,
      ...summarize(mine),
      values: pieceValues(mine),
    };
    console.log(JSON.stringify(report, null, 1));
    if (a.out) {
      mkdirSync(a.out, { recursive: true });
      writeFileSync(`${a.out}/${rules}.summary.json`, `${JSON.stringify(report, null, 2)}\n`);
      // 棋譜つきの全対局は大きいので --csv を付けたときだけ残す(seed から再現できる)
      if (a.csv)
        writeFileSync(
          `${a.out}/${rules}.games.csv`,
          `seed,white,black,score,reason,plies,moves\n${mine
            .map((l) => [l.seed, l.white, l.black, l.score, l.reason, l.plies, l.moves].join(','))
            .join('\n')}\n`,
        );
    }
  }
}

if (isMainThread) await main();
else if (workerData === 'arena') {
  const s = new Searcher();
  parentPort!.on('message', (j: Job) => parentPort!.postMessage(playGame(j, s)));
}
