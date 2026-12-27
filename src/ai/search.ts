import {
  type Color,
  FLAG_EP,
  type Move,
  moveFlag,
  moveFrom,
  movePromo,
  moveTo,
  PAWN,
  type Position,
} from '../core/position.ts';
import { BALANCED, evaluate, VALUE, type Weights } from './evaluate.ts';

export const MATE = 30000;
const INF = 32000;
const MAX_PLY = 64;

export interface SearchLimits {
  depth: number;
  nodes?: number;
  ms?: number;
}
export interface SearchOptions extends SearchLimits {
  weights?: Weights;
  /** 最善手との差がこの値(センチポーン)以内の手からランダムに選ぶ */
  margin?: number;
  random?: () => number;
}
export interface SearchResult {
  move: Move;
  score: number;
  depth: number;
  nodes: number;
}

const BITS = 18;
const SIZE = 1 << BITS;

class Stop extends Error {}

/** 反復深化 + αβ(PVS) + 置換表 + 静止探索。ブラウザの Worker でも Node でも動く。 */
export class Searcher {
  private keyLo = new Int32Array(SIZE);
  private keyHi = new Int32Array(SIZE);
  private ttMove = new Int32Array(SIZE);
  private ttScore = new Int16Array(SIZE);
  /** depth<<2 | bound (1=exact,2=lower,3=upper) */
  private ttInfo = new Int16Array(SIZE);
  private killers = new Int32Array(MAX_PLY * 2);
  private history = new Int32Array(16 * 128);
  private nodes = 0;
  private maxNodes = 0;
  private deadline = 0;
  private w: Weights = BALANCED;
  private pos!: Position;

  clear() {
    this.keyLo.fill(0);
    this.keyHi.fill(0);
    this.ttInfo.fill(0);
    this.history.fill(0);
  }

  search(pos: Position, o: SearchOptions): SearchResult {
    this.pos = pos;
    this.w = o.weights ?? BALANCED;
    this.nodes = 0;
    this.maxNodes = o.nodes ?? Number.POSITIVE_INFINITY;
    this.deadline = o.ms ? performance.now() + o.ms : 0;
    this.killers.fill(0);
    for (let i = 0; i < this.history.length; i++) this.history[i]! >>= 2;
    const random = o.random ?? Math.random;
    const margin = o.margin ?? 0;
    let root = pos.legal().map((move) => ({ move, score: -INF }));
    if (!root.length) throw new Error('no legal moves');
    let done = 0;
    const plies = pos.undo.length;
    try {
      for (let d = 1; d <= o.depth; d++) {
        const next: typeof root = [];
        let best = -INF;
        for (const { move } of root) {
          const alpha = Math.max(-INF, best - margin - 1);
          pos.make(move);
          let score: number;
          if (best > -INF && margin === 0) {
            score = -this.negamax(d - 1, -best - 1, -best, 1, true);
            if (score > best) score = -this.negamax(d - 1, -INF, -best, 1, true);
          } else score = -this.negamax(d - 1, -INF, -alpha, 1, true);
          pos.unmake();
          next.push({ move, score });
          if (score > best) best = score;
        }
        next.sort((a, b) => b.score - a.score);
        root = next;
        done = d;
        if (Math.abs(best) > MATE - 200) break;
        // 残り時間で次の深さが終わる見込みが薄ければ打ち切る
        if (this.deadline && performance.now() > this.deadline - (o.ms ?? 0) * 0.55) break;
        if (this.nodes > this.maxNodes * 0.6) break;
      }
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      while (pos.undo.length > plies) pos.undo.at(-1)!.move === -1 ? pos.unmakeNull() : pos.unmake();
    }
    const top = root[0]!;
    const pool = root.filter((r) => r.score >= top.score - margin);
    const pick = margin && Math.abs(top.score) < MATE - 200 ? pool[Math.floor(random() * pool.length)]! : top;
    return { move: pick.move, score: pick.score, depth: done, nodes: this.nodes };
  }

  private tick() {
    // 深さ 1 の途中では止まらない(必ず手を返すため nodes の下限を置く)
    if (++this.nodes > this.maxNodes && this.nodes > 2000) throw new Stop();
    if (this.deadline && (this.nodes & 1023) === 0 && performance.now() > this.deadline) throw new Stop();
  }

