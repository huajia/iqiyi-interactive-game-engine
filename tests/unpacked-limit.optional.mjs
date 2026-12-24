import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  auditRelease,
  packagePolicy,
  browserPolicy,
} from "../tools/release-audit.mjs";
import { milestoneArgs } from "./milestone-fixture.mjs";

test("200 MiB extracted boundary is enforced before packing even when compression is small", () => {
  const root = fs.mkdtempSync(path.resolve("work/unpacked-limit-")),
    runtime = path.join(root, "runtime");
  fs.mkdirSync(runtime);
  try {
    let html = "<!doctype html><title>Budget</title>";
    if (html.length % 2) html += " ";
    fs.writeFileSync(path.join(runtime, "index.html"), html);
    const length =
        packagePolicy.official.maxUnpackedBytes - Buffer.byteLength(html),
      wav = Buffer.alloc(length);
    wav.write("RIFF");
    wav.writeUInt32LE(length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(length - 44, 40);
    fs.writeFileSync(path.join(runtime, "silence.wav"), wav);
    const exact = auditRelease(runtime);
    assert.equal(exact.passed, true, JSON.stringify(exact.issues));
    assert.equal(exact.unpackedRemainingBytes, 0);
    assert.ok(exact.zipBytes < packagePolicy.official.maxBytes);
    fs.writeFileSync(path.join(runtime, "extra.txt"), "x");
    const excess = auditRelease(runtime),
      issue = excess.issues.find((i) => i.code === "UNPACKED_SIZE_LIMIT");
    assert.equal(issue.actualBytes, 209_715_201);
    assert.equal(issue.limitBytes, 209_715_200);
    assert.equal(auditRelease(runtime, { policy: browserPolicy }).passed, true);
    const output = path.join(root, "budget.zip");
    fs.writeFileSync(output, "previous delivery");
    const packed = spawnSync(
      process.execPath,
      [
        "tools/pack.mjs",
        runtime,
        output,
        "--profile",
        "iqiyi",
        ...milestoneArgs(),
      ],
      { encoding: "utf8", windowsHide: true, timeout: 60000 },
    );
    assert.notEqual(packed.status, 0);
    assert.equal(fs.readFileSync(output, "utf8"), "previous delivery");
    assert.equal(fs.existsSync(output + ".compression.json"), false);
    const report = JSON.parse(fs.readFileSync(output + ".audit.json"));
    assert.ok(report.issues.some((i) => i.code === "UNPACKED_SIZE_LIMIT"));
  } finally {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync("work"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
