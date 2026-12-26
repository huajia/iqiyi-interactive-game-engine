// World-space surface state, separate from transient chunk geometry and pixels.
// Only the caller advances time or stores the explicit versioned snapshot.
const clamp = value => Math.max(0, Math.min(1, value));
const finite = value => { if (!Number.isFinite(value)) throw new TypeError('Invalid surface coordinate or value'); return value; };
const keyOf = (x, z) => `${x},${z}`;
const empty = () => ({ fuel: 1, scorch: 0, heat: 0, frost: 0, growth: 0 });
const active = cell => cell.heat > 0 || cell.frost > 0;
export class SurfaceState {
  #cells = new Map(); #active = new Set(); #cell; #max; #maxActive; #step; #maxFrame;
  #time = 0; #carry = 0; #revision = 0; #closed = false; #saturated = false; #window = null;
  constructor({ cellSize = 1, maxCells = 8192, maxActive = 2048, stepMs = 50, maxFrameMs = 100 } = {}) {
    if (!Number.isFinite(cellSize) || cellSize <= 0 || !Number.isSafeInteger(maxCells) || maxCells < 1 || maxCells > 131072 ||
      !Number.isSafeInteger(maxActive) || maxActive < 1 || maxActive > maxCells || !Number.isFinite(stepMs) || stepMs <= 0 ||
      !Number.isFinite(maxFrameMs) || maxFrameMs < stepMs || maxFrameMs / stepMs > 64) throw new TypeError('Invalid surface budget');
    this.#cell = cellSize; this.#max = maxCells; this.#maxActive = maxActive; this.#step = stepMs; this.#maxFrame = maxFrameMs;
  }
  #open() { if (this.#closed) throw new Error('Surface state disposed'); }
  #index(value) { const index = Math.floor(finite(value) / this.#cell); if (!Number.isSafeInteger(index) || Math.abs(index) > Number.MAX_SAFE_INTEGER - 1024) throw new RangeError('Surface coordinate exceeds range'); return index; }
  sample(x, z) { this.#open(); const c = this.#cells.get(keyOf(this.#index(x), this.#index(z))) ?? empty(); return { fuel: c.fuel, scorch: c.scorch, heat: c.heat, frost: c.frost, growth: c.growth }; }
  apply({ x, z, radius, kind, strength = 1 } = {}) {
    this.#open(); finite(x); finite(z); finite(radius); finite(strength);
    if (!['ignite', 'frost', 'grow'].includes(kind) || radius <= 0 || radius / this.#cell > 24 || strength <= 0 || strength > 4) throw new RangeError('Invalid surface application');
    const minX = this.#index(x - radius), maxX = this.#index(x + radius), minZ = this.#index(z - radius), maxZ = this.#index(z + radius);
    const updates = [];
    let newCells = 0, newActive = 0;
    for (let iz = minZ; iz <= maxZ; iz++) for (let ix = minX; ix <= maxX; ix++) {
      const distance = Math.hypot((ix + .5) * this.#cell - x, (iz + .5) * this.#cell - z);
      if (distance >= radius) continue;
      const key = keyOf(ix, iz), old = this.#cells.get(key), cell = { ...(old ?? empty()) };
      const amount = clamp((1 - (distance / radius) ** 2) * strength);
      if (kind === 'ignite') { if (cell.fuel <= .02 || cell.frost > .25) continue; cell.heat = Math.max(cell.heat, amount); }
      else if (kind === 'frost') { cell.frost = Math.max(cell.frost, amount); cell.heat = Math.max(0, cell.heat - amount * 4); }
      else { if (cell.heat > .12) continue; cell.fuel = clamp(cell.fuel + amount); cell.scorch *= 1 - amount; cell.frost = Math.max(0, cell.frost - amount); cell.growth = clamp(cell.growth + amount * .5); }
      if (Object.keys(cell).every(name => cell[name] === (old ?? empty())[name])) continue;
      if (!old) newCells++;
      newActive += Number(active(cell)) - Number(old ? active(old) : false);
      updates.push([key, { ...cell, x: ix, z: iz }]);
    }
    if (this.#cells.size + newCells > this.#max || this.#active.size + newActive > this.#maxActive) {
      this.#saturated = true; return { changed: 0, saturated: true };
    }
    for (const [key, cell] of updates) { this.#cells.set(key, cell); if (active(cell)) this.#active.add(key); else this.#active.delete(key); }
    if (updates.length) this.#revision++;
    return { changed: updates.length, saturated: false };
  }
  advance(ms) {
    this.#open(); finite(ms); if (ms < 0) throw new RangeError('Negative surface time');
    this.#carry += Math.min(ms, this.#maxFrame); let steps = 0;
    while (this.#carry + 1e-9 >= this.#step) { this.#carry = Math.max(0, this.#carry - this.#step); this.#tick(this.#step / 1000); steps++; }
    return steps;
  }
  #tick(dt) {
    this.#time += this.#step;
    if (!this.#active.size) return;
    const incoming = new Map(), next = new Map();
    // Read previous-step neighbours only: Set insertion order cannot change fire.
    for (const key of this.#active) {
      const old = this.#cells.get(key), cell = { ...old };
      cell.frost = Math.max(0, cell.frost - dt * .055);
      if (cell.frost > .2) cell.heat = Math.max(0, cell.heat - dt * 4);
      if (cell.heat > .1 && cell.fuel > .015 && cell.frost <= .2) {
        const consumed = Math.min(cell.fuel, dt * (.12 + .12 * cell.heat));
        cell.fuel -= consumed; cell.scorch = Math.max(cell.scorch, 1 - cell.fuel); cell.growth = Math.max(0, cell.growth - consumed);
        cell.heat = clamp(cell.heat + dt * 1.1);
        if (old.heat > .55 && old.fuel > .08) for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const x = cell.x + dx, z = cell.z + dz, neighbourKey = keyOf(x, z), neighbour = this.#cells.get(neighbourKey);
          if (neighbour && (neighbour.fuel <= .02 || neighbour.frost > .2)) continue;
          const contribution = dt * .9 * old.heat;
          const previous = incoming.get(neighbourKey);
          incoming.set(neighbourKey, { x, z, heat: (previous?.heat ?? 0) + contribution });
        }
      } else cell.heat = Math.max(0, cell.heat - dt * .65);
      if (cell.heat < .0001) cell.heat = 0;
      if (cell.frost < .0001) cell.frost = 0;
      next.set(key, cell);
    }
    let allocated = this.#cells.size, running = [...next.values()].filter(active).length;
    for (const [key, amount] of [...incoming].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
      let cell = next.get(key) ?? this.#cells.get(key);
      if (!cell) {
        if (allocated >= this.#max || running >= this.#maxActive) { this.#saturated = true; continue; }
        cell = { ...empty(), x: amount.x, z: amount.z };
        allocated++;
      }
      if (cell.fuel <= .02 || cell.frost > .2) continue;
      if (!active(cell)) { if (running >= this.#maxActive) { this.#saturated = true; continue; } running++; }
      cell = { ...cell, heat: clamp(cell.heat + amount.heat) };
      // A very small neighbour heat must survive until more heat arrives.
      next.set(key, cell);
    }
    // Guard the total active budget before accepting new propagating cells.
    let activeCount = this.#active.size;
    for (const [key, cell] of next) {
      const wasActive = this.#active.has(key);
      if (active(cell) && !wasActive && activeCount >= this.#maxActive) { this.#saturated = true; continue; }
      this.#cells.set(key, cell);
      if (active(cell)) { this.#active.add(key); if (!wasActive) activeCount++; }
      else if (this.#active.delete(key)) activeCount--;
    }
    this.#revision++;
  }
  textureWindow(x, z, size = 128) {
    this.#open(); if (!Number.isSafeInteger(size) || size < 4 || size > 512) throw new RangeError('Invalid surface texture size');
    const ix = this.#index(x) - Math.floor(size / 2), iz = this.#index(z) - Math.floor(size / 2);
    const old = this.#window;
    if (old && old.ix === ix && old.iz === iz && old.size === size && old.revision === this.#revision) return old;
    const data = old?.size === size ? old.data : new Uint8Array(size * size * 4);
    data.fill(0);
    for (const cell of this.#cells.values()) {
      const dx = cell.x - ix, dz = cell.z - iz; if (dx < 0 || dz < 0 || dx >= size || dz >= size) continue;
      const offset = (dz * size + dx) * 4;
      data[offset] = Math.round(cell.scorch * 255); data[offset + 1] = Math.round(cell.frost * 255);
      data[offset + 2] = Math.round(cell.heat * 255); data[offset + 3] = Math.round(cell.growth * 255);
    }
    return this.#window = { ix, iz, size, origin: [ix * this.#cell, iz * this.#cell], cellSize: this.#cell, data, revision: this.#revision };
  }
  burning(limit = Math.min(64, this.#maxActive)) {
    this.#open(); if (!Number.isSafeInteger(limit) || limit < 0 || limit > this.#maxActive) throw new RangeError('Invalid flame count');
    return [...this.#active].map(key => this.#cells.get(key)).filter(cell => cell.heat > .25 && cell.fuel > .01 && cell.frost < .3)
      .slice(0, limit).map(cell => ({ x: (cell.x + .5) * this.#cell, z: (cell.z + .5) * this.#cell, heat: cell.heat, fuel: cell.fuel }));
  }
  serialize() {
    this.#open(); return { schema: 1, cellSize: this.#cell, timeMs: this.#time, pendingMs: this.#carry,
      cells: [...this.#cells.values()].map(({ x, z, fuel, scorch, heat, frost, growth }) => [x, z, fuel, scorch, heat, frost, growth]) };
  }
  restore(snapshot) {
    this.#open();
    if (!snapshot || snapshot.schema !== 1 || snapshot.cellSize !== this.#cell || !Number.isFinite(snapshot.timeMs) || snapshot.timeMs < 0 || !Array.isArray(snapshot.cells) || snapshot.cells.length > this.#max) throw new TypeError('Incompatible surface snapshot');
    const pending = snapshot.pendingMs ?? 0;
    if (!Number.isFinite(pending) || pending < 0 || pending >= this.#step) throw new TypeError('Invalid surface pending time');
    const cells = new Map(), running = new Set();
    for (const row of snapshot.cells) {
      if (!Array.isArray(row) || row.length !== 7 || row.some(value => !Number.isFinite(value)) || !row.slice(0, 2).every(Number.isSafeInteger) || row.slice(0, 2).some(value => Math.abs(value) > Number.MAX_SAFE_INTEGER - 1024) || row.slice(2).some(value => value < 0 || value > 1)) throw new TypeError('Invalid surface snapshot cell');
      const [x, z, fuel, scorch, heat, frost, growth] = row, key = keyOf(x, z), cell = { x, z, fuel, scorch, heat, frost, growth };
      if (cells.has(key)) throw new TypeError('Duplicate surface snapshot cell');
      cells.set(key, cell); if (active(cell)) running.add(key);
    }
    if (running.size > this.#maxActive) throw new RangeError('Snapshot exceeds active budget');
    this.#cells = cells; this.#active = running; this.#time = snapshot.timeMs; this.#carry = pending; this.#revision++; this.#saturated = false;
  }
  snapshot() { return { cells: this.#cells.size, active: this.#active.size, maxCells: this.#max, maxActive: this.#maxActive, timeMs: this.#time, revision: this.#revision, saturated: this.#saturated, textureBytes: this.#window?.data.byteLength ?? 0, closed: this.#closed }; }
  clear() { this.#open(); this.#cells.clear(); this.#active.clear(); this.#carry = 0; this.#revision++; this.#saturated = false; }
  dispose() { if (this.#closed) return; this.clear(); this.#window = null; this.#closed = true; }
}
