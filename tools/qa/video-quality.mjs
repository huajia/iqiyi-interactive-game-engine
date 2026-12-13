// Offline engine plugin. Never import this module into player code.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PluginRegistry } from "../../src/plugin-registry.mjs";
import { runtimeFiles } from "../runtime-files.mjs";
import { encodeZipEntry } from "../zip-entry.mjs";

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const worker = fileURLToPath(new URL("./video-quality.py", import.meta.url));
const metrics = ["vmaf", "p05", "ssim", "psnrY"];
const inside = (dir, file) => {
  const rel = path.relative(dir, file);
  return (
    rel === "" ||
    (!path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep))
  );
};
function local(root, name) {
  if (typeof name !== "string" || !name || path.isAbsolute(name))
    throw Error("Use a project-relative path");
  const target = path.resolve(root, name);
  if (!inside(root, target) || root === target)
    throw Error("Path leaves project: " + name);
  for (let p = target; path.relative(root, p) !== ""; p = path.dirname(p)) {
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Linked path: " + name);
  }
  return target;
}
function input(root, name) {
  const file = local(root, name);
  if (!fs.statSync(file).isFile()) throw Error("Expected a file: " + name);
  return file;
}
function clip(root, raw) {
  const spec = typeof raw === "string" ? { path: raw } : raw;
  const { path: name, rect, sha256 } = spec ?? {};
  const file = input(root, name);
  if (
    rect !== undefined &&
    (!Array.isArray(rect) ||
      rect.length !== 4 ||
      rect.some((x, i) => !Number.isSafeInteger(x) || x < (i < 2 ? 0 : 1)))
  )
    throw Error("Invalid crop: " + name);
  if (sha256 !== undefined && !/^[a-f0-9]{64}$/.test(sha256))
    throw Error("Invalid SHA256: " + name);
  return { name, path: file, rect, sha256 };
}

export function qualityPlan({ root, config }, name) {
  if (!name && !config.qa?.videoQuality)
    throw Error("Provide --plan or qa.videoQuality in the project");
  const planFile = input(root, name ?? config.qa?.videoQuality);
  const planBytes = fs.readFileSync(planFile);
  const p = JSON.parse(planBytes.toString("utf8").replace(/^\uFEFF/, ""));
  if (p.schema !== 1 || !Array.isArray(p.clips) || !p.clips.length)
    throw Error("Expected schema 1 with clips");
  const runtime = local(root, config.runtime),
    reports = local(root, config.reports);
  const output = local(root, path.join(config.reports, "video-quality"));
  const delivery = local(root, config.delivery);
  const reserved = ["report.json", "report.md"].map((f) =>
    local(root, path.join(config.reports, "video-quality", f)),
  );
  if (
    inside(runtime, reports) ||
    inside(output, runtime) ||
    inside(delivery, output) ||
    inside(output, delivery)
  )
    throw Error("Reports must be outside runtime and delivery");
  const {
    workers = 2,
    archive,
    maxZipBytes,
    minimumGain = { vmaf: 0, p05: 0, ssim: 0 },
    audioChange = "error",
    h264 = true,
    faststart = true,
  } = p;
  if (!Number.isInteger(workers) || workers < 1 || workers > 8)
    throw Error("workers must be 1..8");
  if (!Number.isSafeInteger(maxZipBytes) || maxZipBytes < 1)
    throw Error("Set maxZipBytes to the project ZIP budget");
  if (
    !["review", "error"].includes(audioChange) ||
    typeof h264 !== "boolean" ||
    typeof faststart !== "boolean"
  )
    throw Error("Invalid media policy");
  if (
    !minimumGain ||
    Array.isArray(minimumGain) ||
    typeof minimumGain !== "object" ||
    !Object.keys(minimumGain).length ||
    Object.entries(minimumGain).some(
      ([key, v]) => !metrics.includes(key) || !Number.isFinite(v),
    )
  )
    throw Error("Invalid minimumGain");
  const policy = { h264, faststart, audioChange, minimumGain };
  const used = new Set();
  const jobs = p.clips.map((c) => {
    if (
      typeof c.group !== "undefined" &&
      (typeof c.group !== "string" || !c.group.trim())
    )
      throw Error("Invalid group");
    if (
      typeof c.file !== "string" ||
      !c.file ||
      c.file.includes("\\") ||
      path.posix.normalize(c.file) !== c.file ||
      !c.file.toLowerCase().endsWith(".mp4")
    )
      throw Error("Use runtime-relative MP4 paths with /");
    const current = clip(runtime, {
      path: c.file,
      rect: c.rect,
      sha256: c.sha256,
    });
    const key =
      process.platform === "win32" ? current.path.toLowerCase() : current.path;
    if (used.has(key)) throw Error("Duplicate video: " + c.file);
    used.add(key);
    const reference = clip(root, c.reference),
      previous = c.previous === undefined ? undefined : clip(root, c.previous);
    if (
      inside(runtime, reference.path) ||
      (previous && inside(runtime, previous.path))
    )
      throw Error("Keep masters and previous versions outside runtime");
    if ([reference, previous].some((x) => x && reserved.includes(x.path)))
      throw Error("Input overlaps a report");
    return {
      group: c.group ?? "全部",
      current,
      reference,
      previous,
      ...policy,
    };
  });
  const archiveFile = archive === undefined ? undefined : input(root, archive);
  if ([planFile, archiveFile].some((f) => reserved.includes(f)))
    throw Error("Plan or archive overlaps a report");
  return {
    runtime,
    output,
    workers,
    archive: archiveFile,
    maxZipBytes,
    jobs,
    policy,
    planSha256: sha(planBytes),
  };
}

