import test from 'node:test';
import assert from 'node:assert/strict';
import { SurfaceState } from '../src/surface-state.mjs';
import { BreakableStructure } from '../src/breakable-structure.mjs';

test('burning consumes world fuel and leaves scars after flames finish; cold suppresses and growth restores', () => {
  const surface = new SurfaceState();
  assert.ok(surface.apply({ x: .5, z: .5, radius: 2, kind: 'ignite' }).changed > 0);
  for (let i = 0; i < 20; i++) surface.advance(100);
  const burnt = surface.sample(.5, .5);
  assert.ok(burnt.fuel < .7); assert.ok(burnt.scorch > .3); assert.ok(burnt.heat > .8);
  assert.equal(surface.apply({ x: .5, z: .5, radius: 1, kind: 'grow' }).changed, 0, 'growth does not erase burning ground');
  surface.apply({ x: .5, z: .5, radius: 12, strength: 4, kind: 'frost' });
  assert.equal(surface.sample(.5, .5).heat, 0); assert.equal(surface.burning().length, 0);
  const scar = surface.sample(.5, .5).scorch;
  for (let i = 0; i < 250; i++) surface.advance(100);
  assert.equal(surface.sample(.5, .5).scorch, scar); assert.equal(surface.sample(.5, .5).frost, 0);
  surface.apply({ x: .5, z: .5, radius: 2, kind: 'grow' });
  const restored = surface.sample(.5, .5);
  assert.ok(restored.fuel > burnt.fuel); assert.ok(restored.scorch < scar); assert.ok(restored.growth > 0);
});

test('surface propagation is independent of host partitions and source insertion order', () => {
  const a = new SurfaceState(), b = new SurfaceState();
  const points = [[.5, .5], [-2.5, -.5]];
  for (const [x, z] of points) a.apply({ x, z, radius: .49, kind: 'ignite' });
  for (const [x, z] of [...points].reverse()) b.apply({ x, z, radius: .49, kind: 'ignite' });
  for (let i = 0; i < 60; i++) { a.advance(100); for (let j = 0; j < 10; j++) b.advance(10); }
  const canonical = s => s.serialize().cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.deepEqual(canonical(a), canonical(b));
  assert.ok(a.sample(1.5, .5).scorch > 0, 'fire actually reaches an initially untouched neighbour');
  assert.ok(a.snapshot().active <= 2048);
});

test('surface edits reject capacity atomically; bad restore cannot erase existing journal', () => {
  const surface = new SurfaceState({ maxCells: 4, maxActive: 2 });
  assert.equal(surface.apply({ x: .5, z: .5, radius: .4, kind: 'ignite' }).changed, 1);
  const before = surface.serialize();
  assert.deepEqual(surface.apply({ x: 6, z: 6, radius: 3, kind: 'frost' }), { changed: 0, saturated: true });
  assert.deepEqual(surface.serialize(), before);
  for (const snapshot of [{ ...before, schema: 99 }, { ...before, cellSize: 2 },
    { ...before, cells: [before.cells[0], before.cells[0]] },
    { ...before, cells: [[0, 0, 1, 0, NaN, 0, 0]] }]) {
    assert.throws(() => surface.restore(snapshot)); assert.deepEqual(surface.serialize(), before);
  }
  for (let i = 0; i < 200; i++) surface.advance(100);
  assert.ok(surface.snapshot().cells <= 4); assert.ok(surface.snapshot().active <= 2);
  assert.throws(() => surface.apply({ x: 0, z: 0, radius: 1e9, kind: 'ignite' }));
  assert.throws(() => surface.advance(-1));
});

