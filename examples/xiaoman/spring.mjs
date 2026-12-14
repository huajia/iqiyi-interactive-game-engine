// Closed-form underdamped response for the three poses in acting.mjs.
// The frame host supplies time. This spring never decides whether a choice counts.
export class DampedSpring {
  constructor({ frequencyHz, dampingRatio }) {
    this.omega = frequencyHz * 2 * Math.PI;
    this.ratio = dampingRatio;
    this.snap(0);
  }
  snap(value) {
    this.value = this.target = value;
    this.speed = 0;
  }
  setTarget(value) {
    this.target = value;
  }
  advance(ms) {
    const t = ms / 1000,
      w = this.omega,
      z = this.ratio;
    const x = this.value - this.target,
      v = this.speed;
    const d = w * Math.sqrt(1 - z * z),
      b = Math.sin(d * t) / d,
      c = Math.cos(d * t),
      decay = Math.exp(-z * w * t);
    this.value = this.target + decay * (x * c + (v + z * w * x) * b);
    this.speed = decay * (v * c - (z * w * v + w * w * x) * b);
    if (
      Math.abs(this.value - this.target) < 0.001 &&
      Math.abs(this.speed) < 0.001
    )
      this.snap(this.target);
  }
}
