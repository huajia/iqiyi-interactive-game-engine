// Times use the running scene clock. An early press is never a scheduled choice.
export class ReadWindow {
  constructor() {
    this.reset(0, 0);
  }
  reset(t, letters) {
    this.readyAt = t + Math.min(1.65, 0.8 + letters * 0.026);
    this.quietAt = t;
    this.hintUntil = t;
    this.focus = 0;
  }
  active(t) {
    return t < Math.max(this.readyAt, this.quietAt);
  }
  protect(t, side = 0) {
    this.focus = side;
    this.hintUntil = t + 0.58;
    this.quietAt = t + 0.34;
  }
  cancelHint() {
    this.focus = 0;
    this.hintUntil = -1;
  }
}
export class StampRhythm {
  constructor() {
    this.reset();
  }
  reset() {
    this.times = [];
    this.period = 0;
    this.inTime = false;
  }
  hit(time) {
    this.times.push(time);
    const [a, b, c] = this.times;
    if (this.times.length === 2 && b - a >= 0.21 && b - a <= 0.88)
      this.period = b - a;
    if (this.times.length === 3 && this.period) {
      this.inTime =
        Math.abs(c - b - this.period) <= Math.max(0.085, this.period * 0.28);
    }
  }
  pulse(t) {
    if (this.times.length !== 2 || !this.period) return 0;
    const u = (t - this.times[1]) / this.period;
    if (u < 0.55 || u > 1.45) return 0;
    return Math.max(0, 1 - Math.abs(1 - u) / 0.45) ** 2;
  }
}
