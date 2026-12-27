/**
 * 検算用の素朴な合法手生成。本体(src/core/position.ts)とコードを共有せず、
 * 立方座標 (x, y, z), x+y+z=0 と Map で書いている。遅いが読めば正しさがわかることを優先。
 * 本体との差分テスト(perft / ランダム対局)でだけ使う。
 */
import type { RuleSet } from '../src/core/rules.ts';

export interface RefState {
  pieces: Map<string, string>; // "x,z" → "wP"
  turn: 'w' | 'b';
  ep: string | null;
  first: boolean;
}
const FILE = 'abcdefghikl';
const inside = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z), Math.abs(x + z)) <= 5;
const key = (x: number, z: number) => `${x},${z}`;
const bottom = (x: number) => (x < 0 ? -5 - x : -5);
const name = (x: number, z: number) => FILE[x + 5]! + (z - bottom(x) + 1);
const parse = (s: string): [number, number] => {
  const x = FILE.indexOf(s[0]!) - 5;
  return [x, bottom(x) + Number(s.slice(1)) - 1];
};

export function refInitial(rules: RuleSet): RefState {
  const pieces = new Map<string, string>();
  for (const [t, cells] of Object.entries(rules.setup))
    for (const c of cells) {
      const [x, z] = parse(c);
      pieces.set(key(x, z), `w${t}`);
      pieces.set(key(x, -x - z), `b${t}`);
    }
  return { pieces, turn: 'w', ep: null, first: true };
}

type RefMove = { id: string; next: RefState };

function pseudo(s: RefState, rules: RuleSet): RefMove[] {
  const out: RefMove[] = [];
  const up = s.turn === 'w' ? 1 : -1;
  const starts = new Set(
    rules.setup.P.filter((c) => !rules.noDoubleStepFiles.includes(c[0]!)).map((c) => {
      const [x, z] = parse(c);
      return s.turn === 'w' ? key(x, z) : key(x, -x - z);
    }),
  );
  for (const [k, p] of s.pieces) {
    if (p[0] !== s.turn) continue;
    const [x, z] = k.split(',').map(Number) as [number, number];
    const add = (nx: number, nz: number, promo = '', ep: string | null = null, kill?: string) => {
      const pieces = new Map(s.pieces);
      pieces.delete(k);
      if (kill) pieces.delete(kill);
      pieces.set(key(nx, nz), promo ? s.turn + promo : p);
      out.push({
        id: name(x, z) + name(nx, nz) + promo,
        next: { pieces, turn: s.turn === 'w' ? 'b' : 'w', ep, first: false },
      });
    };
    const at = (nx: number, nz: number) => s.pieces.get(key(nx, nz));
    const t = p[1]!;
    if (t === 'P') {
      const dest = (nx: number, nz: number, kill?: string) => {
        if (!inside(nx, nz + up)) for (const q of 'QRBN') add(nx, nz, q);
        else add(nx, nz, '', null, kill);
      };
      if (inside(x, z + up) && !at(x, z + up)) {
        dest(x, z + up);
        if (rules.doubleStep === 'start' && starts.has(k) && !(s.first && rules.firstMoveSingleStep))
          if (inside(x, z + 2 * up) && !at(x, z + 2 * up)) add(x, z + 2 * up, '', key(x, z + up));
      }
      for (const [dx, dz] of rules.pawnCaptures) {
        const nx = x + dx;
        const nz = up === 1 ? z + dz : z - dz - dx;
        if (!inside(nx, nz)) continue;
        const v = at(nx, nz);
        if (v && v[0] !== s.turn) dest(nx, nz);
        else if (s.ep === key(nx, nz)) add(nx, nz, '', null, key(nx, nz - up));
      }
      continue;
    }
    const slide = t === 'R' || t === 'B' || t === 'Q';
    const dirs =
      t === 'N'
        ? rules.knightJumps
        : t === 'K'
          ? rules.kingDirs
          : t === 'R'
            ? rules.rookDirs
            : t === 'B'
              ? rules.bishopDirs
              : [...rules.rookDirs, ...rules.bishopDirs];
    for (const [dx, dz] of dirs)
      for (let i = 1; i <= (slide ? 10 : 1); i++) {
        const nx = x + dx * i;
        const nz = z + dz * i;
        if (!inside(nx, nz)) break;
        const v = at(nx, nz);
        if (!v || v[0] !== s.turn) add(nx, nz);
        if (v) break;
      }
  }
  return out;
}

export function refLegal(s: RefState, rules: RuleSet): RefMove[] {
  return pseudo(s, rules).filter(({ next }) => {
    let king = '';
    for (const [k, p] of next.pieces) if (p === `${s.turn}K`) king = k;
    // 相手の次の手がキングのいるマスに届くなら違法
    return !pseudo({ ...next, ep: null }, rules).some((m) => {
      const after = m.next.pieces.get(king);
      return after !== undefined && after[0] === next.turn;
    });
  });
}
