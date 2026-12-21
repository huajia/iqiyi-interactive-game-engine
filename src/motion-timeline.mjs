// Pure numeric sampling for UI, camera and film tracks. No callbacks, timers,
// event replay or object mutation; the caller owns rendering and side effects.
const easings = Object.freeze({
  linear: (t) => t,
  hold: () => 0,
  easeIn: (t) => t * t,
  easeOut: (t) => 1 - (1 - t) ** 2,
  easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  smoothstep: (t) => t * t * (3 - 2 * t),
  backOut: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
});
function finite(value, name) {
  if (!Number.isFinite(value)) throw new TypeError(`Invalid ${name}`);
  return value;
}
function duration(value) {
  if (finite(value, "durationMs") <= 0)
    throw new RangeError("durationMs must be positive");
  return value;
}
function copyValue(value) {
  return Array.isArray(value) ? [...value] : value;
}
function keyValue(value) {
  if (Array.isArray(value)) {
    if (!value.length || Array.from(value).some((v) => !Number.isFinite(v)))
      throw new TypeError("Invalid keyframe vector");
    return Object.freeze([...value]);
  }
  return finite(value, "keyframe value");
}

export function createMotionTimeline({ durationMs, tracks = [] } = {}) {
  duration(durationMs);
  if (!Array.isArray(tracks)) throw new TypeError("Invalid motion tracks");
  const ids = new Set();
  const compiled = Array.from(tracks, ({ id, keyframes }) => {
    if (
      typeof id !== "string" ||
      !id.trim() ||
      ["__proto__", "prototype", "constructor"].includes(id) ||
      ids.has(id)
    ) {
      throw new TypeError("Invalid or duplicate motion track id");
    }
    ids.add(id);
    if (!Array.isArray(keyframes) || !keyframes.length)
      throw new TypeError("Empty motion track");
    let previous = -1,
      shape;
    const frames = Array.from(keyframes, ({ at, value, ease = "linear" }) => {
      finite(at, "keyframe time");
      if (at < 0 || at > durationMs || at <= previous)
        throw new RangeError("Keyframe times must increase within durationMs");
      if (!Object.hasOwn(easings, ease))
        throw new TypeError("Unknown motion easing");
      const stored = keyValue(value),
        size = Array.isArray(stored) ? stored.length : 0;
      if (shape !== undefined && size !== shape)
        throw new TypeError("Keyframe value shapes differ");
      shape = size;
      previous = at;
      return { at, value: stored, ease: easings[ease] };
    });
    return { id, frames };
  });
  return Object.freeze({
    durationMs,
    trackIds: Object.freeze([...ids]),
    sample(timeMs) {
      const time = Math.max(
          0,
          Math.min(durationMs, finite(timeMs, "sample time")),
        ),
        result = {};
      for (const { id, frames } of compiled) {
        if (time <= frames[0].at) {
          result[id] = copyValue(frames[0].value);
          continue;
        }
        if (time >= frames.at(-1).at) {
          result[id] = copyValue(frames.at(-1).value);
          continue;
        }
        let lo = 0,
          hi = frames.length - 1;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >>> 1;
          if (frames[mid].at <= time) lo = mid;
          else hi = mid;
        }
        const a = frames[lo],
          b = frames[hi],
          t = a.ease((time - a.at) / (b.at - a.at));
        // Weighted interpolation avoids overflow from subtracting large opposite values.
        const mix = (x, y) => {
          const value = x * (1 - t) + y * t;
          if (!Number.isFinite(value))
            throw new RangeError("Motion interpolation overflow");
          return value;
        };
        result[id] = Array.isArray(a.value)
          ? a.value.map((v, i) => mix(v, b.value[i]))
          : mix(a.value, b.value);
      }
      return result;
    },
  });
}

// One clock, called by the existing FrameHost. Long gaps are deliberately
// discarded, not replayed. Sampling/seeking never triggers gameplay events.
export class MotionClock {
  #time = 0;
  #playing = false;
  #previous = null;
  #closed = false;
  #duration;
  #maxDelta;
  #loop;
  #rate;
  constructor({ durationMs, maxDeltaMs = 100, loop = false, rate = 1 } = {}) {
    this.#duration = duration(durationMs);
    this.#maxDelta = duration(maxDeltaMs);
    if (typeof loop !== "boolean") throw new TypeError("Invalid loop");
    this.#loop = loop;
    this.#rate = duration(rate);
  }
  #open() {
    if (this.#closed) throw new Error("Motion clock disposed");
  }
  get timeMs() {
    return this.#time;
  }
  get playing() {
    return this.#playing;
  }
  play() {
    this.#open();
    if (!this.#playing) {
      if (this.#time === this.#duration) this.#time = 0;
      this.#playing = true;
      this.#previous = null;
    }
  }
  pause() {
    this.#open();
    this.#playing = false;
    this.#previous = null;
  }
  seek(timeMs) {
    this.#open();
    this.#time = Math.max(
      0,
      Math.min(this.#duration, finite(timeMs, "seek time")),
    );
    this.#previous = null;
    return this.#time;
  }
  stepFrames(count, fps) {
    this.#open();
    if (!Number.isSafeInteger(count))
      throw new TypeError("Invalid frame count");
    duration(fps);
    const next = finite(this.#time + (count * 1000) / fps, "frame step");
    this.pause();
    return this.seek(next);
  }
  tick(hostTimeMs) {
    this.#open();
    finite(hostTimeMs, "host time");
    if (!this.#playing) return this.#time;
    if (this.#previous === null) {
      this.#previous = hostTimeMs;
      return this.#time;
    }
    if (hostTimeMs <= this.#previous) return this.#time;
    const delta =
      Math.min(this.#maxDelta, hostTimeMs - this.#previous) * this.#rate;
    this.#previous = hostTimeMs;
    const next = finite(this.#time + delta, "clock time");
    if (this.#loop) this.#time = next % this.#duration;
    else {
      this.#time = Math.min(this.#duration, next);
      if (this.#time === this.#duration) this.pause();
    }
    return this.#time;
  }
  snapshot() {
    return {
      timeMs: this.#time,
      durationMs: this.#duration,
      playing: this.#playing,
      loop: this.#loop,
      rate: this.#rate,
      closed: this.#closed,
    };
  }
  dispose() {
    this.#closed = true;
    this.#playing = false;
    this.#previous = null;
  }
}
