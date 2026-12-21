// Build a declarative list of local assets. No evaluated code or shell fragments in a plan.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { compileSculta } from "./sculta-model.mjs";
import { compileSceneAsset } from "./scene-compiler.mjs";
import { checkDependencies } from "./check-dependencies.mjs";
import { readScultaMesh } from "./sculta-mesh.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const digest = (b) => createHash("sha256").update(b).digest("hex");
const cacheRoot = path.join(root, "work/model-cache");
const safeName = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/;
const versions = [
  "tools/sculta.lock.json",
  "tools/sculta-model.mjs",
  "tools/scene-glb.mjs",
  "tools/sculta-mesh.mjs",
];
async function sourceVersions() {
  return Promise.all(
    versions.map(async (name) =>
      digest(await fs.readFile(path.join(root, name))),
    ),
  );
}
export async function cachedSculta(script, { size = 512, view = "iso" } = {}) {
  const setup = checkDependencies({ root, groups: ["sculta"] });
  if (!setup.passed) throw Error("Sculta dependency check failed");
  const key = digest(
    JSON.stringify([script, size, view, await sourceVersions()]),
  );
  const dir = path.join(cacheRoot, key);
  const names = ["model.glb", "preview.png", "observation.json"];
  async function read() {
    const info = JSON.parse(
      await fs.readFile(path.join(dir, "meta.json"), "utf8"),
    );
    const buffers = await Promise.all(
      names.map((n) => fs.readFile(path.join(dir, n))),
    );
    if (
      info.key !== key ||
      buffers.some((b, i) => digest(b) !== info.hashes[i])
    )
      throw Error("Inconsistent cached asset");
    const [glb, png, json] = buffers;
    return {
      glb,
      png,
      mesh: readScultaMesh(glb),
      observation: JSON.parse(json),
      cache: "hit",
    };
  }
  try {
    return await read();
  } catch {}
  const result = await compileSculta(script, { size, view });
  const entries = [
    result.glb,
    result.png,
    Buffer.from(JSON.stringify(result.observation)),
  ];
  await fs.mkdir(cacheRoot, { recursive: true });
  const temp = await fs.mkdtemp(path.join(cacheRoot, ".job-"));
  try {
    for (const [i, name] of names.entries())
      await fs.writeFile(path.join(temp, name), entries[i]);
    await fs.writeFile(
      path.join(temp, "meta.json"),
      JSON.stringify({ key, hashes: entries.map(digest) }),
    );
    try {
      await fs.rename(temp, dir);
    } catch (error) {
      if (!["EEXIST", "EPERM", "ENOTEMPTY", "EACCES"].includes(error.code))
        throw error;
      // Never replace an unknown or corrupt cache directory.
      try {
        return await read();
      } catch {
        return { ...result, cache: "bypass" };
      }
    }
    return { ...result, cache: "built" };
  } finally {
    if (
      path.dirname(temp) === cacheRoot &&
      path.basename(temp).startsWith(".job-")
    )
      await fs.rm(temp, { recursive: true, force: true });
  }
}
export async function buildAssetPlan(planFile, destination) {
  const planPath = await fs.realpath(planFile),
    base = path.dirname(planPath),
    out = path.resolve(destination);

  await fs.lstat(out).then(
    () => {
      throw Error("Choose a new output directory");
    },
    (e) => {
      if (e.code !== "ENOENT") throw e;
    },
  );
  const raw = await fs.readFile(planPath),
    plan = JSON.parse(raw);
  if (
    plan.schema !== 1 ||
    !Array.isArray(plan.assets) ||
    !plan.assets.length ||
    plan.assets.length > 256
  )
    throw Error("Invalid asset list");
  const used = new Set(),
    report = { planHash: digest(raw), models: [] };
  await fs.mkdir(path.dirname(out), { recursive: true });
  if (
    (await fs.realpath(path.dirname(out))).toLowerCase() !==
    path.dirname(out).toLowerCase()
  )
    throw Error("Unexpected linked destination");
  const tmp = await fs.mkdtemp(path.join(path.dirname(out), ".assets-"));
  try {
    for (const row of plan.assets) {
      if (
        typeof row.id !== "string" ||
        !safeName.test(row.id) ||
        used.has(row.id.toLowerCase()) ||
        typeof row.source !== "string" ||
        ![row.license, row.attribution].every(
          (x) => typeof x === "string" && x.trim(),
        )
      )
        throw Error("Invalid name or missing asset origin");
      used.add(row.id.toLowerCase());
      const file = await fs.realpath(path.resolve(base, row.source)),
        relative = path.relative(base, file);
      if (
        relative.startsWith("..") ||
        path.isAbsolute(relative) ||
        !/\.(glb|sculta)$/i.test(file)
      )
        throw Error("Expected local .sculta or .glb file");
      const bytes = await fs.readFile(file),
        script = /\.sculta$/i.test(file);
      const model = script
        ? await cachedSculta(
            new TextDecoder("utf8", { fatal: true }).decode(bytes),
          )
        : null;
      const result = await compileSceneAsset(model?.glb ?? bytes, row.options);
      const { scene } = result;
      for (const [key, items] of [
        ["parts", scene.nodes],
        ["materials", scene.materials],
        ["clips", scene.clips],
      ]) {
        for (const wanted of row.require?.[key] ?? [])
          if (!items.some((item) => item.name === wanted))
            throw Error(row.id + " missing " + key + " " + wanted);
      }
      const folder = path.join(tmp, "runtime", row.id);
      await fs.mkdir(folder, { recursive: true });
      for (const [name, b] of result.files)
        await fs.writeFile(path.join(folder, name), b);
      if (model) {
        await fs.mkdir(path.join(tmp, "maker"), { recursive: true });
        await fs.writeFile(path.join(tmp, "maker", row.id + ".png"), model.png);
        await fs.writeFile(path.join(tmp, "maker", row.id + ".glb"), model.glb);
      }
      report.models.push({
        id: row.id,
        source: relative,
        sourceSha256: digest(bytes),
        license: row.license,
        attribution: row.attribution,
        cache: model?.cache,
        ...result.report,
      });
    }
    for (const row of report.models)
      if (
        digest(await fs.readFile(path.join(base, row.source))) !==
        row.sourceSha256
      )
        throw Error("Changed model input");
    if (digest(await fs.readFile(planPath)) !== report.planHash)
      throw Error("Changed asset plan");
    await fs.writeFile(
      path.join(tmp, "assets-report.json"),
      JSON.stringify(report, null, 2),
    );
    await fs.rename(tmp, out);
    return report;
  } finally {
    if (
      path.dirname(tmp) === path.dirname(out) &&
      path.basename(tmp).startsWith(".assets-")
    )
      await fs.rm(tmp, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 4)
    throw Error("Use asset-plan.mjs PLAN.json NEW_DIRECTORY");
  console.log(await buildAssetPlan(process.argv[2], process.argv[3]));
}
