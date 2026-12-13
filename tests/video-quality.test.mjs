import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PluginRegistry } from "../src/plugin-registry.mjs";
import {
  videoQualityPlugin,
  runVideoQuality,
  summarize,
} from "../tools/qa/video-quality.mjs";
import { runEngine } from "../tools/engine.mjs";

const work = fileURLToPath(new URL("../work/", import.meta.url));
function fixture(t) {
  fs.mkdirSync(work, { recursive: true });
  const root = fs.mkdtempSync(path.join(work, "video-quality-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = {
    schemaVersion: 1,
    root: ".",
    runtime: "preview",
    reports: "reports",
    delivery: "out",
    versionFile: "version.json",
    build: { script: "stub.mjs", args: [] },
    pack: { script: "stub.mjs", args: [] },
    testArgs: ["--test"],
    qa: { videoQuality: "clips.json" },
  };
  const clip = {
    file: "片段.mp4",
    reference: "master.mp4",
    previous: "old.mp4",
  };
  const plan = { schema: 1, maxZipBytes: 20000000, clips: [clip] };
  const write = (p, value) =>
    fs.writeFileSync(
      path.join(root, p),
      typeof value === "string" ? value : JSON.stringify(value),
    );
  fs.mkdirSync(path.join(root, "preview"));
  for (const p of [
    "preview/index.html",
    "stub.mjs",
    "master.mp4",
    "old.mp4",
    "preview/片段.mp4",
  ])
    write(p, "stub");
  write("version.json", { version: "0.1.0" });
  write("clips.json", plan);
  write("project.json", config);
  return { root, config, plan, clip, write };
}
test("registry lifecycle and engine dry-run do not invoke the worker or write reports", async (t) => {
  const project = fixture(t),
    registry = new PluginRegistry();
  const uninstall = registry.install(videoQualityPlugin);
  assert.equal(registry.get("video-quality").plan(project).jobs.length, 1);
  uninstall();
  assert.equal(registry.get("video-quality"), undefined);
  const printed = [];
  await runEngine(
    [
      "video-quality",
      "--project",
      path.join(project.root, "project.json"),
      "--dry-run",
    ],
    { print: (x) => printed.push(x) },
  );
  assert.equal(printed.at(-1).clips, 1);
  assert.equal(printed.at(-1).writesRuntime, false);
  assert.equal(printed.at(-1).createsZip, false);
  assert(!fs.existsSync(path.join(project.root, "reports")));
});
test("reject out-of-scope inputs, invalid crop, duplicate weight and reports inside runtime", (t) => {
  const p = fixture(t);
  function check(delta) {
    p.write("clips.json", { ...p.plan, ...delta });
    return runVideoQuality(p, undefined, { dryRun: true });
  }
  assert.throws(
    () => check({ clips: [{ ...p.clip, reference: "../outside.mp4" }] }),
    /leaves project/,
  );
  assert.throws(
    () => check({ clips: [{ ...p.clip, rect: [0, 0, 0, 12] }] }),
    /crop/,
  );
  assert.throws(() => check({ clips: [p.clip, p.clip] }), /Duplicate/);
  assert.throws(() => check({ minimumGain: { vmaf: "0" } }), /minimumGain/);
  p.config.reports = "preview/dev";
  assert.throws(() => check({}), /outside runtime/);
});
test("frame weights use a common cohort and exclude failed measurements", () => {
  const m = (v) => ({ vmaf: v, p05: v, ssim: v / 100, psnrY: v / 2 });
  const s = summarize([
    { current: { frames: 10 }, before: m(60), after: m(80), changed: true },
    { current: { frames: 30 }, before: m(70), after: m(70) },
    { current: { frames: 40 }, after: m(90) },
    { findings: [{}] },
  ]);
  assert.equal(s.scored, 3);
  assert.equal(s.paired, 2);
  assert.equal(s.changed, 1);
  assert.equal(s.pairedFrames, 40);
  assert.equal(s.current.vmaf, 81.25);
  assert.equal(s.before.vmaf, 67.5);
  assert.equal(s.after.vmaf, 72.5);
  assert.equal(summarize([]).current, null);
});
test(
  "real clips detect loss, changed audio, drift, stale ZIP and over-budget estimates",
  { timeout: 100000 },
  (t) => {
    const ff = process.env.QA_FFMPEG || process.env.FFMPEG || "ffmpeg",
      python = process.env.QA_PYTHON || "python";
    if (
      !spawnSync(ff, ["-filters"], { encoding: "utf8" }).stdout?.includes(
        " libvmaf ",
      ) ||
      spawnSync(python, ["--version"]).status !== 0 ||
      spawnSync(process.env.QA_FFPROBE || process.env.FFPROBE || "ffprobe", [
        "-version",
      ]).status !== 0
    )
      return t.skip(
        "Optional integration test needs QA_PYTHON, FFprobe and libvmaf",
      );
    const p = fixture(t),
      root = p.root;
    function encode(filename, crf, duration, frequency) {
      const result = spawnSync(
        ff,
        [
          "-v",
          "error",
          "-nostdin",
          "-y",
          "-f",
          "lavfi",
          "-i",
          "testsrc2=s=320x180:r=24:d=" + duration,
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=" + frequency + ":duration=" + duration,
          "-c:a",
          "aac",
          "-c:v",
          "libx264",
          "-preset",
          "fast",
          "-crf",
          crf,
          "-movflags",
          "+faststart",
          filename,
        ],
        { cwd: root, encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
    }
    const run = () => {
      p.write("clips.json", p.plan);
      return runVideoQuality(p);
    };
    encode("master.mp4", "14", "1", 480);
    fs.copyFileSync(path.join(root, "master.mp4"), path.join(root, "old.mp4"));
    fs.copyFileSync(
      path.join(root, "master.mp4"),
      path.join(root, "preview/片段.mp4"),
    );
    const ok = run();
    assert(ok.passed, JSON.stringify(ok.findings));
    assert.equal(ok.summary.frames, 24);
    assert.equal(ok.summary.before.vmaf, ok.summary.after.vmaf);
    assert.equal(ok.budget.actualBytes, null);
    // A compressible non-video asset belongs to the full archive budget too.
    p.write("preview/index.html", "<html>" + "a".repeat(150000) + "</html>");
    const archive = spawnSync(
      python,
      [
        "-X",
        "utf8",
        "-c",
        "from pathlib import Path\nfrom zipfile import ZipFile, ZIP_DEFLATED\nwith ZipFile('final.zip','w',ZIP_DEFLATED) as z:\n for f in Path('preview').iterdir(): z.write(f, f.name)",
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(archive.status, 0, archive.stderr);
    const packed = fs.statSync(path.join(root, "final.zip")).size;
    p.plan.archive = "final.zip";
    p.plan.maxZipBytes = packed;
    const exact = run();
    assert.equal(exact.passed, true, JSON.stringify(exact.findings));
    assert.equal(exact.budget.actualBytes, packed);
    assert.equal(exact.budget.remaining, 0);
    assert(exact.budget.expandedBytes > packed);
    p.plan.maxZipBytes = packed - 1;
    assert(run().findings.some((f) => f.code === "ZIP_LIMIT"));
    p.write("preview/index.html", "<html>" + "b".repeat(150000) + "</html>");
    assert(run().findings.some((f) => f.code === "ARCHIVE_MISMATCH"));
    delete p.plan.archive;
    p.plan.maxZipBytes = 20000000;
    p.clip.rect = [0, 0, 322, 180];
    assert(run().findings.some((f) => f.code === "UNSCORED"));
    delete p.clip.rect;
    encode("preview/片段.mp4", "48", "1", 730);
    p.plan.maxZipBytes = 1;
    const bad = run();
    for (const code of ["AUDIO_CHANGED", "GAIN_VMAF", "ZIP_ESTIMATE"])
      assert(
        bad.findings.some((f) => f.code === code),
        JSON.stringify(bad.findings),
      );
    p.plan.archive = "stale.zip";
    p.write("stale.zip", "invalid");
    encode("preview/片段.mp4", "20", "0.5", 480);
    const drift = run();
    assert.equal(drift.summary.scored, 0);
    assert(
      drift.findings.some(
        (f) => f.code === "UNSCORED" && f.detail.includes("timestamps"),
      ),
    );
    assert(drift.findings.some((f) => f.code === "ARCHIVE_MISMATCH"));
    assert(!fs.existsSync(path.join(root, "preview", "report.md")));
  },
);
