// One intent per channel, in simulation ms. Never repeats or retries a failed commit.
export class ActionBuffer {
  constructor({ windowMs = 120, capacity = 8 } = {}) {
    if (
      !Number.isFinite(windowMs) ||
      windowMs < 0 ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 256
    )
      throw Error("Invalid input budget");
    this.limit = capacity;
    this.window = windowMs;
    this.entries = new Map();
    this.time = 0;
  }
  advance(dt) {
    if (!Number.isFinite(dt) || dt < 0) throw Error("Invalid input step");
    this.time += dt;
    for (const [key, e] of this.entries)
      if (this.time > e.ends) this.entries.delete(key);
  }
  push(key, value = true) {
    if (!this.entries.has(key) && this.entries.size >= this.limit) return false;
    this.entries.set(key, { value, ends: this.time + this.window });
    return true;
  }
  take(key, ready = true) {
    if (!ready) return;
    const entry = this.entries.get(key);
    this.entries.delete(key);
    return entry?.value;
  }
  cancel(key) {
    return this.entries.delete(key);
  }
  clear() {
    this.entries.clear();
  }
}