export function summarize(rows) {
  const ok = rows.filter((r) => r.after),
    paired = ok.filter((r) => r.before);
  const count = (list) => list.reduce((n, r) => n + r.current.frames, 0);
  const average = (list, key) =>
    list.length
      ? Object.fromEntries(
          metrics.map((metric) => [
            metric,
            list.reduce((n, r) => n + r.current.frames * r[key][metric], 0) /
              count(list),
          ]),
        )
      : null;
  return {
    requested: rows.length,
    scored: ok.length,
    frames: count(ok),
    current: average(ok, "after"),
    paired: paired.length,
    pairedFrames: count(paired),
    changed: paired.filter((r) => r.changed).length,
    before: average(paired, "before"),
    after: average(paired, "after"),
  };
}
function markdown(report) {
  const b = report.budget,
    fmt = (v) => (Number.isFinite(v) ? v.toFixed(2) : "—");
  const safe = (s) => String(s).replace(/[|\r\n<>]/g, " ");
  const lines = [
    "# 视频压缩检查",
    "",
    report.passed
      ? "已通过清单内的自动检查。"
      : "存在未通过项。请先核对下方记录。",
    "",
    (b.actualBytes != null
      ? "已核对 ZIP " + b.actualBytes + " 字节。"
      : "标准 ZIP 估算 " + b.estimatedBytes + " 字节，未核实成包。") +
      " 预算 " +
      b.limit +
      " 字节，余量 " +
      b.remaining +
      " 字节。解压后 " +
      b.expandedBytes +
      " 字节。",
    "",
    "本次评分覆盖 " +
      report.summary.scored +
      " / " +
      report.summary.requested +
      " 个指定视频，共 " +
      report.summary.frames +
      " 帧。运行目录另有 " +
      report.unlisted.length +
      " 个 MP4 未列入。",
    "",
    "| 组别 | 已评分 | 有旧版 | 配对帧数 | 旧版 VMAF | 当前 VMAF（配对） | 当前 VMAF（全部） |",
    "|---|---:|---:|---:|---:|---:|---:|",
  ];
  for (const [name, s] of [
    ["合计", report.summary],
    ...Object.entries(report.groups),
  ])
    lines.push(
      "| " +
        [
          safe(name),
          s.scored,
          s.paired,
          s.pairedFrames,
          fmt(s.before?.vmaf),
          fmt(s.after?.vmaf),
          fmt(s.current?.vmaf),
        ].join(" | ") +
        " |",
    );
  lines.push(
    "",
    "各段按实际帧数加权。配对栏只比较有旧版的同一组镜头。分数表示与参考片的接近程度，不能换算成画质保留百分比。",
    "",
    "## 异常与待复核项",
    "",
  );
  for (const f of report.findings)
    lines.push(
      "- " +
        [f.severity, f.file, f.code, f.detail]
          .filter(Boolean)
          .map(safe)
          .join(" · "),
    );
  if (!report.findings.length) lines.push("未发现清单所列规则的异常。");
  lines.push(
    "",
    "## 逐镜复看",
    "",
    "按当前片内第 5 百分位从低到高排列。时间相对于视频开头，供人工定位。",
    "",
    "| 文件 | 旧版 VMAF | 当前 VMAF | 当前 P05 | SSIM | 最低分时刻（秒） | 最大回退时刻（秒） |",
    "|---|---:|---:|---:|---:|---:|---:|",
  );
  for (const r of report.rows
    .filter((r) => r.after)
    .sort((a, b) => a.after.p05 - b.after.p05))
    lines.push(
      "| " +
        [
          safe(r.file),
          fmt(r.before?.vmaf),
          fmt(r.after.vmaf),
          fmt(r.after.p05),
          r.after.ssim.toFixed(5),
          fmt(r.after.worstSeconds),
          r.delta?.worstDelta < 0 ? fmt(r.delta.worstSeconds) : "—",
        ].join(" | ") +
        " |",
    );
  return lines.join("\n") + "\n";
}
function inventory(runtime) {
  let estimatedBytes = 22,
    expandedBytes = 0;
  const expected = Object.create(null);
  for (const { name, data } of runtimeFiles(runtime)) {
    expected[name] = { bytes: data.length, sha256: sha(data) };
    expandedBytes += data.length;
    estimatedBytes +=
      76 +
      2 * Buffer.byteLength(name) +
      encodeZipEntry(data, { strong: false }).data.length;
  }
  if (!expected["index.html"]) throw Error("Missing runtime index.html");
  return { expected, estimatedBytes, expandedBytes };
}

