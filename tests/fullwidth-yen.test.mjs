import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { auditRelease, policyFor } from "../tools/release-audit.mjs";
import { sealTextTable } from "../tools/protected-text.mjs";
import { milestoneArgs } from "./milestone-fixture.mjs";

test("packaging blocks U+FFE5 without enabling optional words", (t) => {
  const root = fs.mkdtempSync(path.resolve("work/yen-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const entry = path.join(root, "index.html");
  fs.writeFileSync(entry, "<html>游戏 game 100</html>");
  for (const target of ["iqiyi", "browser"]) {
    const policy = policyFor(target);
    assert.equal(auditRelease(root, { policy }).passed, true);
    assert.ok(
      auditRelease(root, { policy, archiveName: "￥.zip" }).issues.some(
        (i) => i.code === "FORBIDDEN_ARCHIVE_WORD",
      ),
    );
  }
  fs.writeFileSync(path.join(root, "￥.txt"), "ok");
  fs.writeFileSync(entry, "<html>&#xffe5; %EF%BF%A5%ff</html>");
  fs.writeFileSync(
    path.join(root, "app.js"),
    'const value="\\uFFE5", texts=' +
      JSON.stringify(sealTextTable(["游戏 game", "费用￥"]).packet) +
      ";",
  );
  fs.writeFileSync(
    path.join(root, "label.css"),
    '.cost::after{content:"\\ffe5 \\00ffe51"}',
  );
  const icon = Buffer.from("<svg><text>￥</text></svg>").toString("base64");
  fs.writeFileSync(
    path.join(root, "icon.js"),
    'const icon = "data:image/svg+xml;base64,' + icon + '";',
  );
  const policy = policyFor("browser");
  const { issues } = auditRelease(root, {
    policy: { ...policy, project: { ...policy.project, forbiddenWords: [] } },
  });
  assert.ok(issues.some((i) => i.code === "FORBIDDEN_PATH_WORD"));
  const hits = issues.filter((i) => i.code === "FORBIDDEN_WORD");
  assert.deepEqual(
    hits.map((i) => i.word),
    Array(7).fill("￥"),
  );
  assert.ok(hits.some((i) => i.textIndex === 1));
});
test("the real pack command stops on a standalone fullwidth sign before ZIP output", (t) => {
  const dir = fs.mkdtempSync(path.resolve("work/yen-pack-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, "runtime"),
    zip = path.join(dir, "check.zip");
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, "index.html"), "<html>￥</html>");
  for (const target of ["browser", "iqiyi"]) {
    const result = spawnSync(
      process.execPath,
      ["tools/pack.mjs", root, zip, "--profile", target, ...milestoneArgs()],
      { encoding: "utf8" },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /FORBIDDEN_WORD/);
    assert.equal(fs.existsSync(zip), false);
  }
});
