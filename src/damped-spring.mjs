// Analytic scalar damped oscillator. The host supplies milliseconds; no RAF.
// Use independent instances per numeric camera/rig/UI axis. Never use a visual
// spring as collision authority or accumulate its output back into world state.
function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`Invalid spring ${name}`);
  return value;
}
export class DampedSpring {
  #value;
  #velocity;
  #target;
  #omega;
  #ratio;
  #maxDelta;
  #restDelta;
  #restSpeed;
  #closed = false;
  constructor({
    value = 0,
    target = value,
    velocity = 0,
    frequencyHz = 4,
    dampingRatio = 0.7,
    maxDeltaMs = 100,
    restDelta = 0.001,
    restSpeed = 0.001,
  } = {}) {
    for (const [name, v] of Object.entries({
      value,
      target,
      velocity,
      frequencyHz,
      dampingRatio,
      maxDeltaMs,
      restDelta,
      restSpeed,
    }))
      finite(v, name);
    if (
      frequencyHz <= 0 ||
      frequencyHz > 1000 ||
      dampingRatio < 0 ||
      dampingRatio > 100 ||
      maxDeltaMs <= 0 ||
      restDelta < 0 ||
      restSpeed < 0
    )
      throw new RangeError("Invalid spring configuration");
    this.#value = value;
    this.#target = target;
    this.#velocity = velocity;
    this.#omega = frequencyHz * 2 * Math.PI;
    this.#ratio = dampingRatio;
    this.#maxDelta = maxDeltaMs;
    this.#restDelta = restDelta;
    this.#restSpeed = restSpeed;
  }
  #open() {
    if (this.#closed) throw new Error("Spring disposed");
  }
  get value() {
    return this.#value;
  }
  get velocity() {
    return this.#velocity;
  }
  get target() {
    return this.#target;
  }
  get settled() {
    return (
      Math.abs(this.#value - this.#target) <= this.#restDelta &&
      Math.abs(this.#velocity) <= this.#restSpeed
    );
  }
  setTarget(value) {
    this.#open();
    this.#target = finite(value, "target");
  }
  impulse(velocity) {
    this.#open();
    this.#velocity = finite(
      this.#velocity + finite(velocity, "impulse"),
      "velocity",
    );
  }
  snap(value = this.#target) {
    this.#open();
    this.#value = this.#target = finite(value, "snap");
    this.#velocity = 0;
  }
  advance(deltaMs) {
    this.#open();
    finite(deltaMs, "deltaMs");
    if (deltaMs < 0) throw new RangeError("Negative spring delta");
    if (deltaMs === 0) return this.#value;
    const dt = Math.min(deltaMs, this.#maxDelta) / 1000,
      w = this.#omega,
      z = this.#ratio;
    const x = this.#value - this.#target,
      v = this.#velocity;
    let nextX, nextV;
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z),
        decay = Math.exp(-z * w * dt),
        c = Math.cos(wd * dt),
        s = Math.sin(wd * dt) / wd;
      nextX = decay * (x * c + (v + z * w * x) * s);
      nextV = decay * (v * c - (z * w * v + w * w * x) * s);
    } else if (z === 1) {
      const b = v + w * x,
        decay = Math.exp(-w * dt);
      nextX = (x + b * dt) * decay;
      nextV = (v - w * b * dt) * decay;
    } else {
      const sum = z + Math.sqrt(z * z - 1),
        r1 = -w / sum,
        r2 = -w * sum;
      const c1 = (v - r2 * x) / (r1 - r2),
        c2 = x - c1,
        a = Math.exp(r1 * dt),
        b = Math.exp(r2 * dt);
      nextX = c1 * a + c2 * b;
      nextV = r1 * c1 * a + r2 * c2 * b;
    }
    const value = finite(this.#target + nextX, "result"),
      velocity = finite(nextV, "result velocity");
    this.#value = value;
    this.#velocity = velocity;
    if (this.settled) {
      this.#value = this.#target;
      this.#velocity = 0;
    }
    return this.#value;
  }
  snapshot() {
    return {
      value: this.#value,
      target: this.#target,
      velocity: this.#velocity,
      settled: this.settled,
      closed: this.#closed,
    };
  }
  dispose() {
    this.#closed = true;
  }
}
