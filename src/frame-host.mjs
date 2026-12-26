// One owner of presentation scheduling. Update and draw failures cannot cancel
// the next frame or start a second loop. Paused/static views draw on invalidation.
export class FrameHost {
  constructor({
    monitor,
    pressure,
    now = () => performance.now(),
    update = () => {},
    draw = () => {},
    policy = () => ({ fps: 60, animated: true }),
    request = (fn) => requestAnimationFrame(fn),
    cancel = (id) => cancelAnimationFrame(id),
    onError = () => {},
    timer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
  } = {}) {
    Object.assign(this, {
      monitor,
      pressure,
      now,
      update,
      draw,
      policy,
      request,
      cancel,
      onError,
      timer,
      clearTimer,
    });
    this.id = null;
    this.idleTimer = null;
    this.running = false;
    this.closed = false;
    this.dirty = true;
    this.lastDraw = null;
    this.faults = new Map();
    this.counts = { updates: 0, draws: 0, skipped: 0, errors: 0 };
    this.frame = (time) => this.step(time);
  }
  report(phase, error) {
    this.counts.errors++;
    const key = phase + ":" + String(error?.message ?? error),
      record = this.faults.get(key);
    if (record) record.count++;
    else {
      if (this.faults.size >= 16)
        this.faults.delete(this.faults.keys().next().value);
      this.faults.set(key, {
        phase,
        message: String(error?.stack ?? error),
        count: 1,
      });
      try {
        this.onError(phase, error);
      } catch {}
    }
  }
  step(time) {
    let delay = 0;
    this.id = null;
    if (!this.running || this.closed) return;
    try {
      const started = this.pressure || this.monitor ? this.now() : 0;
      try {
        this.update(time);
        this.counts.updates++;
      } catch (e) {
        this.report("update", e);
      }
      const updated = this.monitor ? this.now() : 0;
      const {
        fps = 60,
        animated = true,
        covered = false,
        idleMs = 0,
      } = this.policy();
      delay =
        (!animated || covered) && Number.isFinite(idleMs)
          ? Math.max(0, idleMs)
          : 0;
      if (this.wasCovered && !covered) this.dirty = true;
      this.wasCovered = covered;
      const period = 1000 / Math.max(1, fps);
      const reset = this.lastDraw === null || this.dirty || this.period !== period || time < this.lastDraw;
      const due = reset || (animated && time >= this.nextDraw - 0.5);
      let drawn = false;
      if (!covered && due) {
        // Preserve the fractional remainder on 90/144 Hz. Never burst after a stall.
        this.nextDraw = (reset || time - this.nextDraw >= period ? time : this.nextDraw) + period;
        this.period = period;
        this.dirty = false;
        this.lastDraw = time;
        const beforeDraw = this.monitor ? this.now() : 0;
        try {
          drawn = this.draw(time) !== false;
          if (drawn) this.counts.draws++;
          else this.counts.skipped++;
        } catch (e) {
          this.dirty = true;
          this.report("draw", e);
        }
        if (drawn && this.monitor)
          try {
            this.monitor.record({
              start: started,
              updated,
              beforeDraw,
              end: this.now(),
              active: animated,
              fps,
            });
          } catch (e) {
            this.report("monitor", e);
          }
      } else this.counts.skipped++;
      if (this.pressure)
        this.pressure.sample(this.now() - started, {
          fps,
          drawn,
          idle: !animated || covered,
        });
    } catch (e) {
      this.report("policy", e);
    } finally {
      if (this.running && !this.closed && this.id === null) {
        if (delay > 0)
          this.idleTimer = this.timer(() => {
            this.idleTimer = null;
            if (this.running && !this.closed)
              this.id = this.request(this.frame);
          }, delay);
        else this.id = this.request(this.frame);
      }
    }
  }
  invalidate() {
    this.dirty = true;
    if (this.idleTimer !== null) {
      this.clearTimer(this.idleTimer);
      this.idleTimer = null;
      if (this.running && !this.closed && this.id === null)
        this.id = this.request(this.frame);
    }
  }
  start() {
    if (this.closed || this.running) return;
    this.running = true;
    this.lastDraw = null;
    this.invalidate();
    this.id = this.request(this.frame);
  }
  stop() {
    this.running = false;
    this.monitor?.reset();
    if (this.idleTimer !== null) this.clearTimer(this.idleTimer);
    this.idleTimer = null;
    if (this.id !== null) this.cancel(this.id);
    this.id = null;
    this.lastDraw = null;
  }
  snapshot() {
    return {
      ...this.counts,
      ...(this.monitor ? { performance: this.monitor.snapshot() } : {}),
      running: this.running,
      faults: [...this.faults.values()].map((f) => ({ ...f })),
    };
  }
  dispose() {
    this.stop();
    this.closed = true;
  }
}
const states = new WeakMap();
// Unwind nested saves left behind by a failed painter, including its clip.
export function withCanvasState(ctx, draw) {
  let state = states.get(ctx);
  if (!state) {
    state = {
      depth: 0,
      save: ctx.save.bind(ctx),
      restore: ctx.restore.bind(ctx),
    };
    ctx.save = () => {
      state.save();
      state.depth++;
    };
    ctx.restore = () => {
      if (state.depth > 0) {
        state.restore();
        state.depth--;
      }
    };
    states.set(ctx, state);
  }
  const depth = state.depth;
  ctx.save();
  try {
    return draw();
  } finally {
    while (state.depth > depth) ctx.restore();
  }
}
