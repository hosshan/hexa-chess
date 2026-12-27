import type { AiReply, AiRequest } from './ai.worker.ts';
import AiWorker from './ai.worker.ts?worker&inline';

/** AI への問い合わせ。新しい問い合わせや cancel で、古い返事は捨てる。 */
export class Ai {
  private worker: Worker | null = null;
  private token = 0;
  private cb: ((id: string) => void) | null = null;

  private start() {
    try {
      const w = new AiWorker();
      w.onmessage = (e: MessageEvent<AiReply>) => this.done(e.data);
      w.onerror = () => {
        this.worker = null;
        this.fallback = true;
        if (this.last) this.direct(this.last);
      };
      this.worker = w;
    } catch {
      this.fallback = true;
    }
  }
  private fallback = false;
  private last: AiRequest | null = null;

  private done(r: AiReply) {
    if (r.token !== this.token) return;
    const cb = this.cb;
    this.cb = null;
    this.last = null;
    cb?.(r.id);
  }

  /** Worker が使えないときは画面側のスレッドで考える */
  private direct(q: AiRequest) {
    setTimeout(async () => {
      const { think } = await import('./ai.worker.ts');
      if (q.token === this.token) this.done(think(q));
    }, 30);
  }

  ask(q: Omit<AiRequest, 'token'>, cb: (id: string) => void) {
    this.cancel();
    this.cb = cb;
    const req = { ...q, token: this.token };
    this.last = req;
    if (!this.worker && !this.fallback) this.start();
    if (this.worker) this.worker.postMessage(req);
    else this.direct(req);
  }

  cancel() {
    this.token++;
    this.cb = null;
    this.last = null;
  }
}
