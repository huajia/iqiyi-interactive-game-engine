// Authored parts and support connectivity, not a rigid-body/joint solver.
const vector = value => {
  if (!Array.isArray(value) || value.length !== 3 || Array.from(value).some(v => !Number.isFinite(v))) throw new TypeError('Invalid structure vector');
  return [...value];
};
export class BreakableStructure {
  #pieces; #links = new Map(); #health = new Map(); #closed = false; #revision = 0;
  constructor({ pieces, links } = {}) {
    if (!Array.isArray(pieces) || !pieces.length || pieces.length > 512 || !Array.isArray(links) || links.length > 4096) throw new TypeError('Invalid structure budget');
    this.#pieces = new Map();
    for (const piece of pieces) {
      if (!piece || typeof piece.id !== 'string' || !piece.id || this.#pieces.has(piece.id)) throw new TypeError('Invalid structure piece id');
      const center = vector(piece.center), size = vector(piece.size), health = piece.health ?? 1;
      if (size.some(v => v <= 0) || !Number.isFinite(health) || health <= 0 || (piece.anchored !== undefined && typeof piece.anchored !== 'boolean')) throw new TypeError('Invalid structure piece');
      this.#pieces.set(piece.id, { id: piece.id, center, size, anchored: piece.anchored ?? false, health, data: piece.data });
      this.#health.set(piece.id, health); this.#links.set(piece.id, new Set());
    }
    for (const pair of links) {
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] || pair.some(id => !this.#pieces.has(id))) throw new TypeError('Invalid support edge');
      this.#links.get(pair[0]).add(pair[1]); this.#links.get(pair[1]).add(pair[0]);
    }
    if (this.#supported(this.#health).size !== pieces.length) throw new TypeError('All initial pieces must connect to an anchor');
  }
  #open() { if (this.#closed) throw new Error('Structure disposed'); }
  #supported(health) {
    const reached = new Set(), queue = [];
    for (const piece of this.#pieces.values()) if (piece.anchored && health.get(piece.id) > 0) { reached.add(piece.id); queue.push(piece.id); }
    for (let i = 0; i < queue.length; i++) for (const next of this.#links.get(queue[i])) if (!reached.has(next) && health.get(next) > 0) { reached.add(next); queue.push(next); }
    return reached;
  }
  blast({ center, radius, power } = {}) {
    this.#open(); const at = vector(center);
    if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(power) || power <= 0) throw new TypeError('Invalid structural impulse');
    const next = new Map(this.#health), direct = new Set();
    for (const piece of this.#pieces.values()) {
      if (next.get(piece.id) <= 0) continue;
      const distance = Math.hypot(...piece.center.map((value, i) => Math.max(0, Math.abs(value - at[i]) - piece.size[i] / 2)));
      if (distance >= radius) continue;
      const value = Math.max(0, next.get(piece.id) - power * (1 - distance / radius));
      next.set(piece.id, value); if (value === 0) direct.add(piece.id);
    }
    const supported = this.#supported(next), detached = [];
    for (const piece of this.#pieces.values()) {
      if (this.#health.get(piece.id) <= 0 || (next.get(piece.id) > 0 && supported.has(piece.id))) continue;
      next.set(piece.id, 0); detached.push({ ...piece, center: [...piece.center], size: [...piece.size], cause: direct.has(piece.id) ? 'impact' : 'unsupported' });
    }
    if ([...next].some(([id, health]) => health !== this.#health.get(id))) this.#revision++;
    this.#health = next; return detached;
  }
  pieces() { this.#open(); return [...this.#pieces.values()].filter(piece => this.#health.get(piece.id) > 0).map(piece => ({ ...piece, center: [...piece.center], size: [...piece.size], remaining: this.#health.get(piece.id) / piece.health })); }
  serialize() { this.#open(); return { schema: 1, health: [...this.#health] }; }
  restore(snapshot) {
    this.#open(); if (snapshot?.schema !== 1 || !Array.isArray(snapshot.health) || snapshot.health.length !== this.#pieces.size) throw new TypeError('Incompatible structure snapshot');
    const health = new Map();
    for (const pair of snapshot.health) {
      if (!Array.isArray(pair) || pair.length !== 2 || !this.#pieces.has(pair[0]) || health.has(pair[0]) || !Number.isFinite(pair[1]) || pair[1] < 0 || pair[1] > this.#pieces.get(pair[0]).health) throw new TypeError('Invalid structure snapshot');
      health.set(...pair);
    }
    const supported = this.#supported(health);
    if ([...health].some(([id, hp]) => hp > 0 && !supported.has(id))) throw new TypeError('Snapshot contains unsupported living pieces');
    this.#health = health; this.#revision++;
  }
  snapshot() { return { total: this.#pieces.size, remaining: [...this.#health.values()].filter(hp => hp > 0).length, revision: this.#revision, closed: this.#closed }; }
  reset() { this.#open(); for (const piece of this.#pieces.values()) this.#health.set(piece.id, piece.health); this.#revision++; }
  dispose() { if (this.#closed) return; this.#health.clear(); this.#links.clear(); this.#pieces.clear(); this.#closed = true; }
}
