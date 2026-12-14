import test from "node:test";
import assert from "node:assert/strict";
import { replay, check } from "../examples/xiaoman/rounds.mjs";
import { Acting } from "../examples/xiaoman/acting.mjs";
import { StampRhythm, ReadWindow } from "../examples/xiaoman/tempo.mjs";

test("Xiaoman: three decisions and one batch lead to eight distinct endings", () => {
  const report = check();
  assert.equal(report.passed, true);
  assert.equal(report.states, 17);
  const ends = new Set();
  for (const start of [
    ["permit", "stamped"],
    ["fine", "stub"],
  ]) {
    const { view } = replay(start);
    for (const action of view.choices) {
      const path = [...start, action.id];
      for (const last of replay(path).view.choices) {
        const result = replay([...path, last.id]);
        assert.equal(result.state.node, "end");
        ends.add(result.view.text);
      }
    }
  }
  assert.equal(ends.size, 8);
  assert.throws(() => replay(["permit", "stub"]));
  assert.throws(() => replay(["fine", "stub", "keeper"]));
});
test("Xiaoman: repeated visits count only after retreat, without changing the story", () => {
  const rig = new Acting(),
    { view } = replay();
  const act = (t, amount) => {
    rig.track(t, amount);
    rig.tick(t, 0.05);
    return rig.pose(t, view.choices, null).face;
  };
  assert.equal(act(0.2, 1), "guard");
  assert.equal(act(0.4, 0.85), "guard");
  assert.equal(act(0.7, 0), "sigh");
  assert.equal(act(1, 1), "hide");
  assert.equal(act(1.3, -1), "stars");
  act(1.55, 0);
  assert.equal(act(1.8, 1), "fume");
  rig.reset();
  assert.equal(rig.visits, 0);
  assert.equal(replay().state.node, "first");
});
test("Xiaoman: repeated early taps extend the preview, rhythm only adds an accent", () => {
  const guard = new ReadWindow();
  guard.reset(0, 30);
  for (let i = 0; i < 24; i++) {
    const t = i * 0.1;
    assert.ok(guard.active(t));
    guard.protect(t, 1);
  }
  assert.equal(guard.active(2.7), false);
  const beat = new StampRhythm();
  for (const t of [0, 0.35, 0.7]) beat.hit(t);
  assert.ok(beat.inTime);
  beat.reset();
  for (const t of [0, 0.35, 2]) beat.hit(t);
  assert.equal(beat.inTime, false);
});
