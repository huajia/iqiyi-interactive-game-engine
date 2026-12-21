import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { FrameHost } from "../src/frame-host.mjs";
import { FrameMonitor } from "../src/frame-monitor.mjs";
import { AdaptiveQuality } from "../src/adaptive-quality.mjs";
import { SweepWorld } from "../src/sweep-world.mjs";
import { PhysicsRelations } from "../src/physics-relations.mjs";
import { ResidentCache } from "../src/resident-cache.mjs";
import { ActionBuffer } from "../src/action-buffer.mjs";
import { createInteractionFeedbackVisuals } from "../src/three-interaction-feedback.mjs";
import { createTracers } from "../src/three-tracers.mjs";
import * as T from "three";
test("FrameHost observes completed draws, not skipped refreshes, pending keys or idle gaps", () => {
  let clock = 0,
    live = true,
    next,
    draws = 0;
  const monitor = new FrameMonitor({ now: () => clock, size: 2 });
  const host = new FrameHost({
    monitor,
    now: () => clock,
    request: (f) => {
      next = f;
      return 1;
    },
    cancel() {},
    update() {
      clock += 2;
    },
    draw() {
      draws++;
      clock += 5;
    },
    policy: () => ({ fps: 60, animated: live }),
  });
  host.start();
  monitor.input("key");
  next(0);
  assert.equal(monitor.snapshot().ms.inputToDraw.samples, 0);
  monitor.applied("key");
  next(4);
  assert.equal(draws, 1);
  next(17);
  assert.equal(monitor.snapshot().ms.inputToDraw.max, 16);
  assert.equal(monitor.snapshot().ms.draw.p50, 5);
  live = false;
  host.invalidate();
  next(38);
  next(1000);
  assert.equal(draws, 3);
  assert.equal(monitor.snapshot().frames, 2);
  live = true;
  clock += 3000;
  next(3020);
  assert.equal(monitor.snapshot().ms.interval.samples, 1);
  monitor.input("new");
  host.dispose();
  assert.equal(monitor.snapshot().pending, 0);
});
test("quality observes the same submission windows and steps down only after sustained load", () => {
  const quality = new AdaptiveQuality({ windowMs: 200, minSamples: 4 });
  const monitor = new FrameMonitor({ quality });
  for (let start = 0; start < 500; start += 38)
    monitor.record({
      start,
      updated: start + 3,
      beforeDraw: start + 4,
      end: start + 33,
      active: true,
      fps: 60,
    });
  assert.equal(quality.snapshot().level, 1);
});
test("decoded cache never evicts a live lease and frees the last reference once", () => {
  const removed = [],
    pool = new ResidentCache({ maxBytes: 10, destroy: (v) => removed.push(v) });
  const a = pool.acquire("a", 7, () => 1),
    b = pool.acquire("a", 7, () => assert.fail());
  assert.equal(
    pool.acquire("b", 6, () => 2),
    null,
  );
  assert.equal(a.release(), true);
  assert.equal(a.release(), false);
  b.release();
  const c = pool.acquire("b", 6, () => 2);
  assert.deepEqual(removed, [1]);
  assert.throws(() => pool.acquire("b", 7, () => 2));
  pool.dispose();
  assert.deepEqual(removed, [1]);
  c.release();
  assert.deepEqual(removed, [1, 2]);
  assert.equal(pool.snapshot().bytes, 0);
  assert.throws(() => pool.acquire("c", 7, () => 0));
});
test("input channels collapse duplicate presses, consume once and expire on simulation time", () => {
  const q = new ActionBuffer({ capacity: 1, windowMs: 80 });
  q.push("jump", 1);
  q.push("jump", 2);
  assert.equal(q.push("turn"), false);
  q.advance(80);
  assert.equal(q.take("jump", false), undefined);
  assert.equal(q.take("jump"), 2);
  assert.equal(q.take("jump"), undefined);
  q.push("jump", 3);
  q.advance(81);
  assert.equal(q.take("jump"), undefined);
  q.push("jump", 4);
  q.clear();
  assert.equal(q.take("jump"), undefined);
});
test("high-speed contact respects gaps and both faces of compound segments", () => {
  const grid = new SweepWorld({ cellSize: 5 });
  grid.set("gate", [
    { a: { x: 0, y: -10 }, b: { x: 0, y: -2 } },
    { a: { x: 0, y: 2 }, b: { x: 0, y: 10 } },
  ]);
  assert.equal(grid.cast({ x: -80, y: 0 }, { x: 160, y: 0 }, 1), null);
  const ball = { x: -80, y: 5, vx: 1600, vy: 0, radius: 1 },
    out = grid.step(ball, 0.1);
  assert.equal(out.contacts.length, 1);
  assert.equal(out.contacts[0].part, 1);
  assert.ok(Math.abs(ball.x + 82) < 1e-6 && ball.vx === -1600);
  assert.equal(grid.cast({ x: 4, y: 4 }, { x: -20, y: 0 }, 1).nx, 1);
  assert.throws(() => grid.set("gate", [{ a: { x: 0, y: Infinity } }]));
  assert.ok(grid.remove("gate"));
  assert.equal(grid.grid.size, 0);
});
test("circle tips, overlap recovery, broad-phase pruning and capped bounce loops", () => {
  const grid = new SweepWorld({ cellSize: 10 });
  for (let i = 1; i <= 100; i++)
    grid.set(i, [{ a: { x: i * 50, y: 0 }, radius: 1 }]);
  grid.set("point", [{ a: { x: 0, y: 0 }, radius: 2 }]);
  assert.ok(grid.cast({ x: -5, y: 2 }, { x: 10, y: 0 }, 1).nx < 0);
  assert.equal(grid.tests, 1);
  const b = { x: 0, y: 0, radius: 1, vx: 0, vy: 0 };
  grid.step(b, 0.1);
  assert.ok(b.x >= 3);
  grid.set("wall", [{ a: { x: 9, y: 0 }, radius: 2 }]);
  b.vx = 400;
  assert.ok(grid.step(b, 1, { limit: 3 }).unconsumed > 0.8);
  assert.ok(b.x >= 3 && b.x <= 6);
  assert.throws(() => grid.cast(b, { x: 1e19, y: 0 }, 1));
  grid.clear();
});
const matter = "matter-js";
test("Matter 0.20 compound collision leaves an open gap and a removable live joint", () => {
  const lib = createRequire(import.meta.url)(matter),
    M = lib.Engine ? lib : globalThis.Matter;
  const sim = new PhysicsRelations(M, { hz: 120 });
  const shell = sim.compound(
    [-20, 20].map((x) => ({ kind: "box", x, y: 0, width: 6, height: 40 })),
    { isStatic: true },
  );
  assert.equal(M.Query.point([shell], { x: 0, y: 0 }).length, 0);
  assert.equal(M.Query.point([shell], { x: 20, y: 0 }).length, 1);
  const body = sim.add(M.Bodies.circle(0, 0, 3));
  sim.connect("hinge", shell, body, { length: 4 });
  sim.step(34);
  assert.equal(sim.steps, 4);
  assert.equal(sim.release("hinge"), true);
  assert.equal(sim.release("hinge"), false);
  sim.dispose();
  assert.equal(sim.engine.world.bodies.length, 0);
});
test("batched tracers reuse their buffers and respect the limit", () => {
  const at = new T.Vector3(1, 2, 3),
    target = new T.Vector3(0, 0, 0);
  const beams = createTracers(T, { capacity: 1 }),
    geometry = beams.root.children[0].geometry;
  beams.begin();
  beams.emit(at, target);
  assert.equal(beams.emit(at, target), false);
  beams.end();
  assert.equal(geometry.drawRange.count, 2);
  beams.begin();
  beams.end();
  assert.equal(beams.root.visible, false);
  assert.equal(beams.root.children[0].geometry, geometry);
  beams.dispose();
  beams.dispose();
});

