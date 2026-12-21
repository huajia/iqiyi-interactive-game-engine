// Optional. CPU measurements end at submission, not GPU completion / display.
class Window {
  constructor(size) {
    this.values = new Float64Array(size);
    this.size = 0;
    this.next = 0;
  }
  add(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.values[this.next] = ms;
    this.next = (this.next + 1) % this.values.length;
    this.size = Math.min(this.size + 1, this.values.length);
  }
  read() {
    const a = this.values.slice(0, this.size).sort();
    const at = (q) =>
      a.length ? Math.round(a[Math.ceil(a.length * q) - 1] * 100) / 100 : null;
    return { samples: a.length, p50: at(0.5), p95: at(0.95), max: at(1) };
  }
}
export class FrameMonitor {
  constructor({ size = 240, quality, now = () => performance.now() } = {}) {
    if (!Number.isInteger(size) || size < 2 || size > 4096)
      throw Error("Invalid sample count");
    this.now = now;
    this.quality = quality;
    this.windows = Object.fromEntries(
      ["update", "draw", "total", "interval", "inputToDraw"].map((k) => [
        k,
        new Window(size),
      ]),
    );
    this.inputs = new Map();
    this.dropped = 0;
    this.frames = 0;
    this.previous = null;
  }
  input(key, at = this.now()) {
    if (!Number.isFinite(at)) throw Error("Invalid input time");
    if (this.inputs.size >= 32 && !this.inputs.has(key))
      this.cancel(this.inputs.keys().next().value);
    this.inputs.set(key, { at, applied: false });
  }
  // Only mark after the owning scene accepted this input.
  applied(key) {
    const e = this.inputs.get(key);
    if (e) e.applied = true;
  }
  cancel(key) {
    if (this.inputs.delete(key)) this.dropped++;
  }
  reset() {
    this.previous = null;
    this.dropped += this.inputs.size;
    this.inputs.clear();
    this.quality?.resetSampling();
  }
  record({ start, updated, beforeDraw, end, active, fps }) {
    for (const [id, entry] of this.inputs) {
      if (!entry.applied && end - entry.at > 2000) {
        this.cancel(id);
        continue;
      }
      if (entry.applied) {
        this.windows.inputToDraw.add(end - entry.at);
        this.inputs.delete(id);
      }
    }
    if (!active) {
      this.previous = null;
      this.quality?.resetSampling();
      return;
    }
    const w = this.windows,
      total = end - start;
    w.update.add(updated - start);
    w.draw.add(end - beforeDraw);
    w.total.add(total);
    if (this.previous !== null && end - this.previous < 1000)
      w.interval.add(end - this.previous);
    this.previous = end;
    this.frames++;
    this.quality?.observe({ now: end, cpuMs: total, targetFps: fps });
  }
  snapshot() {
    const ms = Object.fromEntries(
      Object.entries(this.windows).map(([name, w]) => [name, w.read()]),
    );
    return {
      frames: this.frames,
      ms,
      pending: this.inputs.size,
      dropped: this.dropped,
      quality: this.quality?.snapshot(),
    };
  }
}