export function auditVideoQuality(project, name, { dryRun = false } = {}) {
  const p = qualityPlan(project, name);
  const intent = {
    mode: "video-quality",
    clips: p.jobs.length,
    workers: p.workers,
    report: path.join(p.output, "report.json"),
    markdown: path.join(p.output, "report.md"),
    checksArchive: !!p.archive,
    maxZipBytes: p.maxZipBytes,
    createsZip: false,
    writesRuntime: false,
  };
  if (dryRun) return { ...intent, dryRun: true };
  const { expected, estimatedBytes, expandedBytes } = inventory(p.runtime);
  const listed = new Set(p.jobs.map((j) => j.current.name));
  for (const file of listed)
    if (!Object.hasOwn(expected, file))
      throw Error("Not a runtime member: " + file);
  const unlisted = Object.keys(expected).filter(
    (f) => /\.mp4$/i.test(f) && !listed.has(f),
  );
  fs.mkdirSync(p.output, { recursive: true });
  const request = {
    jobs: p.jobs,
    workers: p.workers,
    archive: p.archive,
    expected,
  };
  const python = process.env.QA_PYTHON || "python";
  const result = spawnSync(python, ["-X", "utf8", "-B", worker], {
    encoding: "utf8",
    cwd: p.output,
    input: JSON.stringify(request),
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, TEMP: p.output, TMP: p.output, TMPDIR: p.output },
  });
  if (result.error || result.status !== 0)
    throw Error(
      "Video quality worker failed. Check QA_PYTHON. " +
        (result.error?.message || result.stderr),
    );
  const { rows, findings, tools, archive } = JSON.parse(result.stdout);
  if (
    rows.length !== p.jobs.length ||
    rows.some((r, i) => r.file !== p.jobs[i].current.name)
  )
    findings.push({
      code: "COVERAGE",
      severity: "error",
      detail: "Incomplete clip coverage",
    });
  for (const row of rows) {
    for (const f of row.findings) findings.push({ ...f, file: row.file });
    if (!row.after && !row.findings.some((f) => f.severity === "error"))
      findings.push({
        file: row.file,
        code: "UNSCORED",
        severity: "error",
        detail: "No quality score returned",
      });
    if (row.current && expected[row.file]?.sha256 !== row.current.sha256)
      findings.push({
        file: row.file,
        code: "STALE",
        severity: "error",
        detail: "Video differs from measured runtime",
      });
  }
  const remaining = p.maxZipBytes - (archive?.bytes ?? estimatedBytes);
  if (remaining < 0)
    findings.push({
      code: archive ? "ZIP_LIMIT" : "ZIP_ESTIMATE",
      severity: "error",
      detail: "Over budget by " + -remaining + " bytes",
    });
  const summary = summarize(rows),
    budget = {
      limit: p.maxZipBytes,
      estimatedBytes,
      actualBytes: archive?.bytes ?? null,
      remaining,
      expandedBytes,
      files: Object.keys(expected).length,
    };
  const groups = Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r.group)).map(([key, list]) => [
      key,
      summarize(list),
    ]),
  );
  const passed =
    rows.length === p.jobs.length &&
    summary.scored === rows.length &&
    !findings.some((x) => x.severity === "error");
  const report = {
    schema: 1,
    passed,
    created: new Date().toISOString(),
    tools,
    planSha256: p.planSha256,
    runtimeHash: sha(JSON.stringify(expected)),
    policy: p.policy,
    budget,
    archive,
    summary,
    groups,
    unlisted,
    findings,
    rows,
  };
  for (const [file, text] of [
    [intent.report, JSON.stringify(report, null, 2) + "\n"],
    [intent.markdown, markdown(report)],
  ]) {
    const tmp = file + "." + crypto.randomUUID() + ".tmp";
    fs.writeFileSync(tmp, text, { flag: "wx" });
    fs.renameSync(tmp, file);
  }
  return {
    ...intent,
    passed,
    summary,
    budget,
    findings,
    unlisted: unlisted.length,
  };
}

export const videoQualityPlugin = Object.freeze({
  id: "video-quality",
  apiVersion: 1,
  provides: ["video-quality"],
  install() {},
  register(registry) {
    registry.provide("video-quality", "video-quality", {
      plan: qualityPlan,
      audit: auditVideoQuality,
    });
  },
});

export function runVideoQuality(project, name, opts) {
  const registry = new PluginRegistry();
  try {
    registry.install(videoQualityPlugin);
    return registry.get("video-quality").audit(project, name, opts);
  } finally {
    registry.dispose();
  }
}