import { StationContact } from "../src/station-contact.mjs";
test("reversing a visit never spends old transfer credit or carries dwell to another site", () => {
  const c = new StationContact({
      dwell: 0.06,
      interval: 0.1,
      lockDirection: false,
    }),
    actor = { x: 0, z: 0 };
  const move = (dt, id, action) =>
    c.advance(dt, actor, [{ id, ...actor, action }]);
  assert.equal(move(0.5, "a", "drop").ready, true);
  assert.equal(move(0.01, "a", "pick").ready, false);
  assert.equal(move(0.09, "a", "pick").ready, true);
  assert.equal(move(0.1, "b", "drop").ready, false);
  c.advance(0.1, actor, [], { paused: true });
  assert.equal(move(0.1, "b", "pick").ready, false);
});

test("a skipped draw keeps the input pending until the first submitted draw", () => {
  let submitted = false,
    t = 0;
  const pressureSamples = [];
  const monitor = new FrameMonitor({ now: () => t });
  const host = new FrameHost({
    monitor,
    request: () => 1,
    cancel() {},
    now: () => t,
    draw: () => submitted,
    pressure: {
      sample(ms, { drawn }) {
        pressureSamples.push(drawn);
      },
    },
  });
  monitor.input("tap");
  monitor.applied("tap");
  host.start();
  host.step(0);
  assert.equal(host.snapshot().draws, 0);
  assert.equal(monitor.snapshot().pending, 1);
  submitted = true;
  t = 32;
  host.step(32);
  assert.equal(monitor.snapshot().ms.inputToDraw.p50, 32);
  assert.deepEqual(pressureSamples, [false, true]);
  host.dispose();
});

test("an accepted action waiting for a very slow frame stays visible in the latency report", () => {
  const m = new FrameMonitor();
  m.input("fire", 10);
  m.applied("fire");
  m.input("pending", 15);
  m.record({
    start: 20,
    updated: 21,
    beforeDraw: 23,
    end: 2310,
    active: true,
    fps: 60,
  });
  assert.equal(m.snapshot().ms.inputToDraw.max, 2300);
  assert.equal(m.snapshot().dropped, 1);
});
test("first tap and pickup reuse the initialized instance colors with no dummy burst", async () => {
  const fx = createInteractionFeedbackVisuals(T),
    cam = new T.PerspectiveCamera();
  const attrs = fx.root.children.map((mesh) => mesh.instanceColor);
  assert.ok(attrs.every((a) => a?.isInstancedBufferAttribute));
  assert.ok(fx.root.children.every((mesh) => mesh.count === 0));
  const evt = { x: 1, y: 2, z: 3, strength: 1, age: 0.1, id: 2 };
  fx.update({ bursts: [{ ...evt, kind: "target" }] }, cam);
  assert.equal(fx.snapshot().rings, 1);
  fx.update({ bursts: [{ ...evt, kind: "take" }] }, cam);
  assert.ok(fx.snapshot().sparks > 0);
  fx.root.children.forEach((mesh, i) =>
    assert.equal(mesh.instanceColor, attrs[i]),
  );
  fx.update(null, cam);
  assert.ok(fx.root.children.every((mesh) => mesh.count === 0));
  fx.dispose();
});
