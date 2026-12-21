// A synchronous LRU for decoded assets. Active leases survive eviction and shutdown.
export class ResidentCache {
  constructor({
    maxBytes,
    destroy = (v) => v.dispose?.(),
    onError = () => {},
  } = {}) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
      throw Error("Invalid cache budget");
    Object.assign(this, { maxBytes, destroy, onError });
    this.rows = new Map();
    this.bytes = 0;
    this.peak = 0;
    this.evictions = 0;
    this.closed = false;
  }
  remove(row) {
    this.rows.delete(row.key);
    this.bytes -= row.bytes;
    this.evictions++;
    try {
      this.destroy(row.value);
    } catch (error) {
      this.onError(error);
    }
  }
  trim(target = 0) {
    if (!Number.isSafeInteger(target) || target < 0)
      throw Error("Invalid trim target");
    for (const row of this.rows.values()) {
      if (this.bytes <= target) break;
      if (!row.refs) this.remove(row);
    }
    return this.bytes;
  }
  acquire(key, bytes, make) {
    if (this.closed || !Number.isSafeInteger(bytes) || bytes < 1)
      throw Error("Invalid cache request");
    let row = this.rows.get(key);
    if (row) {
      if (row.bytes !== bytes) throw Error("Asset revision mismatch");
      this.rows.delete(key);
    } else {
      if (bytes > this.maxBytes) return null;
      if (this.bytes + bytes > this.maxBytes) {
        let pinned = 0;
        for (const r of this.rows.values()) if (r.refs) pinned += r.bytes;
        if (pinned + bytes > this.maxBytes) return null;
        this.trim(this.maxBytes - bytes);
      }
      const value = make();
      if (value == null || typeof value.then === "function")
        throw Error("Expected a decoded asset");
      row = { key, value, bytes, refs: 0 };
      this.bytes += bytes;
      this.peak = Math.max(this.peak, this.bytes);
    }
    this.rows.set(key, row);
    row.refs++;
    let active = true;
    return {
      value: row.value,
      release: () => {
        if (!active) return false;
        active = false;
        if (--row.refs === 0 && this.closed) this.remove(row);
        return true;
      },
    };
  }
  snapshot() {
    let pinned = 0;
    for (const r of this.rows.values()) if (r.refs) pinned += r.bytes;
    return {
      count: this.rows.size,
      bytes: this.bytes,
      pinned,
      peak: this.peak,
      evictions: this.evictions,
      limit: this.maxBytes,
    };
  }
  dispose() {
    this.closed = true;
    this.trim();
  }
}
