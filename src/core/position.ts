import { CELL_COUNT, cellName, FILES, mirrorCell, parseCell, Q, step, type Vec } from './board.ts';
import type { PieceLetter, RuleSet } from './rules.ts';

export const WHITE = 0;
export const BLACK = 1;
export type Color = 0 | 1;

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;
export type PieceType = 1 | 2 | 3 | 4 | 5 | 6;

/** 駒コード = 種類 | (黒なら 8)。0 は空き。 */
export const typeOf = (p: number) => (p & 7) as PieceType;
export const colorOf = (p: number) => (p >> 3) as Color;
export const LETTERS = ' PNBRQK';
export const PROMOTIONS: PieceType[] = [QUEEN, ROOK, BISHOP, KNIGHT];

/** 手 = from | to<<7 | promotion<<14 | flag<<17 */
export type Move = number;
export const FLAG_DOUBLE = 1;
export const FLAG_EP = 2;
export const moveFrom = (m: Move) => m & 127;
export const moveTo = (m: Move) => (m >> 7) & 127;
export const movePromo = (m: Move) => ((m >> 14) & 7) as PieceType | 0;
export const moveFlag = (m: Move) => m >> 17;
const mk = (from: number, to: number, promo = 0, flag = 0): Move =>
  from | (to << 7) | (promo << 14) | (flag << 17);

type Table = Int8Array[];
const table = (dirs: readonly Vec[]): Table =>
  dirs.map((v) => Int8Array.from({ length: CELL_COUNT }, (_, c) => step(c, v)));

export interface CompiledRules {
  rules: RuleSet;
  rook: Table;
  bishop: Table;
  queen: Table;
  king: Table;
  knight: Table;
  /** [color] → 前方のマス */
  fwd: [Int8Array, Int8Array];
  pawnCap: [Table, Table];
  /** pawnCap の逆向き(攻撃されているかの逆引き用) */
  pawnCapRev: [Table, Table];
  promo: [Uint8Array, Uint8Array];
  canDouble: [Uint8Array, Uint8Array];
}

/** 白の方向を上下反転して黒の方向にする */
const flip = ([q, r]: Vec): Vec => [q, -r - q];
const neg = ([q, r]: Vec): Vec => [-q, -r];

const cache = new Map<RuleSet, CompiledRules>();
export function compile(rules: RuleSet): CompiledRules {
  let c = cache.get(rules);
  if (c) return c;
  const fwd: [Int8Array, Int8Array] = [table([[0, 1]])[0]!, table([[0, -1]])[0]!];
  const wc = rules.pawnCaptures;
  const bc = wc.map(flip);
  const starts = rules.setup.P.map(parseCell);
  const canDouble: [Uint8Array, Uint8Array] = [new Uint8Array(CELL_COUNT), new Uint8Array(CELL_COUNT)];
  if (rules.doubleStep === 'start') {
    for (const s of starts) {
      if (rules.noDoubleStepFiles.includes(FILES[Q[s]! + 5]!)) continue;
      canDouble[0][s] = 1;
      canDouble[1][mirrorCell(s)] = 1;
    }
  }
  c = {
    rules,
    rook: table(rules.rookDirs),
    bishop: table(rules.bishopDirs),
    queen: table([...rules.rookDirs, ...rules.bishopDirs]),
    king: table(rules.kingDirs),
    knight: table(rules.knightJumps),
    fwd,
    pawnCap: [table(wc), table(bc)],
    pawnCapRev: [table(wc.map(neg)), table(bc.map(neg))],
    promo: [Uint8Array.from(fwd[0], (x) => +(x < 0)), Uint8Array.from(fwd[1], (x) => +(x < 0))],
    canDouble,
  };
  cache.set(rules, c);
  return c;
}

// --- Zobrist ハッシュ(決定的な乱数で初期化) ---
let seed = 0x9e3779b9;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return t ^ (t >>> 14);
};
const ZLO = Int32Array.from({ length: 16 * CELL_COUNT }, rnd);
const ZHI = Int32Array.from({ length: 16 * CELL_COUNT }, rnd);
const EPLO = Int32Array.from({ length: CELL_COUNT }, rnd);
const EPHI = Int32Array.from({ length: CELL_COUNT }, rnd);
const SIDELO = rnd();
const SIDEHI = rnd();

