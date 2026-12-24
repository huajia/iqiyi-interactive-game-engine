import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveHostContainers,
  hostGeometry,
} from "../tools/qa/host-container.mjs";

test("landscape menu QA preserves the full work viewport and records the shared physical corner", () => {
  const [profile] = resolveHostContainers(["official-landscape"]);
  assert.equal(profile.official, true);
  assert.equal(profile.landscapeOnly, true);
  const phone = hostGeometry(profile, { width: 844, height: 390 });
  assert.deepEqual(phone.application, { width: 844, height: 390 });
  assert.equal(phone.topBarPx, 0);
  assert.deepEqual(phone.hostMenuOcclusion.reserved, {
    x: 696,
    y: 0,
    width: 148,
    height: 58,
  });
  const tablet = hostGeometry(profile, { width: 1180, height: 820 }),
    r = tablet.hostMenuOcclusion.reserved;
  assert.equal(r.x + r.width, 1180);
  assert.equal(r.width, 1180 * 0.175);
  assert.equal(r.height, 58);
  assert.equal(
    hostGeometry(resolveHostContainers(["official-device"])[0], {
      width: 844,
      height: 390,
    }).application.height,
    326,
  );
});
