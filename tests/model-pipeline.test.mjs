import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

import { readSceneGLB } from "../tools/scene-glb.mjs";
import { readScultaMesh } from "../tools/sculta-mesh.mjs";
import { compileSceneAsset } from "../tools/scene-compiler.mjs";
import { buildAssetPlan } from "../tools/asset-plan.mjs";
import * as T from "three";
import { mountSceneAsset, openSceneAsset } from "../src/index.mjs";
function change(file, mutate) {
  const offset = 20 + file.readUInt32LE(12),
    data = JSON.parse(file.toString("utf8", 20, offset));
  mutate(data);
  const json = Buffer.from(JSON.stringify(data)),
    bytes = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)]);
  const b = Buffer.concat([file.subarray(0, 20), bytes, file.subarray(offset)]);
  b.writeUInt32LE(b.length, 8);
  b.writeUInt32LE(bytes.length, 12);
  return b;
}
function triangle() {
  const json = {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0] }],
    nodes: [
      {
        translation: [1, 2, 3],
        rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
        children: [1],
      },
      {
        matrix: [-2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
        name: "leaf",
        mesh: 0,
      },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.1, 0.2, 0.3, 0.4],
          roughnessFactor: 0.3,
          metallicFactor: 0.9,
        },
      },
    ],
    buffers: [{ byteLength: 96 }],
    bufferViews: [{ buffer: 0, byteLength: 96, byteStride: 32 }],
    accessors: [0, 12, 24].map((offset, i) => ({
      bufferView: 0,
      byteOffset: offset,
      componentType: 5126,
      type: i === 2 ? "VEC2" : "VEC3",
      count: 3,
    })),
  };
  const bytes = Buffer.from(JSON.stringify(json)),
    meta = Buffer.concat([bytes, Buffer.alloc(-bytes.length & 3, 32)]);
  const raw = Buffer.from(
    new Float32Array([
      0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1,
    ]).buffer,
  );
  const h = Buffer.alloc(20),
    bin = Buffer.alloc(8);
  h.write("glTF");
  h.writeUInt32LE(2, 4);
  h.writeUInt32LE(28 + meta.length + 96, 8);
  h.writeUInt32LE(meta.length, 12);
  h.write("JSON", 16);
  bin.writeUInt32LE(96);
  bin.write("BIN", 4);
  return Buffer.concat([h, meta, bin, raw]);
}
test("nested TRS, matrix, mirror winding, UV and PBR survive the appropriate paths", () => {
  const file = triangle(),
    part = readScultaMesh(file).parts[0],
    scene = readSceneGLB(file);
  assert.equal(part.name, "leaf");
  assert.deepEqual(
    part.positions.map((v) => Math.round(v * 1000) / 1000),
    [1, 2, 3, 1, 0, 3, -2, 2, 3],
  );
  assert.deepEqual(part.indices, [0, 2, 1]);
  assert.deepEqual(part.uv, [0, 0, 1, 0, 0, 1]);
  assert.equal(scene.nodes[1].parent, 0);
  assert.equal(scene.materials[0].metallic, 0.9);
  assert.deepEqual(scene.materials[0].base, [0.1, 0.2, 0.3, 0.4]);
  assert.equal(scene.materials[0].roughness, 0.3);
});
test("bad headers, byte lengths, cycles, singular transforms and sparse attributes stop import", () => {
  const input = triangle();
  assert.throws(() => readSceneGLB(input.subarray(0, input.length - 1)));
  for (const mutate of [
    (d) => (d.bufferViews[0].byteLength = 8),
    (d) => (d.nodes[1].children = [0]),
    (d) => (d.nodes[0].scale = [1, 0, 1]),
    (d) => (d.accessors[0].sparse = {}),
    (d) => (d.accessors[1].count = 1),
  ])
    assert.throws(() => readSceneGLB(change(input, mutate)));
});
test("budgets, named attachments and Three.js resource cleanup apply to compiled scenes", async () => {
  const glb = triangle();
  await assert.rejects(
    compileSceneAsset(glb, { requiredAnchors: ["tip"] }),
    /Missing anchor/,
  );
  await assert.rejects(compileSceneAsset(glb, { maxBytes: 60 }), /byte budget/);
  const { scene, report } = await compileSceneAsset(glb, {
    attachments: { tip: { node: "leaf", point: [1, 0, 0] } },
  });
  assert.deepEqual(report.anchors, ["tip"]);
  const m = mountSceneAsset(T, scene);
  const p = m.anchor("tip").getWorldPosition(new T.Vector3());
  assert.ok(p.distanceTo(new T.Vector3(1, 0, 3)) < 1e-6);
  m.contextLost();
  m.update(0.2);
  m.dispose();
  m.dispose();
  assert.equal(m.snapshot().resources, 0);
  const loaded = await openSceneAsset(T, "scene.json", {
    read: async () => new Blob([JSON.stringify(scene)]),
  });
  assert.ok(loaded.anchor("tip"));
  loaded.dispose();
});
test("asset plans stage complete results and preserve previous builds", async () => {
  const work = await fs.mkdtemp(path.resolve("work/asset-plan-test-"));
  try {
    const source = path.join(work, "part.glb"),
      plan = path.join(work, "plan.json"),
      dir = path.join(work, "bundle");
    await fs.writeFile(source, triangle());
    const row = {
      id: "part",
      source: "part.glb",
      license: "Original",
      attribution: "Fixture",
    };
    await fs.writeFile(
      plan,
      JSON.stringify({
        schema: 1,
        assets: [row, { ...row, id: "other", require: { parts: ["missing"] } }],
      }),
    );
    await assert.rejects(buildAssetPlan(plan, dir), /missing/);
    assert.equal(existsSync(dir), false);
    await fs.writeFile(plan, JSON.stringify({ schema: 1, assets: [row] }));
    await buildAssetPlan(plan, dir);
    await assert.rejects(buildAssetPlan(plan, dir));
    assert.ok(existsSync(path.join(dir, "runtime/part/scene.json")));
  } finally {
    if (
      path.dirname(work) === path.resolve("work") &&
      path.basename(work).startsWith("asset-plan-test-")
    )
      await fs.rm(work, { recursive: true, force: true });
  }
});

