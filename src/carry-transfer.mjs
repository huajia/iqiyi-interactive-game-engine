// Timed visual transfers never own resources. Their events follow committed
// stock changes; missing/expired animation cannot lose or duplicate an item.
export class CarryTransfers {
  constructor({ duration = 0.42, stagger = 0.075, maxFlights = 160 } = {}) {
    if (
      ![duration, stagger].every(Number.isFinite) ||
      duration <= 0 ||
      stagger < 0 ||
      !Number.isInteger(maxFlights) ||
      maxFlights < 1
    )
      throw Error("Invalid carry timing");
    Object.assign(this, { duration, stagger, maxFlights });
    this.time = 0;
    this.serial = 0;
    this.flights = [];
    this.arrivals = new Map();
    this.finished = [];
  }
  clear() {
    this.flights = [];
    this.arrivals.clear();
    this.finished = [];
    this.time = 0;
  }
  queue({
    actorId,
    item,
    visualItem,
    count = 1,
    kind = "pickup",
    position,
    base = 0,
    origin,
    duration = this.duration,
    arc,
    targetId,
    stationId,
    recipientId,
  } = {}) {
    if (
      typeof actorId !== "string" ||
      !actorId ||
      typeof item !== "string" ||
      !Number.isSafeInteger(count) ||
      count < 1 ||
      !["pickup", "drop"].includes(kind) ||
      !position ||
      ![position.x, position.y, position.z].every(Number.isFinite) ||
      !Number.isInteger(base) ||
      base < 0 ||
      (origin && ![origin.x, origin.y, origin.z].every(Number.isFinite)) ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 5 ||
      (arc !== undefined && (!Number.isFinite(arc) || arc < 0)) ||
      (targetId !== undefined && (typeof targetId !== "string" || !targetId))
    )
      throw Error("Invalid carrying transfer");
    if (
      [stationId, recipientId].some(
        (id) => id !== undefined && (typeof id !== "string" || !id),
      )
    )
      throw Error("Invalid transfer feedback target");
    const ids = [],
      room = Math.max(0, this.maxFlights - this.flights.length);
    for (let i = 0; i < Math.min(count, room); i++) {
      ids.push(++this.serial);
      const flight = {
        id: this.serial,
        actorId,
        item,
        kind,
        position: { ...position },
        slot: base + i,
        delay: i * this.stagger,
        elapsed: 0,
        duration,
      };
      if (visualItem !== undefined) {
        if (typeof visualItem !== "string") throw Error("Invalid visual item");
        flight.visualItem = visualItem;
      }
      if (origin) flight.origin = { ...origin };
      if (arc !== undefined) flight.arc = arc;
      if (targetId) flight.targetId = targetId;
      if (stationId) flight.stationId = stationId;
      if (recipientId) flight.recipientId = recipientId;
      this.flights.push(flight);
    }
    return ids;
  }
  advance(seconds, { paused = false } = {}) {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 1)
      throw Error("Invalid carrying delta");
    if (paused) return;
    this.time += seconds;
    this.flights = this.flights.filter((f) => {
      f.elapsed += seconds;
      if (f.elapsed >= f.delay + f.duration) {
        if (f.kind === "pickup") this.arrivals.set(f.actorId, this.time);
        const done = {
          id: f.id,
          actorId: f.actorId,
          item: f.item,
          kind: f.kind,
        };
        if (f.targetId) done.targetId = f.targetId;
        if (f.stationId) done.stationId = f.stationId;
        if (f.recipientId) done.recipientId = f.recipientId;
        done.position = { ...f.position };
        this.finished.push(done);
        if (this.finished.length > this.maxFlights * 2) this.finished.shift();
        return false;
      }
      return true;
    });
  }
  drainFinished() {
    return this.finished.splice(0);
  }
  view() {
    return this.flights.map((f) => ({
      ...f,
      ...(f.origin ? { origin: { ...f.origin } } : {}),
      position: { ...f.position },
      progress: Math.max(0, Math.min(1, (f.elapsed - f.delay) / f.duration)),
      visible: f.elapsed >= f.delay,
    }));
  }
  pending(actorId, item) {
    return this.flights.filter(
      (f) => f.actorId === actorId && f.item === item && f.kind === "pickup",
    ).length;
  }
  pendingVisual(actorId, item) {
    return this.flights.filter(
      (f) =>
        f.actorId === actorId &&
        (f.visualItem ?? f.item) === item &&
        f.kind === "pickup",
    ).length;
  }
  bounce(actorId) {
    const elapsed = this.time - (this.arrivals.get(actorId) ?? -100);
    return elapsed >= 0 && elapsed < 0.3
      ? Math.sin((elapsed / 0.3) * Math.PI) * Math.exp(-elapsed * 6) * 0.12
      : 0;
  }
}
export function carryArc(from, to, progress, { height = 0.65 } = {}) {
  if (
    !from ||
    !to ||
    ![from.x, from.y, from.z, to.x, to.y, to.z, progress, height].every(
      Number.isFinite,
    ) ||
    progress < 0 ||
    progress > 1 ||
    height < 0
  )
    throw Error("Invalid carrying arc");
  if (progress === 0) return { ...from };
  if (progress === 1) return { ...to };
  const t = progress * progress * (3 - 2 * progress);
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t + Math.sin(progress * Math.PI) * height,
    z: from.z + (to.z - from.z) * t,
  };
}
export function carryItemHeight(item) {
  item = item.replace(/-(q\d+|premium|signature)$/, "");
  return (
    {
      wood: 0.2,
      fruit: 0.37,
      juice: 0.49,
      drink: 0.49,
      fuel: 0.49,
      hot_latte: 0.49,
      iced_latte: 0.55,
      espresso: 0.39,
      milk: 0.43,
      ice: 0.29,
      bean: 0.36,
      bread: 0.32,
      meal: 0.32,
      flower: 0.51,
      bouquet: 0.51,
      linen: 0.15,
      dirty_linen: 0.15,
      room: 0.28,
      dirty_room: 0.28,
      coin: 0.31,
    }[item] ?? 0.31
  );
}
export function carryStackOffset(items, slot) {
  if (
    !items ||
    !Number.isSafeInteger(slot) ||
    slot < 0 ||
    Object.values(items).some((n) => !Number.isSafeInteger(n) || n < 0)
  )
    throw Error("Invalid carry stack");
  let remaining = slot,
    height = 0;
  for (const [item, count] of Object.entries(items)) {
    const used = Math.min(count, remaining);
    height += used * (carryItemHeight(item) + 0.015);
    remaining -= used;
    if (!remaining) break;
  }
  return { x: 0, y: height + remaining * 0.325, z: 0 };
}