test('surface snapshot survives geometry eviction and texture windows rebase without losing world state', () => {
  const surface = new SurfaceState();
  surface.apply({ x: -3.5, z: 2.5, radius: .49, kind: 'frost' });
  const saved = surface.serialize(), cold = surface.textureWindow(-3.5, 2.5, 8);
  const offset = ((2 - cold.iz) * 8 + (-4 - cold.ix)) * 4;
  assert.equal(cold.data[offset + 1], 255);
  assert.equal(surface.textureWindow(-3.5, 2.5, 8), cold, 'unchanged window reuses allocation and revision');
  surface.textureWindow(500, 500, 8);
  assert.equal(surface.sample(-3.5, 2.5).frost, 1);
  const loaded = new SurfaceState(); loaded.restore(saved); assert.deepEqual(loaded.sample(-3.5, 2.5), surface.sample(-3.5, 2.5));
  loaded.sample(-3.5, 2.5).frost = 0; assert.equal(loaded.sample(-3.5, 2.5).frost, 1);
  loaded.dispose(); loaded.dispose(); assert.throws(() => loaded.apply({})); assert.equal(loaded.snapshot().textureBytes, 0);
});

test('small active budgets allow default flame views and snapshots retain a partial fixed step', () => {
  const original = new SurfaceState({ maxCells: 16, maxActive: 4 });
  original.apply({ x: .5, z: .5, radius: .49, kind: 'ignite' });
  assert.equal(original.burning().length, 1);
  original.advance(25);
  const saved = original.serialize(), restored = new SurfaceState({ maxCells: 16, maxActive: 4 });
  restored.restore(saved);
  assert.throws(() => restored.restore({ ...saved, pendingMs: 50 }));
  assert.deepEqual(restored.serialize(), saved);
  original.advance(25); restored.advance(25);
  assert.deepEqual(restored.serialize(), original.serialize());
  assert.equal(restored.snapshot().timeMs, 50);
});

const tower = () => new BreakableStructure({ pieces: [
  { id: 'base', center: [0, .5, 0], size: [1, 1, 1], anchored: true },
  { id: 'mid', center: [0, 1.5, 0], size: [1, 1, 1] },
  { id: 'top', center: [0, 2.5, 0], size: [1, 1, 1] },
], links: [['base', 'mid'], ['mid', 'top']] });

test('structural impact releases unsupported upper pieces exactly once and keeps explicit damage state', () => {
  const structure = tower();
  const detached = structure.blast({ center: [0, 0, 0], radius: .6, power: 2 });
  assert.deepEqual(detached.map(p => [p.id, p.cause]), [['base', 'impact'], ['mid', 'unsupported'], ['top', 'unsupported']]);
  assert.equal(structure.pieces().length, 0);
  assert.deepEqual(structure.blast({ center: [0, 0, 0], radius: 10, power: 10 }), []);
  const loaded = tower(); loaded.restore(structure.serialize()); assert.equal(loaded.pieces().length, 0);
  structure.reset(); assert.equal(structure.pieces().length, 3);
  structure.blast({ center: [0, 0, 0], radius: .3, power: .2 }); assert.ok(structure.pieces()[0].remaining < 1);
  detached[0].center[0] = 999; assert.equal(structure.pieces()[0].center[0], 0);
});

test('alternate support paths hold until all anchors fail, invalid restores are transactional', () => {
  const structure = new BreakableStructure({ pieces: [
    { id: 'left', center: [-2, .5, 0], size: [1, 1, 1], anchored: true },
    { id: 'right', center: [2, .5, 0], size: [1, 1, 1], anchored: true },
    { id: 'beam', center: [0, 2, 0], size: [5, .5, 1] },
  ], links: [['left', 'beam'], ['right', 'beam']] });
  assert.deepEqual(structure.blast({ center: [-2, 0, 0], radius: .4, power: 2 }).map(p => p.id), ['left']);
  const before = structure.serialize();
  assert.throws(() => structure.restore({ schema: 1, health: [['left', 0], ['right', 0], ['beam', 1]] }));
  assert.deepEqual(structure.serialize(), before);
  assert.deepEqual(structure.blast({ center: [2, 0, 0], radius: .4, power: 2 }).map(p => p.id), ['right', 'beam']);
  assert.throws(() => new BreakableStructure({ pieces: [{ id: 'free', center: [0, 0, 0], size: [1, 1, 1] }], links: [] }));
  structure.dispose(); structure.dispose(); assert.throws(() => structure.blast({}));
});
