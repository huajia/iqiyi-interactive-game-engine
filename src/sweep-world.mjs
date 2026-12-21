// Continuous collision with static compound outlines. X/Y may also be map X/Z.
// Each segment is a capsule. A zero-length capsule is a circular bumper.
const finite = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const eps = 1e-8;
function impact(s, p, delta, radius) {
  const vx = delta.x,
    vy = delta.y,
    speed2 = vx * vx + vy * vy,
    r = radius + s.radius;
  const x = p.x - s.a.x,
    y = p.y - s.a.y;
  const u = Math.max(0, Math.min(s.length, x * s.tx + y * s.ty));
  const dx = x - u * s.tx,
    dy = y - u * s.ty,
    dist = Math.hypot(dx, dy);
  if (dist < r - eps) {
    const speed = Math.sqrt(speed2);
    return {
      t: 0,
      nx: dist > eps ? dx / dist : speed > eps ? -vx / speed : 1,
      ny: dist > eps ? dy / dist : speed > eps ? -vy / speed : 0,
      depth: r - dist,
    };
  }
  if (speed2 < eps * eps) return null;
  let hit = null;
  if (s.length) {
    const n = -x * s.ty + y * s.tx,
      sign = n < 0 ? -1 : 1,
      dn = -vx * s.ty + vy * s.tx;
    if (dn * sign < -eps) {
      const t = (sign * r - n) / dn;
      const at = (x + vx * t) * s.tx + (y + vy * t) * s.ty;
      if (t >= -eps && t <= 1 && at >= 0 && at <= s.length)
        hit = {
          t: Math.max(0, t),
          nx: -s.ty * sign,
          ny: s.tx * sign,
          depth: 0,
        };
    }
  }
  for (const endpoint of s.ends) {
    const ax = p.x - endpoint.x,
      ay = p.y - endpoint.y,
      b = ax * vx + ay * vy,
      c = ax * ax + ay * ay - r * r;
    const d = b * b - speed2 * c;
    if (b >= 0 || d <= 0) continue;
    const t = c / (-b + Math.sqrt(d));
    if (t < -eps || t > 1 || (hit && t >= hit.t)) continue;
    const hx = ax + t * vx,
      hy = ay + t * vy,
      size = Math.hypot(hx, hy);
    if (size > eps)
      hit = { t: Math.max(0, t), nx: hx / size, ny: hy / size, depth: 0 };
  }
  return hit;
}
export class SweepWorld {
  constructor({ cellSize = 64, maxCells = 16384 } = {}) {
    if (
      !Number.isFinite(cellSize) ||
      cellSize <= 0 ||
      !Number.isSafeInteger(maxCells) ||
      maxCells < 1 ||
      maxCells > 1000000
    )
      throw Error("Invalid spatial grid");
    this.size = cellSize;
    this.maxCells = maxCells;
    this.grid = new Map();
    this.objects = new Map();
    this.tests = 0;
  }
  keys(a, b, r) {
    const x = Math.floor((Math.min(a.x, b.x) - r) / this.size),
      y = Math.floor((Math.min(a.y, b.y) - r) / this.size);
    const right = Math.floor((Math.max(a.x, b.x) + r) / this.size),
      bottom = Math.floor((Math.max(a.y, b.y) + r) / this.size);
    if (
      ![x, y, right, bottom].every(Number.isSafeInteger) ||
      (right - x + 1) * (bottom - y + 1) > this.maxCells
    )
      throw Error("Excessive spatial range");
    const keys = [];
    for (let i = x; i <= right; i++)
      for (let j = y; j <= bottom; j++) keys.push(i + "," + j);
    return keys;
  }
  set(id, segments) {
    if (
      id == null ||
      !Array.isArray(segments) ||
      !segments.length ||
      segments.length > 4096
    )
      throw Error("Invalid compound body");
    let used = 0;
    const rows = segments.map(({ a, b = a, radius = 0, bounce = 1 }, part) => {
      if (
        !finite(a) ||
        !finite(b) ||
        !Number.isFinite(radius) ||
        radius < 0 ||
        !Number.isFinite(bounce) ||
        bounce < 0 ||
        bounce > 1
      )
        throw Error("Invalid segment");
      const length = Math.hypot(b.x - a.x, b.y - a.y),
        keys = this.keys(a, b, radius);
      if (!Number.isFinite(length) || (used += keys.length) > this.maxCells)
        throw Error("Compound exceeds grid budget");
      const ends = length ? [{ ...a }, { ...b }] : [{ ...a }];
      return {
        id,
        part,
        a: ends[0],
        ends,
        radius,
        bounce,
        length,
        tx: (b.x - a.x) / (length || 1),
        ty: (b.y - a.y) / (length || 1),
        keys,
      };
    });
    this.remove(id);
    this.objects.set(id, rows);
    for (const row of rows)
      for (const key of row.keys) {
        if (!this.grid.has(key)) this.grid.set(key, new Set());
        this.grid.get(key).add(row);
      }
  }
  remove(id) {
    const rows = this.objects.get(id);
    if (!rows) return false;
    for (const row of rows)
      for (const key of row.keys) {
        const cell = this.grid.get(key);
        cell.delete(row);
        if (!cell.size) this.grid.delete(key);
      }
    return this.objects.delete(id);
  }
  cast(p, delta, radius) {
    if (!finite(p) || !finite(delta) || !Number.isFinite(radius) || radius <= 0)
      throw Error("Invalid sweep");
    const seen = new Set();
    let best = null;
    for (const key of this.keys(
      p,
      { x: p.x + delta.x, y: p.y + delta.y },
      radius,
    )) {
      const cell = this.grid.get(key);
      if (!cell) continue;
      for (const s of cell) {
        if (seen.has(s)) continue;
        seen.add(s);
        this.tests++;
        const hit = impact(s, p, delta, radius);
        if (
          hit &&
          (!best ||
            hit.t < best.t ||
            (hit.t === best.t && hit.depth > best.depth))
        )
          best = { ...hit, id: s.id, part: s.part, bounce: s.bounce };
      }
    }
    return best;
  }
  step(body, seconds, { limit = 8, restitution = 1 } = {}) {
    if (
      !finite(body) ||
      !Number.isFinite(body.vx) ||
      !Number.isFinite(body.vy) ||
      !(body.radius > 0) ||
      !Number.isFinite(body.radius) ||
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 64 ||
      !Number.isFinite(restitution) ||
      restitution < 0 ||
      restitution > 1
    )
      throw Error("Invalid motion step");
    const contacts = [];
    let remain = seconds;
    for (let i = 0; i < limit && remain > eps; i++) {
      const delta = { x: body.vx * remain, y: body.vy * remain };
      const hit = this.cast(body, delta, body.radius);
      const t = hit?.t ?? 1;
      body.x += delta.x * t;
      body.y += delta.y * t;
      remain *= 1 - t;
      if (!hit) break;
      const { nx, ny } = hit,
        projection = nx * body.vx + ny * body.vy;
      body.x += nx * (hit.depth + eps);
      body.y += ny * (hit.depth + eps);
      if (projection < 0) {
        const impulse = projection * (1 + restitution * hit.bounce);
        body.vx -= nx * impulse;
        body.vy -= ny * impulse;
        contacts.push({
          ...hit,
          at: seconds - remain,
          x: body.x - nx * body.radius,
          y: body.y - ny * body.radius,
          speed: -projection,
        });
      }
    }
    return { contacts, unconsumed: remain };
  }
  clear() {
    this.grid.clear();
    this.objects.clear();
    this.tests = 0;
  }
}