test("a skinned triangle moves its socket before rendering and can blend clips", async () => {
  const bytes = Buffer.concat([
    Buffer.alloc(12),
    Buffer.from(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]).buffer),
    Buffer.from(new Float32Array([0, 1]).buffer),
    Buffer.from(new Float32Array([0, 0, 0, 2, 0, 0]).buffer),
  ]);
  const mesh = change(triangle(), (d) => {
    d.nodes = [
      { name: "mesh", mesh: 0, skin: 0 },
      { name: "joint", extras: { anchors: { socket: [0, 0, 0] } } },
    ];
    d.scenes[0].nodes = [0, 1];
    d.skins = [{ joints: [1] }];
    const add = (byteOffset, byteLength, componentType, type, count) => {
      const bufferView =
        d.bufferViews.push({ buffer: 0, byteOffset, byteLength }) - 1;
      return d.accessors.push({ bufferView, componentType, type, count }) - 1;
    };
    const a = d.meshes[0].primitives[0].attributes;
    a.JOINTS_0 = add(96, 12, 5121, "VEC4", 3);
    a.WEIGHTS_0 = add(108, 48, 5126, "VEC4", 3);
    const input = add(156, 8, 5126, "SCALAR", 2),
      output = add(164, 24, 5126, "VEC3", 2);
    d.animations = ["LINEAR", "STEP"].map((interpolation) => ({
      name: interpolation,
      samplers: [{ input, output, interpolation }],
      channels: [{ sampler: 0, target: { node: 1, path: "translation" } }],
    }));
    d.buffers[0].byteLength += bytes.length;
  });
  const glb = Buffer.concat([mesh, bytes]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(96 + bytes.length, 20 + glb.readUInt32LE(12));
  const { scene } = await compileSceneAsset(glb);
  const m = mountSceneAsset(T, scene);
  m.play("LINEAR", 0);
  m.update(0.5);
  assert.ok(
    Math.abs(m.anchor("socket").getWorldPosition(new T.Vector3()).x - 1) < 1e-5,
  );
  m.play("STEP", 0.1);
  m.update(0.2);
  assert.equal(m.snapshot().active, "STEP");
  let bones = 0;
  m.root.traverse((o) => {
    if (o.isSkinnedMesh) bones += o.skeleton.bones.length;
  });
  assert.equal(bones, 1);
  m.dispose();
  assert.throws(() =>
    readSceneGLB(
      change(
        glb,
        (d) => (d.animations[0].samplers[0].interpolation = "CUBICSPLINE"),
      ),
    ),
  );
  assert.throws(() =>
    readSceneGLB(change(glb, (d) => (d.skins[0].joints = [32]))),
  );
});
test("two static copies share one batch when their transforms allow it", async () => {
  const glb = change(triangle(), (d) => {
    d.nodes = [{ mesh: 0 }, { mesh: 0, translation: [1, 0, 0] }];
    d.scenes[0].nodes = [0, 1];
  });
  const { scene } = await compileSceneAsset(glb);
  const m = mountSceneAsset(T, scene, { cellSize: 12 });
  assert.equal(m.snapshot().batched, 2);
  assert.equal(m.snapshot().batches, 1);
  m.dispose();
});
