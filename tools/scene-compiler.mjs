import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
const threeWebEntry = fileURLToPath(import.meta.resolve("three"));
import { readSceneGLB } from "./scene-glb.mjs";
const hash = (b) => createHash("sha256").update(b).digest("hex");
async function simplifier() {
  const modulePath = path.resolve(
    path.dirname(threeWebEntry),
    "../examples/jsm/libs/meshopt_simplifier.module.js",
  );
  if (
    hash(await fs.readFile(modulePath)) !==
    "614402ffac05c8a40711f0d9a5d9a904dadc3ee2e7ed56d4568751dbd7fc8c35"
  )
    throw Error("Meshoptimizer source changed");
  const { MeshoptSimplifier: s } = await import(pathToFileURL(modulePath));
  await s.ready;
  return s;
}
// Derived index buffers share the original vertex attributes. No texture or joint baking.
export async function compileSceneAsset(
  glb,
  {
    ratios = [0.5, 0.2],
    error = 0.025,
    maxTriangles = 100000,
    maxVertices = 200000,
    maxBytes = 16000000,
    requiredAnchors = [],
    attachments = {},
  } = {},
) {
  if (
    !Array.isArray(ratios) ||
    ratios.length > 4 ||
    !ratios.every(
      (r, i) => Number.isFinite(r) && r > 0 && r < (ratios[i - 1] ?? 1),
    ) ||
    !Number.isFinite(error) ||
    error < 0 ||
    error > 1 ||
    ![maxTriangles, maxVertices, maxBytes].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    )
  )
    throw Error("Invalid model budget");
  const scene = readSceneGLB(glb),
    files = new Map(),
    anchors = new Set();
  for (const [key, spec] of Object.entries(attachments)) {
    const targets = scene.nodes.filter((n) => n.name === spec.node);
    if (
      !key ||
      targets.length !== 1 ||
      !Array.isArray(spec.point) ||
      spec.point.length !== 3 ||
      !spec.point.every(Number.isFinite) ||
      Object.hasOwn(targets[0].anchors ?? {}, key)
    )
      throw Error("Invalid attachment " + key);
    const target = targets[0];
    target.anchors = { ...target.anchors, [key]: spec.point.slice() };
  }
  const stats = {
    vertices: 0,
    triangles: 0,
    instances: 0,
    instanceTriangles: 0,
    lodBuffers: 0,
    textureBytes: 0,
  };
  for (const n of scene.nodes) {
    for (const name of Object.keys(n.anchors ?? {})) {
      if (anchors.has(name)) throw Error("Duplicate anchor " + name);
      anchors.add(name);
    }
    for (const i of n.primitives) {
      stats.instances++;
      stats.instanceTriangles += scene.primitives[i].indices.length / 3;
    }
  }
  for (const name of requiredAnchors)
    if (!anchors.has(name)) throw Error("Missing anchor " + name);
  for (const p of scene.primitives) {
    stats.vertices += p.positions.length / 3;
    stats.triangles += p.indices.length / 3;
  }
  if (stats.vertices > maxVertices || stats.instanceTriangles > maxTriangles)
    throw Error("Scene exceeds geometry budget");
  for (const p of scene.primitives) {
    if (!ratios.length || p.indices.length < 96 || p.joints) continue;
    const s = await simplifier(),
      source = new Uint32Array(p.indices),
      positions = new Float32Array(p.positions);
    let last = source.length;
    for (const r of ratios) {
      const [out, loss] = s.simplify(
        source,
        positions,
        3,
        Math.max(3, Math.floor((source.length * r) / 3) * 3),
        error,
        ["LockBorder"],
      );
      if (
        out.length >= 3 &&
        out.length < last &&
        out.length % 3 === 0 &&
        Number.isFinite(loss)
      ) {
        (p.lods ??= []).push({ indices: Array.from(out), error: loss });
        stats.lodBuffers++;
        last = out.length;
      }
    }
  }
  scene.images = scene.images.map(({ bytes, mime, sampler }) => {
    const file = hash(bytes) + "." + mime.split("/")[1];
    if (!files.has(file)) {
      files.set(file, bytes);
      stats.textureBytes += bytes.length;
    }
    return { file, sampler };
  });
  const bytes = Buffer.from(JSON.stringify(scene));
  if (bytes.length + stats.textureBytes > maxBytes)
    throw Error("Scene exceeds byte budget");
  files.set("scene.json", bytes);
  const report = {
    inputSha256: hash(glb),
    stats,
    anchors: [...anchors],
    clips: scene.clips.map((c) => c.name),
    files: [...files].map(([name, b]) => ({
      name,
      sha256: hash(b),
      bytes: b.length,
    })),
  };
  return { scene, files, report };
}
export async function writeSceneAsset(source, destination, options) {
  const out = path.resolve(destination);

  await fs.lstat(out).then(
    () => {
      throw Error("Choose a new output directory");
    },
    (e) => {
      if (e.code !== "ENOENT") throw e;
    },
  );
  const result = await compileSceneAsset(await fs.readFile(source), options);
  await fs.mkdir(path.dirname(out), { recursive: true });
  const temp = await fs.mkdtemp(path.join(path.dirname(out), ".scene-"));
  try {
    for (const [file, b] of result.files)
      await fs.writeFile(path.join(temp, file), b, { flag: "wx" });
    await fs.rename(temp, out);
    return result.report;
  } finally {
    if (
      path.dirname(temp) === path.dirname(out) &&
      path.basename(temp).startsWith(".scene-")
    )
      await fs.rm(temp, { recursive: true, force: true });
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 4)
    throw Error("Use scene-compiler.mjs input.glb NEW_DIRECTORY");
  console.log(
    JSON.stringify(
      await writeSceneAsset(process.argv[2], process.argv[3]),
      null,
      2,
    ),
  );
}
