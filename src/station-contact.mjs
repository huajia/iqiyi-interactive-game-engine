import { stationDistance } from "./station-proximity.mjs";
// Lock the chosen direction for one visit. Emptying a bag at a machine cannot
// immediately turn into picking its output back up while standing still.
export class StationContact {
  constructor({
    radius = 1.15,
    releaseRadius = 1.65,
    dwell = 0.16,
    interval = 0.18,
    maxSpeed = 0.8,
    lockDirection = true,
  } = {}) {
    if (
      ![radius, releaseRadius, dwell, interval, maxSpeed].every(
        Number.isFinite,
      ) ||
      radius <= 0 ||
      releaseRadius < radius ||
      dwell < 0 ||
      interval <= 0 ||
      maxSpeed < 0 ||
      typeof lockDirection !== "boolean"
    )
      throw Error("Invalid station contact");
    Object.assign(this, {
      radius,
      releaseRadius,
      dwell,
      interval,
      maxSpeed,
      lockDirection,
    });
    this.reset();
  }
  reset() {
    this.current = null;
    this.elapsed = 0;
    this.credit = 0;
    this.ready = false;
  }
  advance(seconds, actor, stations, { speed = 0, paused = false } = {}) {
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds > 1 ||
      !actor ||
      ![actor.x, actor.z, speed].every(Number.isFinite) ||
      speed < 0
    )
      throw Error("Invalid interaction delta");
    this.ready = false;
    if (paused) {
      this.reset();
      return null;
    }
    const distance = (s) => stationDistance(actor, s);
    if (this.current) {
      const station = stations.find((s) => s.id === this.current.id);
      if (
        !station ||
        distance(station) > (station.contactReleaseRadius ?? this.releaseRadius)
      )
        this.reset();
    }
    if ((!this.current || !this.lockDirection) && speed <= this.maxSpeed) {
      const priority = (s) => (s.action === "drop" ? 0 : 1);
      const score = (s) => distance(s) - (this.current?.id === s.id ? 0.12 : 0);
      let best = null;
      for (const s of stations)
        if (
          distance(s) <= (s.contactRadius ?? this.radius) &&
          (!best ||
            priority(s) < priority(best) ||
            (priority(s) === priority(best) &&
              (score(s) < score(best) ||
                (score(s) === score(best) && s.id < best.id))))
        )
          best = s;
      if (best) {
        if (this.current && best.id !== this.current.id) this.reset();
        // An unlocked reversal keeps the visit dwell, but earns its own transfer interval.
        else if (this.current && best.action !== this.current.action)
          this.credit = 0;
        this.current = { ...best };
      } else if (!this.lockDirection) this.reset();
    }
    if (!this.current) return null;
    if (speed > this.maxSpeed) {
      this.elapsed = 0;
      this.credit = 0;
      return { ...this.current, ready: false, progress: 0 };
    }
    const previous = this.elapsed;
    this.elapsed += seconds;
    this.credit +=
      Math.max(0, this.elapsed - this.dwell) -
      Math.max(0, previous - this.dwell);
    if (this.elapsed >= this.dwell && this.credit + 1e-9 >= this.interval) {
      this.credit = Math.max(0, this.credit - this.interval);
      this.ready = true;
    }
    return {
      ...this.current,
      ready: this.ready,
      progress: Math.min(1, this.elapsed / (this.dwell + this.interval)),
    };
  }
}
