// A bounded, caller-pumped residency queue. Generated data and persistent world
// changes have separate lifetimes. No async thread, timer or rendering loop.
function integer(value, name) {
  if (!Number.isSafeInteger(value)) throw new TypeError(`Invalid ${name}`);
  return value;
}
export function chunkKey(x, z) { return `${integer(x, 'chunk x')},${integer(z, 'chunk z')}`; }
export function coordinateSeed(seed, x, z) {
  const text = `${String(seed)}:${chunkKey(x, z)}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}
export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
export class ChunkStream {
  #cache = new Map(); #wanted = new Map(); #pending = []; #errors = new Map();
  #bytes = 0; #closed = false; #generate; #destroy; #seed; #size; #count; #budget;
  constructor({ generate, destroy = () => {}, seed = 1, chunkSize = 24, maxChunks = 25, maxBytes = 8 * 1024 * 1024 } = {}) {
    if (typeof generate !== 'function' || typeof destroy !== 'function' || !Number.isFinite(chunkSize) || chunkSize <= 0 || !Number.isSafeInteger(maxChunks) || maxChunks < 1 || !Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError('Invalid chunk stream configuration');
    this.#generate = generate; this.#destroy = destroy; this.#seed = String(seed);
    this.#size = chunkSize; this.#count = maxChunks; this.#budget = maxBytes;
  }
  #open() { if (this.#closed) throw new Error('Chunk stream disposed'); }
  focus(x, z, radius = 1) {
    this.#open();
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isSafeInteger(radius) || radius < 0 || (2 * radius + 1) ** 2 > this.#count) throw new RangeError('Focus region exceeds chunk capacity');
    const cx = integer(Math.floor(x / this.#size), 'focus x'), cz = integer(Math.floor(z / this.#size), 'focus z');
    const wanted = new Map();
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      const px = integer(cx + dx, 'chunk x'), pz = integer(cz + dz, 'chunk z');
      wanted.set(chunkKey(px, pz), { x: px, z: pz, distance: dx * dx + dz * dz });
    }
    this.#wanted = wanted;
    for (const key of this.#errors.keys()) if (!wanted.has(key)) this.#errors.delete(key);
    this.#pending = [...wanted].filter(([key]) => !this.#cache.has(key) && !this.#errors.has(key)).sort((a, b) => a[1].distance - b[1].distance);
    // Touch visible data so old offscreen chunks are evicted first.
    for (const key of wanted.keys()) if (this.#cache.has(key)) { const entry = this.#cache.get(key); this.#cache.delete(key); this.#cache.set(key, entry); }
    return this.snapshot();
  }
  get(x, z) {
    this.#open(); const key = chunkKey(x, z), entry = this.#cache.get(key);
    if (!entry) return undefined;
    this.#cache.delete(key); this.#cache.set(key, entry); return entry.value;
  }
  #drop(key) {
    const entry = this.#cache.get(key); this.#cache.delete(key); this.#bytes -= entry.bytes;
    this.#destroy(entry.value);
  }
  pump(maxJobs = 1) {
    this.#open(); integer(maxJobs, 'job count'); if (maxJobs < 0 || maxJobs > this.#count) throw new RangeError('Invalid chunk job budget');
    let completed = 0;
    for (let i = 0; i < maxJobs && this.#pending.length; i++) {
      const [key, at] = this.#pending.shift(); let generated;
      try {
        const seed = coordinateSeed(this.#seed, at.x, at.z);
        generated = this.#generate({ x: at.x, z: at.z, chunkSize: this.#size, seed, random: seededRandom(seed) });
        if (!generated || typeof generated !== 'object' || typeof generated.then === 'function' || !Object.hasOwn(generated, 'value') || !Number.isSafeInteger(generated.bytes) || generated.bytes < 0) throw new TypeError('Generator must return synchronous {value, bytes}');
        if (generated.bytes > this.#budget) throw new RangeError('Chunk exceeds byte budget');
        while (this.#cache.size >= this.#count || this.#bytes + generated.bytes > this.#budget) {
          const victim = [...this.#cache.keys()].find(candidate => !this.#wanted.has(candidate));
          if (victim === undefined) throw new RangeError('Visible chunks exceed byte budget');
          this.#drop(victim);
        }
        this.#cache.set(key, generated); this.#bytes += generated.bytes; completed++;
      } catch (error) {
        if (generated && Object.hasOwn(generated, 'value')) try { this.#destroy(generated.value); } catch {}
        this.#errors.set(key, String(error?.message ?? error));
      }
    }
    return completed;
  }
  retry(x, z) {
    this.#open(); const key = chunkKey(x, z);
    if (!this.#wanted.has(key) || !this.#errors.delete(key)) return false;
    this.#pending.push([key, this.#wanted.get(key)]); return true;
  }
  visible() { this.#open(); return [...this.#wanted.keys()].filter(key => this.#cache.has(key)).map(key => ({ key, value: this.#cache.get(key).value })); }
  snapshot() { return { resident: this.#cache.size, bytes: this.#bytes, pending: this.#pending.length, ready: [...this.#wanted.keys()].filter(key => this.#cache.has(key)).length, wanted: this.#wanted.size, errors: [...this.#errors].map(([key, message]) => ({ key, message })), closed: this.#closed }; }
  dispose() {
    if (this.#closed) return; this.#closed = true; const errors = [];
    for (const key of [...this.#cache.keys()]) try { this.#drop(key); } catch (error) { errors.push(error); }
    this.#cache.clear(); this.#wanted.clear(); this.#errors.clear(); this.#pending = []; this.#bytes = 0;
    if (errors.length) throw new AggregateError(errors, 'Chunk cleanup failed');
  }
}
