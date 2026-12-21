import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
export function auditMedia(runtime, out, { scanImages = false } = {}) {
  const temp = path.join(path.dirname(out), ".tmp");
  const staged = path.join(temp, "media-" + randomUUID() + ".json");
  const relative = path.relative(path.resolve(runtime), path.resolve(out));
  if (
    !relative ||
    (!relative.startsWith(".." + path.sep) && !path.isAbsolute(relative))
  )
    throw Error("Report must be outside runtime");
  fs.mkdirSync(temp, { recursive: true });

  const deps = fileURLToPath(
    new URL("../../work/media-deps/", import.meta.url),
  );
  const pythonPath = [fs.existsSync(deps) ? deps : null, process.env.PYTHONPATH]
    .filter(Boolean)
    .join(path.delimiter);
  const args = [
    "-X",
    "utf8",
    fileURLToPath(new URL("./media-audit.py", import.meta.url)),
    "--runtime",
    runtime,
    "--out",
    staged,
  ];
  if (scanImages) args.push("--scan-images");
  try {
    const p = spawnSync(process.env.QA_PYTHON ?? "python", args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: scanImages ? 1800000 : 300000,
      maxBuffer: 4 * 1024 * 1024,
      env: {
        ...process.env,
        PYTHONPATH: pythonPath,
        TEMP: temp,
        TMP: temp,
        TMPDIR: temp,
        PYTHONDONTWRITEBYTECODE: "1",
      },
    });
    if (p.error || ![0, 1].includes(p.status) || !fs.existsSync(staged))
      throw Error(
        "Media decoder could not complete: " +
          (p.error?.message ?? p.stderr?.slice(-1400)),
      );
    const report = JSON.parse(fs.readFileSync(staged, "utf8"));
    if (
      path.resolve(report.root) !== path.resolve(runtime) ||
      report.passed !== (p.status === 0) ||
      report.contentAudit?.imageScan !== scanImages ||
      report.contentAudit?.av1 !== "blocked"
    )
      throw Error("Incomplete or inconsistent media report");
    fs.renameSync(staged, out);
    return report;
  } finally {
    fs.rmSync(staged, { force: true });
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 4)
    throw Error("Use media-audit.mjs RUNTIME OUTSIDE_REPORT.json");
  const result = auditMedia(process.argv[2], process.argv[3], {
    scanImages: true,
  });
  console.log(
    JSON.stringify(
      {
        passed: result.passed,
        ...result.contentAudit,
        findings: result.findings.slice(0, 20),
      },
      null,
      2,
    ),
  );
  if (!result.passed) process.exitCode = 1;
}
