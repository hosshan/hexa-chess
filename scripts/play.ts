/**
 * 端末から 1 手ずつ指す CLI。人間でも LLM エージェントでも使える。
 *
 *   node scripts/play.ts new /tmp/g.json --side white --level normal
 *   node scripts/play.ts show /tmp/g.json
 *   node scripts/play.ts move /tmp/g.json f5f6     # 自分の手 → AI の返事まで進む
 *   node scripts/play.ts moves /tmp/g.json d1      # その駒の合法手だけ
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chooseMove, LEVELS } from '../src/ai/players.ts';
import { Searcher } from '../src/ai/search.ts';
import { cellAt, cellName } from '../src/core/board.ts';
import { findMove, LETTERS, moveFrom, moveId, notation, Position } from '../src/core/position.ts';
import { OFFICIAL } from '../src/core/rules.ts';

interface Saved {
  side: 0 | 1;
  level: string;
  moves: string[];
}
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { side: { type: 'string', default: 'white' }, level: { type: 'string', default: 'normal' } },
});
const [cmd, file, arg] = positionals;
if (!cmd || !file) {
  console.log(
    'usage: node scripts/play.ts new|show|move|moves <file> [move|cell] [--side white|black] [--level easy|normal|hard]',
  );
  process.exit(1);
}
const save = (g: Saved) => writeFileSync(file, JSON.stringify(g));
const load = () => JSON.parse(readFileSync(file, 'utf8')) as Saved;

function replay(g: Saved): Position {
  const pos = Position.initial(OFFICIAL);
  for (const id of g.moves) pos.make(findMove(pos, id)!);
  return pos;
}

/** 縦の筋が揃うように半マスずらした盤。白 = 大文字、黒 = 小文字 */
function draw(pos: Position) {
  for (let h = 10; h >= -10; h--) {
    let line = '';
    for (let q = -5; q <= 5; q++) {
      const r = (h - q) / 2;
      const c = Number.isInteger(r) ? cellAt(q, r) : -1;
      if (c < 0) line += '      ';
      else {
        const p = pos.board[c]!;
        const s = p ? (p >> 3 ? LETTERS[p & 7]!.toLowerCase() : LETTERS[p & 7]!) : '.';
        line += `${s}:${cellName(c)}`.padEnd(6);
      }
    }
    if (line.trim()) console.log(line.trimEnd());
  }
}

function report(g: Saved, pos: Position) {
  draw(pos);
  const o = pos.outcome();
  if (o.over)
    return console.log(
      `GAME OVER: ${o.reason}, winner=${o.winner === null ? 'draw' : ['white', 'black'][o.winner]}, plies=${pos.ply}`,
    );
  console.log(
    `ply ${pos.ply} / ${['white', 'black'][pos.turn]} to move${o.check ? ' / CHECK' : ''} / you are ${['white', 'black'][g.side]}`,
  );
  const by = new Map<string, string[]>();
  for (const m of pos.legal()) {
    const f = LETTERS[pos.board[moveFrom(m)]! & 7]! + cellName(moveFrom(m));
    by.set(f, [...(by.get(f) ?? []), moveId(m).slice(f.length - 1)]);
  }
  for (const [f, t] of by) console.log(`  ${f}: ${t.join(' ')}`);
}

function aiTurn(g: Saved, pos: Position) {
  if (pos.outcome().over || pos.turn === g.side) return;
  const m = chooseMove(pos, LEVELS.find((l) => l.id === g.level)!, new Searcher());
  console.log(`AI plays ${notation(pos, m)} (${moveId(m)})`);
  g.moves.push(moveId(m));
  pos.make(m);
}

if (cmd === 'new') {
  const g: Saved = { side: values.side === 'black' ? 1 : 0, level: values.level, moves: [] };
  const pos = replay(g);
  aiTurn(g, pos);
  save(g);
  report(g, pos);
} else {
  const g = load();
  const pos = replay(g);
  if (cmd === 'moves') {
    const all = pos.legal().filter((m) => cellName(moveFrom(m)) === arg);
    console.log(all.map((m) => `${moveId(m)}(${notation(pos, m)})`).join(' ') || 'none');
  } else {
    if (cmd === 'move') {
      const m = findMove(pos, arg ?? '');
      if (m === undefined) {
        console.log(`ILLEGAL: ${arg}`);
        process.exit(2);
      }
      console.log(`You play ${notation(pos, m)}`);
      g.moves.push(moveId(m));
      pos.make(m);
      aiTurn(g, pos);
      save(g);
    }
    report(g, pos);
  }
}
