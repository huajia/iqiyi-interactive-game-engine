import test from "node:test";
import assert from "node:assert/strict";
import { createLandscapeViewport } from "../src/landscape-viewport.mjs";
import { hostMenuLayout } from "../src/host-menu-layout.mjs";

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
function setup(options = {}) {
  const size = { width: 390, height: 844 },
    main = {
      style: {
        width: "100%",
        height: "100%",
        transform: "",
        transformOrigin: "",
      },
    };
  let box = { left: 20, top: 30, width: 390, height: 844 };
  const ctl = createLandscapeViewport({
    main,
    surface: { getBoundingClientRect: () => box },
    viewport: () => size,
    touch: () => false,
    ...options,
  });
  return { ctl, size, main, box: (v) => (box = v) };
}
test("opt in only, native viewport removes fallback and dispose restores the owned styles", () => {
  const { ctl, size, main } = setup();
  assert.equal(ctl.view().turn, 0);
  ctl.setLandscape(true);
  assert.equal(main.style.width, "844px");
  assert.equal(ctl.view().turn, 1);
  size.width = 844;
  size.height = 390;
  ctl.resize();
  assert.equal(ctl.view().turn, 0);
  assert.equal(main.style.width, "100%");
  size.width = 300;
  size.height = 586;
  ctl.resize();
  assert.equal(ctl.view().turn, 1);
  ctl.setLandscape(false);
  assert.equal(ctl.view().turn, 0);
  ctl.setLandscape(true);
  ctl.dispose();
  ctl.setLandscape(true);
  ctl.resize();
  ctl.dispose();
  assert.deepEqual(main.style, {
    width: "100%",
    height: "100%",
    transform: "",
    transformOrigin: "",
  });
});
test("native callback cannot remove fallback before resize; auto and stale callbacks remain independent", async () => {
  const { ctl, size } = setup({ landscape: true }),
    pending = [];
  ctl.connect({
    hasBridge: () => true,
    call: (group, method, params) =>
      new Promise((resolve, reject) =>
        pending.push({ group, method, params, resolve, reject }),
      ),
  });
  await flush();
  assert.equal(pending[0].group, "Device");
  assert.equal(pending[0].method, "setScreenOrientation");
  assert.deepEqual(pending[0].params, { orientation: "landscape" });
  pending[0].resolve({ orientation: "landscape" });
  await flush();
  assert.equal(ctl.view().native, "landscape");
  assert.equal(ctl.view().turn, 1);
  size.width = 844;
  size.height = 390;
  ctl.resize();
  assert.equal(ctl.view().turn, 0);
  ctl.setLandscape(false);
  await flush();
  assert.deepEqual(pending[1].params, { orientation: "auto" });
  ctl.setLandscape(true);
  await flush();
  pending[1].resolve({ orientation: "portrait" });
  await flush();
  assert.equal(ctl.view().native, "pending");
  pending[2].reject(Error("host denied"));
  await flush();
  assert.equal(ctl.view().native, "unavailable");
  ctl.setLandscape(true);
  await flush();
  assert.equal(pending.length, 4);
  ctl.dispose();
  pending[3].resolve({ orientation: "landscape" });
  await flush();
  assert.equal(ctl.view().native, "pending");
});
test("missing bridge, synchronous bridge failure and unconfirmed response keep local input usable", async () => {
  const { ctl } = setup({ landscape: true });
  ctl.connect({
    hasBridge: () => false,
    call() {
      throw Error("must not call");
    },
  });
  await flush();
  assert.equal(ctl.view().native, "unavailable");
  ctl.connect({
    hasBridge: () => true,
    call() {
      throw Error("unavailable");
    },
  });
  await flush();
  assert.equal(ctl.view().native, "unavailable");
  assert.equal(ctl.view().turn, 1);
  ctl.connect({ hasBridge: () => true, call: async () => ({}) });
  await flush();
  assert.equal(ctl.view().native, "unconfirmed");
  assert.deepEqual(ctl.point(320, 130), { x: 100, y: 90 });
});
test("point, rectangle, drag origin and offset support rotation, page offset and scaled surfaces", () => {
  const { ctl, box } = setup({ landscape: true });
  assert.deepEqual(ctl.point(320, 130), { x: 100, y: 90 });
  assert.deepEqual(ctl.clientPoint(100, 90), { x: 320, y: 130 });
  assert.deepEqual(ctl.rect({ left: 300, top: 130, width: 20, height: 40 }), {
    x: 100,
    y: 90,
    width: 40,
    height: 20,
  });
  const raw = {
    active: true,
    x: 0.2,
    y: 0.9,
    originX: 320,
    originY: 130,
    offsetX: 10,
    offsetY: 40,
  };
  assert.deepEqual(ctl.drag(raw), {
    ...raw,
    x: 0.9,
    y: -0.2,
    originX: 100,
    originY: 90,
    offsetX: 40,
    offsetY: -10,
  });
  assert.equal(ctl.drag({ active: false }).active, false);
  box({ left: 20, top: 30, width: 195, height: 422 });
  for (const [x, y] of [
    [0, 0],
    [844, 390],
    [123, 88],
  ]) {
    const client = ctl.clientPoint(x, y),
      back = ctl.point(client.x, client.y);
    assert(Math.abs(back.x - x) < 1e-8 && Math.abs(back.y - y) < 1e-8);
  }
  assert.equal(ctl.drag({ ...raw, offsetY: 20 }).offsetX, 40);
});
test("auto mode coordinates also handle a displaced, scaled input surface", () => {
  const { ctl, box } = setup();
  box({ left: 20, top: 30, width: 195, height: 422 });
  assert.deepEqual(ctl.point(70, 80), { x: 100, y: 100 });
  assert.deepEqual(ctl.clientPoint(100, 100), { x: 70, y: 80 });
});
test("host padding maps from physical upper-right to logical upper-left during fallback", () => {
  for (const [w, h] of [
    [568, 320],
    [844, 390],
    [932, 430],
    [1024, 768],
  ]) {
    const a = hostMenuLayout(w, h);
    assert.equal(a.reserved.x + a.reserved.width, w);
    assert.equal(a.reserved.height, 58);
    assert.equal(a.y, 58);
    const b = hostMenuLayout(w, h, { turn: 1 });
    assert.equal(b.x, 58);
    assert.equal(b.reserved.x, 0);
    assert.equal(b.reserved.y, 0);
  }
  assert.deepEqual(hostMenuLayout(390, 844, { enabled: false }), {
    x: 0,
    y: 0,
    width: 390,
    height: 844,
    reserved: null,
  });
  const notch = hostMenuLayout(844, 390, { insetTop: 8, insetRight: 35 });
  assert.equal(notch.y, 66);
  assert.equal(notch.reserved.width, 183);
  const tiny = hostMenuLayout(30, 40);
  assert.equal(tiny.height, 0);
  assert.equal(tiny.reserved.width, 30);
});
test("invalid viewport and policy measurements fail visibly", () => {
  assert.throws(() => createLandscapeViewport(), TypeError);
  const { ctl, size } = setup();
  size.width = NaN;
  assert.throws(() => ctl.resize(), TypeError);
  for (const values of [
    [0, 390, {}],
    [844, -1, {}],
    [844, 390, { turn: -1 }],
    [844, 390, { widthRatio: NaN }],
  ])
    assert.throws(() => hostMenuLayout(...values), TypeError);
});
