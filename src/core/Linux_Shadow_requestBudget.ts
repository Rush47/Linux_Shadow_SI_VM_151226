/** Fixed-window request limits, bounded memory, no timers. */
export class ApiRequestBudget {
  private start: number | null = null;
  private total = 0;
  private readonly sources = new Map<string, number>();
  constructor(
    private readonly perSource = 180,
    private readonly global = 1200,
    private readonly maxSources = 1024,
    private readonly windowMs = 60_000
  ) {}
  /** Returns zero on admission, otherwise Retry-After seconds. */
  take(source: string, now = performance.now()): number {
    if (this.start === null || now < this.start || now - this.start >= this.windowMs) {
      this.start = now; this.total = 0; this.sources.clear();
    }
    const wait = Math.max(1, Math.ceil((this.start + this.windowMs - now) / 1000));
    const previous = this.sources.get(source);
    if (this.total >= this.global || (previous ?? 0) >= this.perSource ||
        (previous === undefined && this.sources.size >= this.maxSources)) return wait;
    this.total++;
    this.sources.set(source, (previous ?? 0) + 1);
    return 0;
  }
}