interface Undo {
  move: Move;
  captured: number;
  ep: number;
  half: number;
  lo: number;
  hi: number;
}

export type Outcome =
  | { over: false; check: boolean }
  | { over: true; winner: Color; reason: 'checkmate' }
  | { over: true; winner: null; reason: 'stalemate' | 'threefold' | 'fifty' | 'material' };

export class Position {
  readonly c: CompiledRules;
  readonly board = new Int8Array(CELL_COUNT);
  turn: Color = WHITE;
  /** アンパッサンで取れるマス。なければ -1 */
  ep = -1;
  /** 最後のポーン移動・駒取りからの手数(片側 1 手 = 1) */
  half = 0;
  ply = 0;
  kings: [number, number] = [-1, -1];
  lo = 0;
  hi = 0;
  readonly undo: Undo[] = [];

  constructor(rules: RuleSet) {
    this.c = compile(rules);
  }

  static initial(rules: RuleSet): Position {
    const p = new Position(rules);
    for (const [letter, cells] of Object.entries(rules.setup) as [PieceLetter, string[]][]) {
      const t = LETTERS.indexOf(letter);
      for (const name of cells) {
        const cell = parseCell(name);
        if (cell < 0) throw new Error(`bad cell ${name}`);
        p.put(cell, t);
        p.put(mirrorCell(cell), t | 8);
      }
    }
    return p;
  }

  put(cell: number, piece: number) {
    const old = this.board[cell]!;
    if (old) this.xor(old, cell);
    this.board[cell] = piece;
    if (piece) {
      this.xor(piece, cell);
      if (typeOf(piece) === KING) this.kings[colorOf(piece)] = cell;
    }
  }

  private xor(piece: number, cell: number) {
    this.lo ^= ZLO[piece * CELL_COUNT + cell]!;
    this.hi ^= ZHI[piece * CELL_COUNT + cell]!;
  }

  setTurn(t: Color) {
    if (t !== this.turn) {
      this.turn = t;
      this.lo ^= SIDELO;
      this.hi ^= SIDEHI;
    }
  }

  attacked(cell: number, by: Color): boolean {
    const b = this.board;
    const c = this.c;
    const side = by << 3;
    for (const t of c.knight) {
      const s = t[cell]!;
      if (s >= 0 && b[s] === (side | KNIGHT)) return true;
    }
    for (const t of c.king) {
      const s = t[cell]!;
      if (s >= 0 && b[s] === (side | KING)) return true;
    }
    for (const t of c.pawnCapRev[by]) {
      const s = t[cell]!;
      if (s >= 0 && b[s] === (side | PAWN)) return true;
    }
    for (const t of c.rook) {
      let s = t[cell]!;
      while (s >= 0 && !b[s]) s = t[s]!;
      if (s >= 0 && (b[s] === (side | ROOK) || b[s] === (side | QUEEN))) return true;
    }
    for (const t of c.bishop) {
      let s = t[cell]!;
      while (s >= 0 && !b[s]) s = t[s]!;
      if (s >= 0 && (b[s] === (side | BISHOP) || b[s] === (side | QUEEN))) return true;
    }
    return false;
  }

  inCheck(color: Color = this.turn) {
    return this.attacked(this.kings[color], (color ^ 1) as Color);
  }

  /** 自玉の安全を確認していない手を out に積む */
  pseudo(out: Move[], capturesOnly = false): Move[] {
    const b = this.board;
    const us = this.turn;
    for (let from = 0; from < CELL_COUNT; from++) {
      const p = b[from]!;
      if (!p || p >> 3 !== us) continue;
      switch (p & 7) {
        case PAWN:
          this.pawnMoves(from, out, capturesOnly);
          break;
        case KNIGHT:
          this.jumps(from, this.c.knight, out, capturesOnly);
          break;
        case KING:
          this.jumps(from, this.c.king, out, capturesOnly);
          break;
        case BISHOP:
          this.slides(from, this.c.bishop, out, capturesOnly);
          break;
        case ROOK:
          this.slides(from, this.c.rook, out, capturesOnly);
          break;
        default:
          this.slides(from, this.c.queen, out, capturesOnly);
      }
    }
    return out;
  }

