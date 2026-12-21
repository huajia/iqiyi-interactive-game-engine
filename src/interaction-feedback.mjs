import { DampedSpring } from "./damped-spring.mjs";
const kinds = new Set([
  "take",
  "receive",
  "produce",
  "serve",
  "cash",
  "upgrade",
  "blocked",
  "target",
]);
// Bounded presentation state only. The committed simulation remains authority.
export class InteractionFeedback {
  constructor({ maxTargets = 32, maxBursts = 24 } = {}) {
    if (
      !Number.isInteger(maxTargets) ||
      maxTargets < 1 ||
      maxTargets > 128 ||
      !Number.isInteger(maxBursts) ||
      maxBursts < 1 ||
      maxBursts > 64
    )
      throw Error("Invalid feedback budget");
    Object.assign(this, { maxTargets, maxBursts });
    this.time = 0;
    this.serial = 0;
    this.targets = new Map();
    this.bursts = [];
    this.counts = {};
  }
  emit({ kind, targetId, x, y = 0, z, strength = 1 } = {}) {
    if (
      !kinds.has(kind) ||
      typeof targetId !== "string" ||
      !targetId ||
      ![x, y, z, strength].every(Number.isFinite) ||
      strength <= 0 ||
      strength > 2
    )
      throw Error("Invalid interaction feedback");
    let target = this.targets.get(targetId);
    if (!target) {
      if (this.targets.size >= this.maxTargets) {
        const id = this.targets.keys().next().value;
        this.targets.get(id).spring.dispose();
        this.targets.delete(id);
      }
      target = {
        spring: new DampedSpring({ frequencyHz: 4.5, dampingRatio: 0.58 }),
        kind,
        last: this.time,
      };
      this.targets.set(targetId, target);
    }
    target.kind = kind;
    target.last = this.time;
    target.spring.impulse(
      Math.max(0, Math.min(8, 6 * strength - target.spring.velocity)),
    );
    this.bursts.push({
      id: ++this.serial,
      kind,
      targetId,
      x,
      y,
      z,
      strength,
      started: this.time,
    });
    if (this.bursts.length > this.maxBursts) this.bursts.shift();
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
    return this.serial;
  }
  advance(seconds, { paused = false } = {}) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 1)
      throw Error("Invalid feedback delta");
    if (paused) return;
    this.time += seconds;
    for (const [id, target] of this.targets) {
      let left = seconds;
      while (left > 0) {
        const dt = Math.min(0.05, left);
        target.spring.advance(dt * 1000);
        left -= dt;
      }
      if (this.time - target.last > 1 && target.spring.settled) {
        target.spring.dispose();
        this.targets.delete(id);
      }
    }
    this.bursts = this.bursts.filter((b) => this.time - b.started < 0.48);
  }
  view(id) {
    const row = this.targets.get(id);
    return row
      ? {
          kind: row.kind,
          bump: Math.max(-0.12, Math.min(0.22, row.spring.value)),
          intensity: Math.min(1, Math.abs(row.spring.value) * 6),
        }
      : { kind: null, bump: 0, intensity: 0 };
  }
  snapshot() {
    return {
      time: this.time,
      counts: { ...this.counts },
      targets: [...this.targets.keys()].map((id) => ({ id, ...this.view(id) })),
      bursts: this.bursts.map((b) => ({ ...b, age: this.time - b.started })),
      budgets: { targets: this.maxTargets, bursts: this.maxBursts },
    };
  }
  clear() {
    for (const row of this.targets.values()) row.spring.dispose();
    this.targets.clear();
    this.bursts = [];
    this.counts = {};
    this.time = 0;
  }
  dispose() {
    this.clear();
  }
}
