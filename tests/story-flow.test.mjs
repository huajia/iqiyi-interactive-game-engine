import test from "node:test";
import assert from "node:assert/strict";
import {
  storyScene,
  chooseStory,
  checkStory,
  planSceneWindow,
  createStoryTransition,
  storyObservationId,
} from "../src/story-flow.mjs";
import { start, story } from "../examples/lantern/story.mjs";
import {
  paperActor,
  paintActor,
  actorLayersSvg,
  wristPair,
} from "../src/paper-actor.mjs";

test("branches retain different conditions at the same location and never mutate the live state", () => {
  const before = structuredClone(start);
  const sent = chooseStory(story, start, "send"),
    kept = chooseStory(story, start, "keep");
  assert.equal(sent.next.node, kept.next.node);
  assert.deepEqual(sent.next.flags, ["letter"]);
  assert.deepEqual(kept.next.flags, []);
  assert.equal(storyScene(story, sent.next).actor, "botanist");
  assert.equal(storyScene(story, kept.next).actor, "courier");
  assert.throws(() => chooseStory(story, sent.next, "show"), /Unavailable/);
  assert.equal(chooseStory(story, sent.next, "open").cut, "dissolve");
  assert.equal(sent.cut, "black");
  assert.equal(chooseStory(story, kept.next, "leave").failed, true);
  const result = checkStory(story, start);
  assert.equal(result.passed, true);
  assert.equal(result.playbackChecked, false);
  assert.equal(result.routes.length, 6);
  assert.equal(new Set(result.routes.map((r) => r.id)).size, 6);
  assert.deepEqual(start, before);
});
test("flag-dependent outcomes preserve recorded audio and keep silent responses readable", () => {
  const g = structuredClone(story);
  g.pier.choices[0].outcomes = [
    { requires: ["found"], movie: "clip.mp4" },
    { unless: ["found"], spoken: "spoken" },
  ];
  assert.equal(chooseStory(g, start, "send").caption, "");
  assert.equal(
    chooseStory(g, { ...start, flags: ["found"] }, "send").movie,
    "clip.mp4",
  );
  assert.match(chooseStory(g, start, "keep").caption, /信/);
});
test("graph and observed evidence reject omissions, stale inventory and duplicate effects", () => {
  const g = structuredClone(story);
  Object.assign(g.pier.choices[0], { feedback: "", action: "", bridge: "" });
  g.tower.choices[2].successOnly = true;
  g.tower.choices[1].to = "unknown";
  g.extra = { end: "unreachable" };
  const result = checkStory(g, start);
  assert(!result.passed);
  assert.deepEqual(result.unreachable, ["extra"]);
  for (const c of ["NO_FEEDBACK", "NO_BRIDGE", "FALSE_SUCCESS", "INVALID_LINK"])
    assert(result.findings.some((f) => f.code === c));
  const id = storyObservationId(start, "send");
  const observed = checkStory(story, start, {
    observations: {
      [id]: { node: "tower", commits: 2, shown: "wrong", flags: [] },
    },
  });
  for (const c of [
    "WRONG_STATE",
    "COMMIT_COUNT",
    "WRONG_FEEDBACK",
    "BRIDGE_NOT_SHOWN",
    "NOT_OBSERVED",
    "EARLY_CLOCK",
  ])
    assert(observed.findings.some((f) => f.code === c));
});
test("asset window deduplicates routes, stops cycles and reports limits", () => {
  const g = {
    a: { assets: ["a"], choices: [{ id: "b", feedback: "go", to: "b" }] },
    b: { assets: ["b"], choices: [{ id: "a", feedback: "back", to: "a" }] },
  };
  assert.deepEqual(planSceneWindow(g, { node: "a" }, { depth: 1 }).files, [
    "a",
  ]);
  assert.deepEqual(planSceneWindow(g, { node: "a" }).files, ["a", "b"]);
  assert.equal(checkStory(g, { node: "a" }, { maxStates: 1 }).passed, false);
  assert.equal(checkStory(g, { node: "a" }).states, 2);
  assert.throws(() => planSceneWindow(g, { node: "a" }, { depth: 0 }));
});
test("only a ready first frame commits and cancellation prevents a late stale scene", async () => {
  const loaded = [],
    entered = [],
    wait = [];
  const t = createStoryTransition({
    load: (name) => loaded.push(name),
    ready: (r) => new Promise((resolve) => wait.push(resolve)),
    enter: (r) => entered.push(r),
  });
  await t.prefetch({ files: ["a", "b", "a"] });
  assert.deepEqual(loaded, ["a", "b"]);
  const old = t.switchTo("stale"),
    next = t.switchTo("new");
  assert.equal(entered.length, 0);
  wait[1]();
  assert(await next);
  wait[0]();
  assert.equal(await old, false);
  assert.deepEqual(entered, ["new"]);
  const late = t.switchTo("late");
  t.cancel();
  assert.equal(await late, false);
  const blocked = createStoryTransition({
    load() {},
    ready: () => new Promise(() => {}),
    enter: () => assert.fail(),
    timeout: 9,
  });
  await assert.rejects(blocked.switchTo("x"), /timeout/);
});
test("the coat outline stays behind both sleeves at every joint", () => {
  for (const pose of ["idle", "reach", "wave", "carry"]) {
    const a = paperActor({ pose });
    const order = a.order
      .map(([i, j]) => [a.layers[i].slot, j])
      .filter(([id]) => /torso|upperarm|forearm/.test(id));
    assert.deepEqual(
      order.slice(0, 5).map((r) => r[1]),
      [0, 0, 0, 0, 0],
    );
    assert.deepEqual(
      order.slice(5, 10).map((r) => r[1]),
      [1, 1, 1, 1, 1],
    );
    assert.equal(a.misses.length, 0);
    assert.match(actorLayersSvg(a), /R_forearm/);
  }
  assert.equal(paperActor({ right: [620, 160] }).misses[0].id, "R");
  assert.throws(() => paperActor({ skin: "invalid" }));
  assert(wristPair().contact);
  assert(!wristPair({ distance: 300 }).contact);
  assert(!wristPair({ release: 0.3 }).contact);
});

test("resting elbows follow the sleeve from shoulder to wrist, including after release", () => {
  const idle = paperActor();
  for (const [id, side] of [
    ["L", -1],
    ["R", 1],
  ]) {
    const { joint, end } = idle.arms[id];
    const shoulder = idle.layers.find(
      (l) => l.slot === id + "_upperarm",
    ).matrix;
    const [, , , , x, y] = shoulder;
    assert((joint.x - x) * side > 0 && (end.x - joint.x) * side > 0);
    assert(y < joint.y && joint.y < end.y);
    const deviation =
      Math.abs((joint.x - x) * (end.y - y) - (joint.y - y) * (end.x - x)) /
      Math.hypot(end.x - x, end.y - y);
    assert(deviation < 5, JSON.stringify({ id, deviation }));
  }
  const pair = wristPair({ release: 1 });
  assert.deepEqual(pair.a.arms.R, idle.arms.R);
  assert.deepEqual(pair.b.arms.L, idle.arms.L);
});
