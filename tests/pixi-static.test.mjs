// Legacy import now resolves exclusively to the official 8.24.0 Workbench adapter.
import test from "node:test";
import assert from "node:assert/strict";
import { pixiStaticPlugin } from "../tools/pixi-static-build.mjs";
import { pixiWorkbenchPlugin } from "../tools/pixi-workbench-build.mjs";
test("legacy build entry routes to Workbench only", () => {
  assert.equal(pixiStaticPlugin, pixiWorkbenchPlugin);
  assert.throws(
    () => pixiStaticPlugin({ packageRoot: "." }),
    /no longer supported/,
  );
});