  private jumps(from: number, tables: Table, out: Move[], caps: boolean) {
    for (const t of tables) {
      const to = t[from]!;
      if (to < 0) continue;
      const x = this.board[to]!;
      if (x ? x >> 3 !== this.turn : !caps) out.push(mk(from, to));
    }
  }

  private slides(from: number, tables: Table, out: Move[], caps: boolean) {
    const b = this.board;
    for (const t of tables) {
      let to = t[from]!;
      while (to >= 0) {
        const x = b[to]!;
        if (x) {
          if (x >> 3 !== this.turn) out.push(mk(from, to));
          break;
        }
        if (!caps) out.push(mk(from, to));
        to = t[to]!;
      }
    }
  }

  private pawnMoves(from: number, out: Move[], caps: boolean) {
    const us = this.turn;
    const b = this.board;
    const c = this.c;
    const push = (to: number) => {
      if (c.promo[us][to]) for (const pr of PROMOTIONS) out.push(mk(from, to, pr));
      else out.push(mk(from, to));
    };
    for (const t of c.pawnCap[us]) {
      const to = t[from]!;
      if (to < 0) continue;
      const x = b[to]!;
      if (x && x >> 3 !== us) push(to);
      else if (!x && to === this.ep) out.push(mk(from, to, 0, FLAG_EP));
    }
    const one = c.fwd[us][from]!;
    if (one < 0 || b[one]) return;
    if (!caps || c.promo[us][one]) push(one);
    if (caps || !c.canDouble[us][from]) return;
    if (this.ply === 0 && c.rules.firstMoveSingleStep) return;
    const two = c.fwd[us][one]!;
    if (two >= 0 && !b[two]) out.push(mk(from, two, 0, FLAG_DOUBLE));
  }

  make(m: Move) {
    const us = this.turn;
    const them = (us ^ 1) as Color;
    const from = moveFrom(m);
    const to = moveTo(m);
    const flag = moveFlag(m);
    const piece = this.board[from]!;
    const capCell = flag === FLAG_EP ? this.c.fwd[them][to]! : to;
    const captured = this.board[capCell]!;
    this.undo.push({ move: m, captured, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi });
    if (this.ep >= 0) {
      this.lo ^= EPLO[this.ep]!;
      this.hi ^= EPHI[this.ep]!;
      this.ep = -1;
    }
    if (captured) this.put(capCell, 0);
    this.put(from, 0);
    this.put(to, movePromo(m) ? movePromo(m) | (us << 3) : piece);
    this.half = captured || (piece & 7) === PAWN ? 0 : this.half + 1;
    if (flag === FLAG_DOUBLE) {
      const mid = this.c.fwd[us][from]!;
      // 実際に取れるポーンがいるときだけ局面の違いとして扱う(千日手判定のため)
      for (const t of this.c.pawnCapRev[them]) {
        const s = t[mid]!;
        if (s >= 0 && this.board[s] === (PAWN | (them << 3))) {
          this.ep = mid;
          this.lo ^= EPLO[mid]!;
          this.hi ^= EPHI[mid]!;
          break;
        }
      }
    }
    this.setTurn(them);
    this.ply++;
  }

  unmake() {
    const u = this.undo.pop()!;
    const us = (this.turn ^ 1) as Color;
    const from = moveFrom(u.move);
    const to = moveTo(u.move);
    const piece = movePromo(u.move) ? PAWN | (us << 3) : this.board[to]!;
    this.board[to] = 0;
    this.board[from] = piece;
    if ((piece & 7) === KING) this.kings[us] = from;
    if (u.captured) {
      const cap = moveFlag(u.move) === FLAG_EP ? this.c.fwd[(us ^ 1) as Color][to]! : to;
      this.board[cap] = u.captured;
    }
    this.turn = us;
    this.ep = u.ep;
    this.half = u.half;
    this.lo = u.lo;
    this.hi = u.hi;
    this.ply--;
  }