  private negamax(depth: number, alphaIn: number, betaIn: number, ply: number, canNull: boolean): number {
    let alpha = alphaIn;
    let beta = betaIn;
    const pos = this.pos;
    if (pos.half >= 100 || (pos.half >= 4 && pos.repetitions() >= 2)) return 0;
    const us = pos.turn;
    const check = pos.inCheck();
    let d = depth;
    if (check && ply < 40) d++;
    if (d <= 0) return this.quiesce(alpha, beta, ply);
    this.tick();
    if (ply >= MAX_PLY - 1) return evaluate(pos, this.w);
    alpha = Math.max(alpha, -MATE + ply);
    beta = Math.min(beta, MATE - ply - 1);
    if (alpha >= beta) return alpha;

    const slot = pos.lo & (SIZE - 1);
    let hash = 0;
    if (this.keyLo[slot] === pos.lo && this.keyHi[slot] === pos.hi && this.ttInfo[slot]) {
      hash = this.ttMove[slot]!;
      const info = this.ttInfo[slot]!;
      if (info >> 2 >= d && beta - alpha === 1) {
        let s = this.ttScore[slot]!;
        if (s > MATE - 200) s -= ply;
        else if (s < -MATE + 200) s += ply;
        const b = info & 3;
        if (b === 1 || (b === 2 && s >= beta) || (b === 3 && s <= alpha)) return s;
      }
    }

    if (
      canNull &&
      !check &&
      d >= 3 &&
      beta - alpha === 1 &&
      this.hasPieces(us) &&
      evaluate(pos, this.w) >= beta
    ) {
      pos.makeNull();
      const s = -this.negamax(d - 3, -beta, -beta + 1, ply + 1, false);
      pos.unmakeNull();
      if (s >= beta) return beta;
    }

    const moves = this.ordered(pos.pseudo([]), hash, ply);
    let best = -INF;
    let bestMove = 0;
    let legal = 0;
    const alpha0 = alpha;
    for (const m of moves) {
      const quiet = !pos.board[moveTo(m)] && !movePromo(m) && moveFlag(m) !== FLAG_EP;
      const hist = (pos.board[moveFrom(m)]! << 7) | moveTo(m);
      pos.make(m);
      if (pos.inCheck(us)) {
        pos.unmake();
        continue;
      }
      legal++;
      let s: number;
      if (legal === 1) s = -this.negamax(d - 1, -beta, -alpha, ply + 1, true);
      else {
        const r = quiet && !check && d >= 3 && legal > 6 ? (legal > 20 ? 2 : 1) : 0;
        s = -this.negamax(d - 1 - r, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && (r || s < beta)) s = -this.negamax(d - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (s > best) {
        best = s;
        bestMove = m;
      }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (quiet) {
          if (this.killers[ply * 2] !== m) {
            this.killers[ply * 2 + 1] = this.killers[ply * 2]!;
            this.killers[ply * 2] = m;
          }
          this.history[hist]! += d * d;
        }
        break;
      }
    }
    if (!legal) return check ? -MATE + ply : 0;
    let store = best;
    if (store > MATE - 200) store += ply;
    else if (store < -MATE + 200) store -= ply;
    this.keyLo[slot] = pos.lo;
    this.keyHi[slot] = pos.hi;
    this.ttMove[slot] = bestMove;
    this.ttScore[slot] = store;
    this.ttInfo[slot] = (d << 2) | (best >= beta ? 2 : best > alpha0 ? 1 : 3);
    return best;
  }

  private quiesce(alphaIn: number, beta: number, ply: number): number {
    this.tick();
    const pos = this.pos;
    const stand = evaluate(pos, this.w);
    if (stand >= beta || ply >= MAX_PLY - 1) return stand;
    let alpha = Math.max(alphaIn, stand);
    let best = stand;
    const us = pos.turn;
    for (const m of this.ordered(pos.pseudo([], true), 0, ply)) {
      const gain = VALUE[pos.board[moveTo(m)]! & 7]! + (movePromo(m) ? 900 : 0);
      if (stand + gain + 200 < alpha) continue;
      // 守られている安い駒を高い駒で取る手は読まない(六角盤は利きが多く、これがないと爆発する)
      if (
        VALUE[pos.board[moveFrom(m)]! & 7]! > gain + 50 &&
        !movePromo(m) &&
        moveFlag(m) !== FLAG_EP &&
        pos.attacked(moveTo(m), (us ^ 1) as Color)
      )
        continue;
      pos.make(m);
      if (pos.inCheck(us)) {
        pos.unmake();
        continue;
      }
      const s = -this.quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return best;
  }

  private hasPieces(side: Color) {
    for (const p of this.pos.board)
      if (p && p >> 3 === side && (p & 7) !== PAWN && (p & 7) !== 6) return true;
    return false;
  }

  private ordered(moves: Move[], hash: Move, ply: number): Move[] {
    const b = this.pos.board;
    const k1 = this.killers[ply * 2];
    const k2 = this.killers[ply * 2 + 1];
    const n = moves.length;
    const key = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const m = moves[i]!;
      const from = b[moveFrom(m)]!;
      const cap = b[moveTo(m)]!;
      let s: number;
      if (m === hash) s = 1e9;
      else if (cap) s = 1e7 + VALUE[cap & 7]! * 16 - VALUE[from & 7]!;
      else if (movePromo(m)) s = 1e7 + VALUE[movePromo(m)]!;
      else if (m === k1) s = 9e6;
      else if (m === k2) s = 8e6;
      else s = Math.min(this.history[(from << 7) | moveTo(m)]!, 7e6);
      // 下位ビットに添字を埋めて数値ソートだけで済ませる
      key[i] = -(s * 256 + (255 - (i & 255)));
    }
    if (n > 255) return moves;
    key.sort();
    const out = new Array<Move>(n);
    for (let i = 0; i < n; i++) out[i] = moves[255 - (-key[i]! % 256)]!;
    return out;
  }
}
