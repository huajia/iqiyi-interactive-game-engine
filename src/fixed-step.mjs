// Pass elapsed milliseconds from the scene's FrameHost. The callback receives
// seconds. A cut, reset or failed update must not leak steps to the next scene.
export class FixedStep {
  #hz; #limit; #phase = 0; #busy = false; #cut = false;
  constructor({hz = 60, maxSteps = 8} = {}) {
    if (!Number.isFinite(hz) || hz < 1 || hz > 1000 ||
        !Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 1000) {
      throw new RangeError('Invalid simulation budget');
    }
    this.#hz = hz;
    this.#limit = maxSteps;
  }
  get alpha() { return this.#phase; }
  reset() {
    this.#phase = 0;
    this.#cut = this.#busy;
  }
  advance(deltaMs, tick) {
    if (this.#busy) throw new Error('Nested simulation step');
    if (!Number.isFinite(deltaMs) || deltaMs < 0 || typeof tick !== 'function') {
      throw new TypeError('Expected elapsed milliseconds and a step function');
    }
    const seconds = 1 / this.#hz;
    const total = this.#phase + deltaMs / 1000 * this.#hz;
    const due = Math.floor(total + 1e-10);
    const count = Math.min(due, this.#limit);
    this.#phase = 0;
    this.#busy = true;
    this.#cut = false;
    try {
      for (let i = 0; i < count; i++) {
        if (tick(seconds, i) === false || this.#cut) {
          return {steps:i + 1, alpha:0, droppedMs:Math.max(0, total - i - 1) * seconds * 1000};
        }
      }
      this.#phase = Math.max(0, total - due);
      return {steps:count, alpha:this.#phase, droppedMs:(due - count) * seconds * 1000};
    } finally {
      this.#busy = false;
    }
  }
}
