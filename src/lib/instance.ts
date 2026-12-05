import { TIMED_OUT, withTimeout } from './async';

/**
 * One app window at a time uses storage.
 *
 * The app can be open twice on the phone (the installed app and a Chrome tab). Android freezes hidden
 * tabs, and a tab frozen in the middle of an IndexedDB read keeps that data locked, so every read in
 * the other window queues behind it and never finishes. To avoid that, the window you're looking at
 * claims storage (BroadcastChannel); any other window writes its pending saves, closes its database
 * connection and shows "open in another window" until it's brought to the front again.
 */
export type InstanceState = 'starting' | 'active' | 'elsewhere';

export interface InstanceDeps {
  channel: Pick<BroadcastChannel, 'postMessage' | 'onmessage'> | null;
  db: { isOpen(): boolean; open(): Promise<unknown>; close(opts?: { disableAutoOpen: boolean }): void };
  /** Writes pending autosaves. */
  flush: () => Promise<void>;
  isVisible: () => boolean;
  onVisibilityChange: (cb: () => void) => void;
  /** How long to wait for storage to open or saves to flush before going on anyway. */
  timeoutMs?: number;
}

interface Claim {
  type: 'claim';
  from: string;
}
const isClaim = (m: unknown): m is Claim => typeof m === 'object' && m !== null && (m as Claim).type === 'claim';

export class InstanceCoordinator {
  readonly id = Math.random().toString(36).slice(2);
  private state: InstanceState = 'starting';
  private readonly listeners = new Set<() => void>();
  private busy: Promise<void> = Promise.resolve();

  constructor(private readonly deps: InstanceDeps) {}

  getState = (): InstanceState => this.state;

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  start(): void {
    const { channel } = this.deps;
    if (!channel) {
      // No BroadcastChannel: can't coordinate, so behave as before.
      this.set('active');
      return;
    }
    channel.onmessage = (e) => {
      if (isClaim(e.data) && e.data.from !== this.id) void this.queue(() => this.release());
    };
    const onVisible = () => {
      if (this.deps.isVisible()) void this.claim();
    };
    this.deps.onVisibilityChange(onVisible);
    onVisible(); // a window that starts hidden stays idle until it's shown
  }

  /** Take over storage in this window (also used by the "Use here" button). */
  claim = (): Promise<void> => this.queue(async () => {
    if (this.state === 'active') return;
    this.deps.channel?.postMessage({ type: 'claim', from: this.id } satisfies Claim);
    if (!this.deps.db.isOpen()) {
      // If storage doesn't open in time, carry on: screens show their own loading errors.
      await withTimeout(this.deps.db.open().catch(() => {}), this.deps.timeoutMs ?? 4000, TIMED_OUT);
    }
    this.set('active');
  });

  private async release(): Promise<void> {
    if (this.state === 'elsewhere') return;
    if (this.state === 'active') await withTimeout(this.deps.flush().catch(() => {}), this.deps.timeoutMs ?? 4000, TIMED_OUT);
    this.set('elsewhere'); // unmounts every screen that reads storage
    await new Promise((r) => setTimeout(r, 0)); // let React finish unmounting first
    // disableAutoOpen: nothing in this window may touch storage until it claims it again.
    this.deps.db.close({ disableAutoOpen: true });
  }

  private queue(task: () => Promise<void>): Promise<void> {
    this.busy = this.busy.then(task, task);
    return this.busy;
  }

  private set(s: InstanceState) {
    if (this.state === s) return;
    this.state = s;
    this.listeners.forEach((l) => l());
  }
}
