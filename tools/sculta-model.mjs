import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkDependencies } from "./check-dependencies.mjs";
import { readSceneGLB } from "./scene-glb.mjs";
import { readScultaMesh } from "./sculta-mesh.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));

// Return one evaluated scene. A failed script never produces a partial asset.
export async function compileSculta(
  script,
  { size = 512, view = "iso", scene = false } = {},
) {
  if (!Number.isInteger(size) || size < 16 || size > 2048)
    throw Error("Preview size must be 16–2048");
  const setup = checkDependencies({ root, groups: ["sculta"] });
  if (!setup.passed)
    throw Error(
      "Sculta requires Node 24+ and the pinned authoring package. See docs/sculta.md. " +
        JSON.stringify(setup.issues),
    );
  const { loadSculta } = await import(
    pathToFileURL(
      path.join(root, "work/sculta-deps/node_modules/sculta-3d/lib/index.mjs"),
    )
  );
  const session = (await loadSculta()).createSession();
  try {
    const observation = session.eval(script, { strict: true });
    if (!observation.ok || !Object.keys(observation.parts).length)
      throw Error(observation.text || "Empty model");
    const glb = Buffer.from(session.exportSceneBytes("glb"));
    const png = Buffer.from(session.exportScenePngBytes(size, view));
    if (
      glb.toString("ascii", 0, 4) !== "glTF" ||
      glb.readUInt32LE(8) !== glb.length ||
      !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      throw Error("Incomplete model export");
    return {
      glb,
      png,
      mesh: readScultaMesh(glb),
      observation,
      ...(scene ? { scene: readSceneGLB(glb) } : {}),
    };
  } finally {
    session.free();
  }
}

export async function runScultaCli(args = process.argv.slice(2)) {
  const [source, destination] = args;
  if (!source || !destination || args.length !== 2)
    throw Error(
      "Usage: node tools/sculta-model.mjs input.sculta NEW_OUTPUT_DIRECTORY",
    );
  const out = path.resolve(destination);
  const exists = await fs.lstat(out).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (exists) throw Error("Choose a new output directory");
  const result = await compileSculta(await fs.readFile(source, "utf8"));
  await fs.mkdir(path.dirname(out), { recursive: true });
  const staged = await fs.mkdtemp(path.join(path.dirname(out), ".sculta-"));
  try {
    await fs.writeFile(path.join(staged, "model.glb"), result.glb);
    await fs.writeFile(
      path.join(staged, "mesh.json"),
      JSON.stringify(result.mesh),
    );
    await fs.writeFile(path.join(staged, "preview.png"), result.png);
    await fs.writeFile(
      path.join(staged, "model-info.json"),
      JSON.stringify(result.observation, null, 2),
    );
    await fs.rename(staged, out);
    console.log(out);
  } finally {
    if (
      path.dirname(staged) !== path.dirname(out) ||
      !path.basename(staged).startsWith(".sculta-")
    )
      throw Error("Unexpected staging directory");
    await fs.rm(staged, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await runScultaCli();