  /** 手番を渡すだけの仮想手(探索の枝刈り用) */
  makeNull() {
    this.undo.push({ move: -1, captured: 0, ep: this.ep, half: this.half, lo: this.lo, hi: this.hi });
    if (this.ep >= 0) {
      this.lo ^= EPLO[this.ep]!;
      this.hi ^= EPHI[this.ep]!;
      this.ep = -1;
    }
    this.half++;
    this.ply++;
    this.setTurn((this.turn ^ 1) as Color);
  }

  unmakeNull() {
    const u = this.undo.pop()!;
    this.turn = (this.turn ^ 1) as Color;
    this.ep = u.ep;
    this.half = u.half;
    this.lo = u.lo;
    this.hi = u.hi;
    this.ply--;
  }

  legal(): Move[] {
    const us = this.turn;
    return this.pseudo([]).filter((m) => {
      this.make(m);
      const ok = !this.inCheck(us);
      this.unmake();
      return ok;
    });
  }

  /** 現局面が過去に何回現れたか(今回を含む) */
  repetitions(): number {
    let count = 1;
    const u = this.undo;
    for (let i = u.length - 2; i >= 0 && i >= u.length - this.half; i -= 2)
      if (u[i]!.lo === this.lo && u[i]!.hi === this.hi) count++;
    return count;
  }

  /** キング同士、またはどちらか片方にナイト/ビショップ 1 枚だけ */
  insufficientMaterial(): boolean {
    let minors = 0;
    for (const p of this.board) {
      const t = p & 7;
      if (t === 0 || t === KING) continue;
      if (t !== KNIGHT && t !== BISHOP) return false;
      if (++minors > 1) return false;
    }
    return true;
  }

  outcome(legalMoves = this.legal()): Outcome {
    const check = this.inCheck();
    if (!legalMoves.length)
      return check
        ? { over: true, winner: (this.turn ^ 1) as Color, reason: 'checkmate' }
        : { over: true, winner: null, reason: 'stalemate' };
    if (this.insufficientMaterial()) return { over: true, winner: null, reason: 'material' };
    if (this.half >= 100) return { over: true, winner: null, reason: 'fifty' };
    if (this.repetitions() >= 3) return { over: true, winner: null, reason: 'threefold' };
    return { over: false, check };
  }
}

/** 棋譜表記。例: Ne3, f5-f6 は f6, 取りは exf6, 昇格は f11=Q, 王手 + 詰み # */
export function notation(pos: Position, m: Move): string {
  const from = moveFrom(m);
  const to = moveTo(m);
  const t = typeOf(pos.board[from]!);
  const capture = pos.board[to] !== 0 || moveFlag(m) === FLAG_EP;
  let s = '';
  if (t === PAWN) s = capture ? cellName(from) : '';
  else {
    s = LETTERS[t]!;
    const rivals = pos
      .legal()
      .filter((o) => moveTo(o) === to && moveFrom(o) !== from && typeOf(pos.board[moveFrom(o)]!) === t);
    if (rivals.length) s += cellName(from);
  }
  s += (capture ? 'x' : '') + cellName(to);
  if (movePromo(m)) s += `=${LETTERS[movePromo(m)]}`;
  if (moveFlag(m) === FLAG_EP) s += ' e.p.';
  pos.make(m);
  if (pos.inCheck()) s += pos.legal().length ? '+' : '#';
  pos.unmake();
  return s;
}

/** f5f7, e10e11Q のような機械向け表記 */
export const moveId = (m: Move) =>
  cellName(moveFrom(m)) + cellName(moveTo(m)) + (movePromo(m) ? LETTERS[movePromo(m)] : '');

export function findMove(pos: Position, id: string): Move | undefined {
  return pos.legal().find((m) => moveId(m).toLowerCase() === id.toLowerCase());
}

