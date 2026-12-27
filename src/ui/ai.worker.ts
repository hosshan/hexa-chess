import { chooseMove, LEVELS } from '../ai/players.ts';
import { Searcher } from '../ai/search.ts';
import { findMove, moveId, Position } from '../core/position.ts';
import { RULESETS } from '../core/rules.ts';

export interface AiRequest {
  token: number;
  rules: string;
  moves: string[];
  level: string;
}
export interface AiReply {
  token: number;
  id: string;
}

const searcher = new Searcher();

/** 手順から局面を作り直して 1 手選ぶ(千日手の判定に履歴が要るため) */
export function think(q: AiRequest): AiReply {
  const pos = Position.initial(RULESETS[q.rules]!);
  for (const id of q.moves) pos.make(findMove(pos, id)!);
  const level = LEVELS.find((l) => l.id === q.level)!;
  return { token: q.token, id: moveId(chooseMove(pos, level, searcher)) };
}

// Worker として動いているときだけ受信を始める(Worker が使えない環境では think を直接呼ぶ)
if (typeof document === 'undefined')
  self.onmessage = (e: MessageEvent<AiRequest>) => self.postMessage(think(e.data));
