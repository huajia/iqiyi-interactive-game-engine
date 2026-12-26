// A scene owns this layer and advances it in seconds from its existing FrameHost.
export class EffectLayer {
  #active = [];
  #availableAt = new Map();
  #definitions = new Map();
  #clock = 0;
  #closed = false;
  #peak = 0;

  constructor({ effects, atlas, native = null, maxAtlas = 7, maxNative = 2 }) {
    for (const limit of [maxAtlas, maxNative]) {
      if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid effect budget');
    }
    this.atlasLimit = maxAtlas;
    this.nativeLimit = maxNative;
    this.native = native;
    for (const [name, { life, cooldown = 0, frames = [], effect = null }] of Object.entries(effects)) {
      if (!(Number.isFinite(life) && life > 0 && Number.isFinite(cooldown) && cooldown >= 0)) throw Error('Invalid effect timing: ' + name);
      const sequence = frames.map(id => atlas.frame(id));
      if (!sequence.length && !effect) throw Error('Effect needs frames or a native resource: ' + name);
      this.#definitions.set(name, { life, cooldown, sequence, effect });
    }
  }

  // Both lanes may render a single event when overlay is requested.
  emit(name, { position = [0, 0, 0], scale = 1, rotation = [0, 0, 0], overlay = false } = {}) {
    const def = this.#definitions.get(name);
    if (this.#closed || !def || this.#clock < (this.#availableAt.get(name) ?? 0)) return false;
    if (![position, rotation].every(v => v?.length === 3 && Array.from(v).every(Number.isFinite)) ||
        !Number.isFinite(scale) || scale <= 0) throw Error('Invalid effect placement');
    const nativeCount = this.#active.reduce((count, item) => count + Number(!!item.handle), 0);
    const handle = def.effect && nativeCount < this.nativeLimit ?
      this.native?.play(def.effect, position, scale, rotation) : null;
    const sprite = def.sequence.length > 0 && (!handle || overlay) &&
      this.#active.filter(item => item.sprite).length < this.atlasLimit;
    if (!handle && !sprite) return false;
    this.#active.push({ name, def, handle, sprite, position: [...position], scale, rotation: [...rotation], age: 0 });
    this.#availableAt.set(name, this.#clock + def.cooldown);
    this.#peak = Math.max(this.#peak, this.#active.length);
    return true;
  }

  advance(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw Error('Invalid elapsed time');
    if (this.#closed || !seconds) return;
    this.#clock += seconds;
    const hadNative = this.#active.some(item => item.handle);
    for (const item of this.#active) {
      item.age += seconds;
      if (item.handle && item.age >= item.def.life) {
        item.handle.stop();
        item.handle = null;
      }
    }
    if (hadNative) this.native.advance(Math.min(seconds, 0.1));
    this.#active = this.#active.filter(item => {
      if (item.handle && !item.handle.exists) item.handle = null;
      return item.age < item.def.life && (item.handle || item.sprite);
    });
  }

  draw({ projection, camera, paint }) {
    if (this.#closed) return;
    if (this.#active.some(item => item.handle)) this.native.draw(projection, camera);
    for (const item of this.#active) {
      if (!item.sprite) continue;
      const progress = item.age / item.def.life;
      const frames = item.def.sequence;
      paint(frames[Math.min(frames.length - 1, Math.floor(progress * frames.length))],
        item.position, item.scale, item.rotation, progress, item.name);
    }
  }

  snapshot() {
    return { active: this.#active.length, native: this.#active.filter(item => item.handle).length,
      atlas: this.#active.filter(item => item.sprite).length, peak: this.#peak };
  }

  reset() {
    for (const item of this.#active) item.handle?.stop();
    this.native?.flush();
    this.#active = [];
    this.#availableAt.clear();
    this.#clock = 0;
  }

  dispose() {
    if (this.#closed) return;
    this.#closed = true;
    this.reset();
    this.#definitions.clear();
    this.native = null;
  }
}
