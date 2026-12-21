import { productBatch } from "./three-cargo-batch.mjs";
import { stockSlotPosition } from "./cargo-stock-anchor.mjs";
import {
  carryArc,
  carryStackOffset,
  carryItemHeight,
} from "./carry-transfer.mjs";
// Shared geometries/materials for shelves, hand stacks and travelling goods.
// Reuse objects across frames; rendering never mutates gameplay inventories.
export function createCarryVisuals(
  THREE,
  { look = null, batch = false, frustum = null, gradientMap = null } = {},
) {
  const batches = new Map(),
    unbatched = new Set();
  const root = new THREE.Group(),
    records = new Map(),
    customObjects = new WeakSet(),
    materials = new Map(),
    box = new THREE.BoxGeometry(1, 1, 1),
    cylinder = new THREE.CylinderGeometry(1, 1, 1, 10),
    ball = new THREE.SphereGeometry(1, 9, 7);
  let closed = false;
  // A supplied ramp is borrowed from the scene. Only the parent owns its texture.
  const mat = (color) => {
    if (!materials.has(color))
      materials.set(color, new THREE.MeshToonMaterial({ color, gradientMap }));
    return materials.get(color);
  };
  function release(record) {
    if (!record.group) return;
    record.group.removeFromParent();
    if (customObjects.delete(record.group))
      look?.release?.(record.group, record.item);
  }
  function create(item) {
    const custom = look?.create?.(THREE, item);
    if (custom) {
      customObjects.add(custom);
      root.add(custom);
      return custom;
    }
    const group = new THREE.Group();
    const part = (geo, color, scale, y = 0, x = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, mat(color));
      mesh.scale.set(...scale);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    if (["hot_latte", "iced_latte", "espresso"].includes(item)) {
      const cold = item === "iced_latte";
      part(cylinder, cold ? 0x91c8c5 : 0xe2ac78, [0.17, 0.32, 0.17], 0.12);
      part(cylinder, 0xf4e2c3, [0.18, 0.045, 0.18], 0.29);
      part(cylinder, cold ? 0xbbe4da : 0x866148, [0.135, 0.015, 0.135], 0.32);
      if (cold) {
        part(box, 0xf0efd2, [0.025, 0.24, 0.025], 0.39, 0.05);
        part(box, 0xe1f0e2, [0.08, 0.065, 0.08], 0.34, -0.04);
      }
    } else if (item === "milk") {
      part(box, 0xf7e8cc, [0.3, 0.36, 0.28], 0.12);
      part(box, 0x9bc5b5, [0.31, 0.13, 0.285], 0.09);
      part(box, 0xf8edce, [0.2, 0.08, 0.26], 0.34);
    } else if (item === "ice") {
      part(box, 0xb4e2d8, [0.28, 0.25, 0.28], 0.1);
      part(box, 0xdbefe3, [0.2, 0.025, 0.2], 0.24);
    } else if (item === "bean") {
      part(box, 0xc4a077, [0.37, 0.32, 0.26], 0.1);
      part(ball, 0x785638, [0.12, 0.08, 0.08], 0.13, 0, 0.14);
      part(box, 0xe1bd8b, [0.32, 0.04, 0.26], 0.29);
    } else if (item === "coin") {
      const coin = part(cylinder, 0xf0ca57, [0.15, 0.055, 0.15], 0.05);
      coin.rotation.x = Math.PI / 2;
    } else if (item === "wood") {
      part(box, 0xd5a25e, [0.66, 0.14, 0.3]);
      part(box, 0xeac083, [0.59, 0.04, 0.29], 0.09);
    } else if (["juice", "drink", "fuel"].includes(item)) {
      part(cylinder, 0xf1bf4c, [0.17, 0.32, 0.17], 0.12);
      part(cylinder, 0xffefc2, [0.18, 0.045, 0.18], 0.29);
      part(box, 0xfff2dc, [0.025, 0.2, 0.025], 0.38, 0.04);
    } else if (item === "fruit") {
      part(ball, 0xe9b349, [0.18, 0.18, 0.18], 0.13, -0.12);
      part(ball, 0xec8a58, [0.16, 0.16, 0.16], 0.15, 0.12);
      part(box, 0x7eac4e, [0.14, 0.035, 0.08], 0.29, -0.11);
    } else if (["bread", "meal"].includes(item)) {
      part(box, 0xf8e6b3, [0.52, 0.05, 0.39], -0.06);
      part(ball, 0xe7aa50, [0.25, 0.16, 0.17], 0.08);
    } else if (["linen", "dirty_linen"].includes(item)) {
      part(box, item === "linen" ? 0xf7efd3 : 0xb4a18e, [0.54, 0.12, 0.38]);
      part(box, 0x79aba2, [0.09, 0.13, 0.39], 0, 0.12);
    } else if (["room", "dirty_room"].includes(item)) {
      part(box, 0xc79960, [0.54, 0.1, 0.38]);
      part(box, item === "room" ? 0xa9c9ac : 0x9c8e78, [0.48, 0.1, 0.34], 0.1);
      part(box, 0xffefcf, [0.12, 0.08, 0.3], 0.18, -0.15);
    } else if (["flower", "bouquet"].includes(item)) {
      part(box, 0x78a156, [0.08, 0.36, 0.08], 0.04);
      for (const [x, z] of [
        [-0.13, 0],
        [0.12, 0],
        [0, 0.12],
      ])
        part(ball, 0xed9a81, [0.14, 0.12, 0.14], 0.24, x, z);
    } else {
      part(
        box,
        ["grain", "flour"].includes(item)
          ? 0xf1d69b
          : item === "returned"
            ? 0xb09a83
            : 0xd6a164,
        [0.48, 0.28, 0.36],
        0.07,
      );
      part(box, 0xf3dc99, [0.07, 0.29, 0.365], 0.07);
    }
    root.add(group);
    return group;
  }
  const put = (key, item, position, scale = 1, rotation = 0) => {
    let r = records.get(key);
    if (r && r.item !== item) {
      release(r);
      records.delete(key);
      r = null;
    }
    if (!r) {
      let pool = batches.get(item),
        group = null;
      if (!pool) {
        group = create(item);
        // Numbered parcels have unique labels. Never cache those keys or replace their artwork.
        if (
          batch &&
          batches.size + unbatched.size < 64 &&
          !/^(pkg|ret)-|\d{3,}/.test(item) &&
          !unbatched.has(item)
        ) {
          pool = productBatch(THREE, group, root);
          if (pool) {
            batches.set(item, pool);
            release({ group, item });
            group = null;
          } else unbatched.add(item);
        }
      }
      r = { item, group, pool };
      records.set(key, r);
    }
    r.seen = true;
    if (r.pool) {
      r.pool.put(position, scale, rotation, frustum);
      return;
    }
    r.group.position.set(position.x, position.y, position.z);
    r.group.scale.setScalar(scale);
    r.group.rotation.y = rotation;
  };
  function sync({
    actors = [],
    stations = [],
    workpieces = [],
    transfers,
    feedback,
  } = {}) {
    if (closed) return;
    for (const r of records.values()) r.seen = false;
    const actorMap = new Map(actors.map((a) => [a.id, a])),
      flights = transfers?.view() ?? [];
    for (const actor of actors) {
      let slot = 0;
      for (const [item, count] of Object.entries(actor.items)) {
        const visible = Math.max(
            0,
            count -
              (transfers?.pendingVisual?.(actor.id, item) ??
                transfers?.pending(actor.id, item) ??
                0),
          ),
          shown = Math.min(visible, 48 - slot);
        for (let i = 0; i < shown; i++, slot++) {
          const position = actor.anchor(carryStackOffset(actor.items, slot));
          position.y +=
            (transfers?.bounce(actor.id) ?? 0) +
            (feedback?.view(actor.id).bump ?? 0) * 0.14;
          put(
            "hand:" + actor.id + ":" + slot,
            item,
            position,
            1,
            slot % 2 ? 0.035 : -0.035,
          );
        }
      }
    }
    for (const station of stations) {
      const pulse = feedback?.view(station.id).bump ?? 0;
      let slot = 0;
      for (const [item, count] of Object.entries(station.items)) {
        const shown = Math.min(count, 9 - slot);
        for (let i = 0; i < shown; i++, slot++) {
          if (
            station.slotHeight &&
            flights.some(
              (f) =>
                f.kind === "drop" &&
                f.stationId === station.id &&
                (f.visualItem ?? f.item) === item,
            )
          )
            continue;
          const p = stockSlotPosition(station, slot, item);
          p.y += pulse * 0.18;
          put("stock:" + station.id + ":" + slot, item, p, 1 + pulse * 0.25);
        }
      }
    }
    for (const work of workpieces) {
      const p = Math.max(0, Math.min(1, work.progress));
      for (const [i, item] of (work.inputs ?? []).entries())
        if (p < 0.48)
          put(
            "process-input:" + work.id + ":" + i,
            item,
            {
              x: work.x - 0.28 + i * 0.25,
              y: 1.1 - p * 0.22,
              z: work.z - 0.95,
            },
            Math.max(0.1, (1 - p / 0.48) * 0.65),
          );
      if (work.processItem && p > 0.25)
        put(
          "process-output:" + work.id,
          work.processItem,
          {
            x: work.x,
            y: 1.02 + Math.sin(p * Math.PI) * 0.12,
            z: work.z - 0.95,
          },
          0.45 + 0.5 * p,
        );
    }
    for (const flight of flights) {
      const actor = actorMap.get(flight.actorId);
      if ((!actor && !flight.origin) || !flight.visible) continue;
      const hand = actor
          ? actor.anchor(carryStackOffset(actor.items, flight.slot))
          : flight.origin,
        from =
          flight.origin ?? (flight.kind === "pickup" ? flight.position : hand),
        to = flight.kind === "pickup" ? hand : flight.position,
        position = carryArc(from, to, flight.progress, {
          height: flight.arc ?? (flight.kind === "pickup" ? 0.55 : 0.42),
        }),
        scale =
          (flight.targetId ? 1.5 : 1) *
          (1 + Math.sin(flight.progress * Math.PI) * 0.1);
      put(
        "flight:" + flight.id,
        flight.visualItem ?? flight.item,
        position,
        scale,
        Math.sin(flight.progress * Math.PI) * 0.28,
      );
    }
    for (const pool of batches.values()) pool.finish();
    for (const [key, r] of records)
      if (!r.seen) {
        release(r);
        records.delete(key);
      }
  }
  return {
    root,
    sync,
    snapshot: () => ({
      objects: records.size,
      flights: [...records.keys()].filter((k) => k.startsWith("flight:"))
        .length,
      held: [...records.keys()].filter((k) => k.startsWith("hand:")).length,
      items: [...new Set([...records.values()].map((r) => r.item))].map(
        (id) => ({
          id,
          look: look?.ids?.includes(id) ? "work" : "shared",
          objects: [...records.values()].filter((r) => r.item === id).length,
        }),
      ),
    }),
    dispose() {
      if (closed) return;
      closed = true;
      for (const r of records.values()) release(r);
      for (const pool of batches.values()) pool.dispose();
      batches.clear();
      unbatched.clear();
      root.clear();
      records.clear();
      box.dispose();
      cylinder.dispose();
      ball.dispose();
      for (const m of materials.values()) m.dispose();
      materials.clear();
      look?.dispose?.();
    },
  };
}
