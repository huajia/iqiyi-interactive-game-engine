import { DampedSpring } from "./spring.mjs";
const unit = (x) => Math.max(0, Math.min(1, x));
export const arc = (u, delay, length) =>
  Math.sin(Math.PI * unit((u - delay) / length));
// Keys describe the specific action, not the side of the screen.
const intent = {
  permit: "stars",
  fine: "guard",
  keeper: "hush",
  inn: "stars",
  share: "gloat",
  audit: "alarm",
  whisper: "hush",
  double: "stars",
  single: "cuddle",
  full: "alarm",
  soup: "cuddle",
  meat: "stars",
  rest: "hush",
  work: "gloat",
};
// Local performance only. No graph state, scoring or saved flags are read or written here.
export class Acting {
  constructor() {
    this.body = new DampedSpring({ frequencyHz: 4.6, dampingRatio: 0.63 });
    this.hands = new DampedSpring({ frequencyHz: 3.5, dampingRatio: 0.74 });
    this.pocket = new DampedSpring({ frequencyHz: 3.35, dampingRatio: 0.89 });
    this.reset();
  }
  reset() {
    this.pocket.snap(0);
    this.body.snap(0);
    this.hands.snap(0);
    this.side = 0;
    this.visits = 0;
    this.since = this.last = this.out = this.restAt = -10;
    this.near = false;
    this.peekUntil = -1;
    this.look = 0;
    this.down = false;
  }
  release(t, peek = false) {
    if (peek && this.side) {
      this.peekUntil = t + 0.38;
      this.down = false;
      return;
    }
    this.track(t, 0, false);
  }
  track(t, strength, down = true) {
    const dir = Math.sign(strength);
    this.peekUntil = -1;
    this.down = down;
    if (!this.side && dir && t - this.restAt > 3.5) this.visits = 0;
    this.look = strength;
    this.body.setTarget(strength);
    this.hands.setTarget(strength);
    if (dir !== this.side) {
      if (!dir) this.restAt = t;
      if (this.side > 0 && !dir && this.visits) this.out = t;
      if (dir < 0) this.out = -10;
      this.side = dir;
      if (dir) this.since = t;
    }
    // The pointer must retreat well beyond the entry radius before a second tease.
    if (strength < 0.21) this.near = false;
    if (strength >= 0.65 && !this.near) {
      this.near = true;
      if (t - this.last > 0.115) {
        this.last = t;
        this.visits = Math.min(3, this.visits + 1);
        return this.visits;
      }
    }
    return 0;
  }
  tick(t, dt) {
    if (this.peekUntil >= 0 && t >= this.peekUntil) this.release(t);
    this.pocket.setTarget(this.visits >= 2 && this.side > 0 ? 1 : 0);
    this.pocket.advance(dt * 1000);
    this.body.advance(dt * 1000);
    this.hands.advance(dt * 1000);
  }
  pose(t, choices, beat) {
    const v = this.body.value,
      a = unit(Math.abs(v)),
      sg = this.side || Math.sign(v);
    const id = beat?.op.id || choices[sg < 0 ? 0 : 1]?.id;
    const age = beat ? t - beat.at - 0.115 : -1,
      land = age >= 0;
    const hit = arc(age, 0, 0.13),
      jump = arc(age, 0.085, 0.29);
    let face = "";
    if (beat || this.side || a > 0.24) face = intent[id] || "";
    const early = t - this.since;
    if (id === "fine" && face) {
      if (land) face = "wail";
      else if (this.visits >= 3) face = "fume";
      else if (this.visits >= 2) face = "hide";
      else if (!beat && this.look < 0.61 && a < 0.64) face = "watch";
    }
    if (!this.side && !beat && choices[1]?.id === "fine" && t - this.out < 0.73)
      face = "sigh";
    if (!face && this.down) face = "watch";
    if (land && id === "permit") face = "bliss";
    const punch = beat ? 0 : arc(early, 0, 0.23);
    return {
      face,
      id,
      age,
      hit,
      jump,
      land,
      weight: beat ? 1 : a,
      lean: v,
      paws: this.hands.value,
      look: this.look,
      burst: punch,
      relief: arc(t - this.out, 0.04, 0.65),
      stow: beat?.stow ?? unit(this.pocket.value),
      flutter: arc(t - this.last, 0, 0.36),
      since: early,
    };
  }
}
