import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { auditRelease, packagePolicy } from "../tools/release-audit.mjs";
import { inspectPreviewPackage } from "../tools/preview.mjs";

test("preview and release accept 2000 files and reject file 2001 under the current official budgets", () => {
  assert.equal(packagePolicy.official.maxBytes, 80 * 1024 * 1024);
  assert.equal(packagePolicy.official.maxUnpackedBytes, 200 * 1024 * 1024);
  assert.equal(packagePolicy.official.maxFiles, 2000);
  const root = fs.mkdtempSync(path.resolve("work/platform-limits-"));
  try {
    fs.writeFileSync(
      path.join(root, "index.html"),
      "<!doctype html><title>Limits</title>",
    );
    for (let i = 1; i < 2000; i++)
      fs.writeFileSync(path.join(root, i + ".txt"), "x");
    const report = auditRelease(root),
      preview = inspectPreviewPackage(root);
    assert.equal(
      report.passed,
      true,
      JSON.stringify(report.issues.slice(0, 5)),
    );
    assert.equal(report.fileCount, 2000);
    assert.equal(report.maxZipBytes, 83_886_080);
    assert.equal(report.maxUnpackedBytes, 209_715_200);
    assert.deepEqual(preview.issues, []);
    assert.equal(preview.maxZipBytes, report.maxZipBytes);
    assert.equal(preview.maxUnpackedBytes, report.maxUnpackedBytes);
    fs.writeFileSync(path.join(root, "extra.txt"), "");
    assert.ok(
      auditRelease(root).issues.some((i) => i.code === "FILE_COUNT_LIMIT"),
    );
    assert.ok(
      inspectPreviewPackage(root).issues.some(
        (i) => i.code === "FILE_COUNT_LIMIT",
      ),
    );
  } finally {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync("work"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
