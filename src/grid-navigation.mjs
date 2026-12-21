// Integer-grid, four-way paths. Obstacles are inflated by the actor's radius;
// changing them invalidates routes without introducing a second update loop.
export class GridNavigation {
  constructor({
    minX = -16,
    maxX = 16,
    minZ = -8,
    maxZ = 12,
    cell = 1,
    radius = 0.28,
    obstacles = [],
  } = {}) {
    if (
      ![minX, maxX, minZ, maxZ, cell, radius].every(Number.isFinite) ||
      maxX <= minX ||
      maxZ <= minZ ||
      cell <= 0 ||
      radius < 0
    )
      throw Error("Invalid navigation bounds");
    Object.assign(this, { minX, maxX, minZ, maxZ, cell, radius });
    this.width = Math.floor((maxX - minX) / cell) + 1;
    this.height = Math.floor((maxZ - minZ) / cell) + 1;
    if (this.width * this.height > 65536)
      throw Error("Navigation grid exceeds budget");
    this.revision = 0;
    this.setObstacles(obstacles);
  }
  setObstacles(obstacles) {
    if (
      !Array.isArray(obstacles) ||
      obstacles.some(
        (o) =>
          ![o.x, o.z, o.width, o.depth].every(Number.isFinite) ||
          o.width <= 0 ||
          o.depth <= 0,
      )
    )
      throw Error("Invalid obstacles");
    this.obstacles = obstacles.map((o) => ({ ...o }));
    this.revision++;
  }
  clear(x, z) {
    return (
      Number.isFinite(x) &&
      Number.isFinite(z) &&
      x >= this.minX &&
      x <= this.maxX &&
      z >= this.minZ &&
      z <= this.maxZ &&
      !this.obstacles.some(
        (o) =>
          Math.abs(x - o.x) <= o.width / 2 + this.radius &&
          Math.abs(z - o.z) <= o.depth / 2 + this.radius,
      )
    );
  }
  nearest(point, { maxDistance = 3, from } = {}) {
    if (
      !point ||
      ![point.x, point.z, maxDistance].every(Number.isFinite) ||
      maxDistance < 0 ||
      (from && ![from.x, from.z].every(Number.isFinite))
    )
      throw Error("Invalid navigation destination");
    if (this.clear(point.x, point.z) && (!from || this.path(from, point)))
      return { x: point.x, z: point.z };
    const candidates = [];
    for (
      let z = Math.max(
        0,
        Math.ceil((point.z - maxDistance - this.minZ) / this.cell),
      );
      z <=
      Math.min(
        this.height - 1,
        Math.floor((point.z + maxDistance - this.minZ) / this.cell),
      );
      z++
    )
      for (
        let x = Math.max(
          0,
          Math.ceil((point.x - maxDistance - this.minX) / this.cell),
        );
        x <=
        Math.min(
          this.width - 1,
          Math.floor((point.x + maxDistance - this.minX) / this.cell),
        );
        x++
      ) {
        const p = {
            x: this.minX + x * this.cell,
            z: this.minZ + z * this.cell,
          },
          d = Math.hypot(p.x - point.x, p.z - point.z);
        if (d <= maxDistance && this.clear(p.x, p.z))
          candidates.push({ ...p, d });
      }
    candidates.sort(
      (a, b) =>
        a.d - b.d ||
        (from
          ? Math.hypot(a.x - from.x, a.z - from.z) -
            Math.hypot(b.x - from.x, b.z - from.z)
          : 0),
    );
    for (const p of candidates)
      if (!from || this.path(from, p)) return { x: p.x, z: p.z };
    return null;
  }
  // Test the complete line against each inflated rectangle, including grazing
  // corners between two grid samples. The exact same rule governs route and motion.
  segment(a, b) {
    if (!this.clear(a.x, a.z) || !this.clear(b.x, b.z)) return false;
    const dx = b.x - a.x,
      dz = b.z - a.z;
    for (const o of this.obstacles) {
      const halfX = o.width / 2 + this.radius,
        halfZ = o.depth / 2 + this.radius;
      const x0 = o.x - halfX,
        x1 = o.x + halfX,
        z0 = o.z - halfZ,
        z1 = o.z + halfZ;
      if (
        Math.max(a.x, b.x) < x0 ||
        Math.min(a.x, b.x) > x1 ||
        Math.max(a.z, b.z) < z0 ||
        Math.min(a.z, b.z) > z1
      )
        continue;
      // The broad-phase sum can round a clear point back onto a wall (e.g.
      // -4.8 - .4). Match clear() for endpoints that share a separating axis.
      if (
        Math.min(a.x - o.x, b.x - o.x) > halfX ||
        Math.max(a.x - o.x, b.x - o.x) < -halfX ||
        Math.min(a.z - o.z, b.z - o.z) > halfZ ||
        Math.max(a.z - o.z, b.z - o.z) < -halfZ
      )
        continue;
      if (!dx || !dz) return false;
      const tx = (x0 - a.x) / dx,
        ux = (x1 - a.x) / dx,
        tz = (z0 - a.z) / dz,
        uz = (z1 - a.z) / dz;
      if (
        Math.max(0, Math.min(tx, ux), Math.min(tz, uz)) <=
        Math.min(1, Math.max(tx, ux), Math.max(tz, uz))
      )
        return false;
    }
    return true;
  }
  // A save or an older movement step may leave feet millimetres inside an
  // edge. Only release shallow overlaps, never teleport across a sealed wall.
  releaseEdge(actor, limit = 0.1) {
    if (this.clear(actor.x, actor.z)) return false;
    const choices = [];
    for (const o of this.obstacles) {
      const dx = o.width / 2 + this.radius,
        dz = o.depth / 2 + this.radius;
      if (Math.abs(actor.x - o.x) > dx || Math.abs(actor.z - o.z) > dz)
        continue;
      for (const sign of [-1, 1])
        choices.push(
          { x: o.x + sign * (dx + 0.005), z: actor.z },
          { x: actor.x, z: o.z + sign * (dz + 0.005) },
        );
    }
    const d = (p) => Math.hypot(p.x - actor.x, p.z - actor.z);
    const point = choices
      .filter((p) => d(p) <= limit && this.clear(p.x, p.z))
      .sort((a, b) => d(a) - d(b))[0];
    if (!point) return false;
    Object.assign(actor, point, { route: null, routeKey: null });
    return true;
  }
  path(from, to) {
    if (!this.clear(from.x, from.z) || !this.clear(to.x, to.z)) return null;
    if (this.segment(from, to)) return [{ x: to.x, z: to.z }];
    const point = (id) => ({
      x: this.minX + (id % this.width) * this.cell,
      z: this.minZ + Math.floor(id / this.width) * this.cell,
    });
    const closest = (p) => {
      let best = -1,
        distance = Infinity;
      for (
        let z = Math.max(0, Math.floor((p.z - this.minZ) / this.cell) - 2);
        z <=
        Math.min(this.height - 1, Math.ceil((p.z - this.minZ) / this.cell) + 2);
        z++
      )
        for (
          let x = Math.max(0, Math.floor((p.x - this.minX) / this.cell) - 2);
          x <=
          Math.min(
            this.width - 1,
            Math.ceil((p.x - this.minX) / this.cell) + 2,
          );
          x++
        ) {
          const id = z * this.width + x,
            q = point(id),
            d = Math.hypot(q.x - p.x, q.z - p.z);
          if (d < distance && this.segment(p, q)) {
            best = id;
            distance = d;
          }
        }
      return best;
    };
    const start = closest(from),
      end = closest(to);
    if (start < 0 || end < 0) return null;
    const previous = new Int32Array(this.width * this.height).fill(-2),
      queue = [start];
    previous[start] = -1;
    for (
      let cursor = 0;
      cursor < queue.length && previous[end] === -2;
      cursor++
    ) {
      const id = queue[cursor],
        x = id % this.width,
        z = Math.floor(id / this.width);
      for (const [nx, nz] of [
        [x - 1, z],
        [x + 1, z],
        [x, z - 1],
        [x, z + 1],
      ]) {
        if (nx < 0 || nx >= this.width || nz < 0 || nz >= this.height) continue;
        const next = nz * this.width + nx;
        if (previous[next] !== -2 || !this.segment(point(id), point(next)))
          continue;
        previous[next] = id;
        queue.push(next);
      }
    }
    if (previous[end] === -2) return null;
    const result = [{ x: to.x, z: to.z }];
    for (let id = end; id >= 0; id = previous[id]) result.push(point(id));
    result.reverse();
    return result;
  }
  move(actor, to, distance, shorten = null) {
    if (!Number.isFinite(distance) || distance < 0)
      throw Error("Invalid movement distance");
    const signature = to.x + ":" + to.z + ":" + this.revision;
    if (actor.routeKey !== signature) {
      actor.route = this.path(actor, to);
      if (shorten && actor.route)
        actor.route = shorten(this, actor, actor.route) ?? actor.route;
      actor.routeKey = signature;
    }
    if (!actor.route) return false;
    while (distance > 0 && actor.route.length) {
      const next = actor.route[0],
        dx = next.x - actor.x,
        dz = next.z - actor.z,
        len = Math.hypot(dx, dz);
      if (!this.segment(actor, next)) {
        actor.routeKey = null;
        actor.route = null;
        return false;
      }
      if (len <= distance) {
        actor.x = next.x;
        actor.z = next.z;
        actor.route.shift();
        distance -= len;
      } else {
        actor.x += (dx / len) * distance;
        actor.z += (dz / len) * distance;
        distance = 0;
      }
    }
    return actor.route.length === 0;
  }
}
