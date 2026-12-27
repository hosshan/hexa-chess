import { LEVELS } from '../ai/players.ts';
import {
  type Color,
  FLAG_EP,
  findMove,
  type Move,
  moveFlag,
  moveId,
  moveTo,
  notation,
  type Outcome,
  Position,
} from '../core/position.ts';
import { OFFICIAL } from '../core/rules.ts';

export type Mode = 'ai' | 'local' | 'watch';
export interface GameConfig {
  mode: Mode;
  /** AI の強さ (LEVELS の id) */
  level: string;
  side: 'white' | 'black' | 'random';
}
export const DEFAULT_CONFIG: GameConfig = { mode: 'ai', level: 'normal', side: 'white' };

/** 保存形式。局面ではなく手順を持ち、読み込み時に合法性を検証しながら再生する。 */
export interface SavedGame {
  v: 1;
  rules: string;
  config: GameConfig;
  human: Color;
  moves: string[];
  resigned: Color | null;
}

export type GameEnd = Extract<Outcome, { over: true }> | { over: true; winner: Color; reason: 'resign' };

export class Game {
  readonly config: GameConfig;
  readonly human: Color;
  readonly pos = Position.initial(OFFICIAL);
  readonly log: { id: string; text: string }[] = [];
  resigned: Color | null = null;

  constructor(config: GameConfig, human?: Color) {
    this.config = config;
    this.human =
      human ?? (config.side === 'random' ? (Math.random() < 0.5 ? 0 : 1) : config.side === 'black' ? 1 : 0);
  }

  /** この手番を AI が指すか */
  isAi(color: Color = this.pos.turn) {
    const { mode } = this.config;
    return mode === 'watch' || (mode === 'ai' && color !== this.human);
  }

  play(m: Move): { move: Move; captured: number } {
    const to = moveTo(m);
    const captured =
      moveFlag(m) === FLAG_EP
        ? this.pos.c.fwd[(this.pos.turn ^ 1) as Color][to]!
        : this.pos.board[to]
          ? to
          : -1;
    this.log.push({ id: moveId(m), text: notation(this.pos, m) });
    this.pos.make(m);
    return { move: m, captured };
  }

  /** 待った。AI 戦では自分の手番まで戻す。戻した手数を返す */
  undo(): number {
    let n = 0;
    this.resigned = null;
    const pop = () => {
      if (!this.log.length) return false;
      this.pos.unmake();
      this.log.pop();
      n++;
      return true;
    };
    pop();
    if (this.config.mode === 'ai') while (this.isAi() && pop());
    return n;
  }

  end(): GameEnd | null {
    if (this.resigned !== null) return { over: true, winner: (this.resigned ^ 1) as Color, reason: 'resign' };
    const o = this.pos.outcome();
    return o.over ? o : null;
  }

  /** 取った駒(取った側の色 → 駒種の列) */
  captured(by: Color): number[] {
    return this.pos.undo
      .filter((u) => u.captured && u.captured >> 3 !== by)
      .map((u) => u.captured & 7)
      .sort((a, b) => b - a);
  }

  save(): SavedGame {
    return {
      v: 1,
      rules: OFFICIAL.id,
      config: this.config,
      human: this.human,
      moves: this.log.map((l) => l.id),
      resigned: this.resigned,
    };
  }

  /** 壊れたデータやルールが違うデータなら null */
  static load(data: unknown): Game | null {
    try {
      const d = data as SavedGame;
      if (d?.v !== 1 || d.rules !== OFFICIAL.id || !Array.isArray(d.moves)) return null;
      if (!['ai', 'local', 'watch'].includes(d.config.mode)) return null;
      if (!LEVELS.some((l) => l.id === d.config.level)) return null;
      const g = new Game({ ...DEFAULT_CONFIG, ...d.config }, d.human === 1 ? 1 : 0);
      for (const id of d.moves) {
        const m = findMove(g.pos, id);
        if (m === undefined) return null;
        g.play(m);
      }
      g.resigned = d.resigned === 0 || d.resigned === 1 ? d.resigned : null;
      return g;
    } catch {
      return null;
    }
  }
}
