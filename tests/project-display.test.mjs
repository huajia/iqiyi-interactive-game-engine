import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { projectDisplay, displayHtml, installDisplay, checkDisplay } from "../tools/project-display.mjs";

const source = "<!doctype html><html><head></head><body><main id='play'></main></body></html>";
const mode = (orientation) => projectDisplay({ target: "iqiyi", display: { orientation, stage: "#play" } });

test("project display is opt-in, validates options and leaves unrelated entries untouched", () => {
  assert.equal(projectDisplay({}), null);
  assert.equal(displayHtml(source, null), source);
  for (const display of [null, {}, {orientation:"horizontal"}, {orientation:"landscape", stage:"</style>"}])
    assert.throws(() => projectDisplay({ display }), /display/);
  assert.throws(() => displayHtml("<main></main>", mode("landscape")), /explicit/);
  assert.equal(projectDisplay({target:"browser",display:{orientation:"auto"}}).native, false);
});

test("direction changes replace just the engine markup without stacking rotations", () => {
  const screen = displayHtml(source, mode("landscape"));
  assert.equal(displayHtml(screen, mode("landscape")), screen);
  assert.equal(screen.match(/setScreenOrientation/g).length, 1);
  assert.match(screen, /screen-orientation" content="landscape"/);
  assert.doesNotMatch(screen, /\$/);
  const portrait = displayHtml(screen, mode("portrait"));
  assert.doesNotMatch(portrait, /<style>/);
  assert.match(portrait, /screen-orientation" content="portrait"/);
  const auto = displayHtml(portrait, mode("auto"));
  assert.doesNotMatch(auto, /screen-orientation/);
  assert.equal(displayHtml(auto, null), source);
});

test("display audit refuses an old, missing or damaged startup", (t) => {
  const root = fileURLToPath(new URL("../work/",import.meta.url));
  fs.mkdirSync(root,{recursive:true});
  const dir = fs.mkdtempSync(path.join(root,"verify-display-"));
  const file = path.join(dir, "index.html");
  t.after(() => { fs.unlinkSync(file); fs.rmdirSync(dir); });
  fs.writeFileSync(file,source);
  const d = mode("landscape");
  assert.throws(() => checkDisplay(dir, d), /DISPLAY_STARTUP_MISMATCH/);
  installDisplay(dir, d);
  checkDisplay(dir,d);
  assert.throws(() => checkDisplay(dir, mode("auto")), /DISPLAY_STARTUP_MISMATCH/);
  fs.writeFileSync(file, fs.readFileSync(file,"utf8").replace("setScreenOrientation","ignored"));
  assert.throws(() => checkDisplay(dir,d), /DISPLAY_STARTUP_MISMATCH/);
});
