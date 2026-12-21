// Measure work on the frame owner without GPU readback or another RAF loop.
export class FramePressure {
  constructor(onChange) {
    this.onChange = onChange;
    this.holds = new Set();
    this.over = 0;
    this.under = 0;
    this.slow = false;
    this.busy = false;
    this.costMs = 0;
    this.yields = 0;
  }
  hold(reason) {
    const token = { reason };
    this.holds.add(token);
    this.publish();
    return () => {
      if (this.holds.delete(token)) this.publish();
    };
  }
  sample(ms, { fps = 60, drawn = true, idle = false } = {}) {
    if (!Number.isFinite(ms) || ms < 0) return;
    const budget = 1000 / Math.max(1, fps);
    if (!drawn && !idle && ms < budget) return;
    this.costMs = ms;
    if (ms >= budget) {
      this.over++;
      this.under = 0;
      if (this.over >= 3) this.slow = true;
    } else if (ms < budget * 0.75) {
      this.under++;
      this.over = 0;
      if (idle || this.under >= 5) this.slow = false;
    } else {
      this.over = 0;
      this.under = 0;
    }
    this.publish();
  }
  publish() {
    const busy = this.slow || this.holds.size > 0;
    if (this.busy === busy) return;
    this.busy = busy;
    if (busy) this.yields++;
    this.onChange?.(busy);
  }
  snapshot() {
    return {
      busy: this.busy,
      overBudget: this.slow,
      costMs: this.costMs,
      yields: this.yields,
      holds: Array.from(this.holds, (token) => token.reason),
    };
  }
}
