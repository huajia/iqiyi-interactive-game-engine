import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { compileSculta } from "../tools/sculta-model.mjs";
import { checkDependencies } from "../tools/check-dependencies.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const installed =
  Number(process.versions.node.split(".")[0]) >= 24 &&
  existsSync(
    new URL(
      "../work/sculta-deps/node_modules/sculta-3d/package.json",
      import.meta.url,
    ),
  );
test("Sculta is opt-in and points to a pinned package outside player code", async () => {
  const lock = JSON.parse(
    await fs.readFile(path.join(root, "tools/sculta.lock.json"), "utf8"),
  );
  const spec = lock.groups.sculta;
  assert.equal(spec.packages[0].name, "sculta-3d");
  assert.equal(spec.packages[0].version, "0.4.6");
  assert.match(spec.packages[0].files["wasm/sculta.wasm"], /^[a-f0-9]{64}$/);
  assert.equal(spec.directory, "work/sculta-deps/node_modules");
  assert.ok(spec.install[0].includes("sculta-3d@" + spec.packages[0].version));
});
test(
  "Sculta exports every watertight part, metre-scale mesh and rendered PNG",
  { skip: !installed },
  async () => {
    const setup = checkDependencies({ groups: ["sculta"] });
    assert.equal(setup.passed, true, JSON.stringify(setup.issues));
    assert.equal(setup.checked[0].name, "sculta-3d");
    assert.equal(setup.checked[0].version, "0.4.6");
    const source = await fs.readFile(
      new URL("../examples/sculta/beacon.sculta", import.meta.url),
      "utf8",
    );
    const result = await compileSculta(source, { size: 128 });
    const gltf = JSON.parse(
      result.glb.toString("utf8", 20, 20 + result.glb.readUInt32LE(12)),
    );
    assert.deepEqual(
      gltf.nodes.map((n) => n.name),
      result.mesh.parts.map((p) => p.name),
    );
    assert.equal(result.mesh.parts.length, 6);
    assert.equal(result.png.readUInt32BE(16), 128);
    for (const part of result.mesh.parts) {
      const stats = result.observation.parts[part.name];
      assert.ok(stats.watertight);
      assert.equal(stats.boundary_edges, 0);
      assert.equal(part.indices.length / 3, stats.tris);
      assert.ok(
        part.positions.every(Number.isFinite) &&
          part.normals.every(Number.isFinite),
      );
    }
    const base = result.mesh.parts.find((p) => p.name === "base"),
      xs = base.positions.filter((_, i) => i % 3 === 0);
    assert.ok(
      Math.abs(Math.max(...xs) - Math.min(...xs) - 0.048) < 1e-7,
      "4.8 cm exports as 0.048 m",
    );
  },
);
test(
  "Sculta repeated parts keep exporter transforms and separate mesh arrays",
  { skip: !installed },
  async () => {
    const result = await compileSculta(
      'units("m")\nleft = box(0.14,0.14,1.4) | move(-1.25,0,2.02)\nright = box(0.14,0.14,1.4) | move(1.25,0,2.02)',
      { size: 64 },
    );
    const left = result.mesh.parts.find((p) => p.name === "left"),
      right = result.mesh.parts.find((p) => p.name === "right");
    assert.ok(left && right);
    assert.notEqual(left.positions, right.positions);
    for (let i = 0; i < left.positions.length; i += 3) {
      assert.ok(Math.abs(right.positions[i] - left.positions[i] - 2.5) < 1e-5);
      assert.ok(
        Math.abs(right.positions[i + 1] - left.positions[i + 1]) < 1e-5,
      );
    }
    for (const p of result.mesh.parts)
      for (let i = 0; i < p.normals.length; i += 3)
        assert.ok(
          Math.abs(Math.hypot(...p.normals.slice(i, i + 3)) - 1) < 1e-5,
        );
  },
);
test(
  "failed or empty modeling scripts reject without leaking parts into the next session",
  { skip: !installed },
  async () => {
    await assert.rejects(
      compileSculta("kept = box(1,1,1)\nbroken = no_such_primitive(2)"),
    );
    await assert.rejects(compileSculta(""));
    const result = await compileSculta("fresh = box(1,1,1)", { size: 16 });
    assert.deepEqual(Object.keys(result.observation.parts), ["fresh"]);
  },
);
test(
  "Sculta CLI preserves existing output on failure and removes incomplete staging files",
  { skip: !installed },
  async () => {
    const parent = await fs.mkdtemp(path.join(root, "work/sculta-cli-"));
    const run = (source, out) =>
      spawnSync(process.execPath, ["tools/sculta-model.mjs", source, out], {
        cwd: root,
        encoding: "utf8",
        windowsHide: true,
      });
    try {
      const out = path.join(parent, "model"),
        source = "examples/sculta/beacon.sculta";
      const first = run(source, out);
      assert.equal(first.status, 0, first.stderr);
      for (const name of [
        "model.glb",
        "mesh.json",
        "preview.png",
        "model-info.json",
      ])
        assert.ok((await fs.stat(path.join(out, name))).size > 0);
      const original = await fs.readFile(path.join(out, "model.glb"));
      assert.notEqual(run(source, out).status, 0);
      const badSource = path.join(parent, "bad.sculta");
      await fs.writeFile(badSource, "broken = no_such_primitive(2)");
      assert.notEqual(run(badSource, out).status, 0);
      assert.deepEqual(
        await fs.readFile(path.join(out, "model.glb")),
        original,
      );
      assert.equal(
        (await fs.readdir(parent)).some((p) => p.startsWith(".sculta-")),
        false,
      );
    } finally {
      assert.equal(path.dirname(parent), path.join(root, "work"));
      assert.ok(path.basename(parent).startsWith("sculta-cli-"));
      await fs.rm(parent, { recursive: true, force: true });
    }
  },
);
