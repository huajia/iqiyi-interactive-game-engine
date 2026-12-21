import { readSceneGLB, point, product, normalTransform } from "./scene-glb.mjs";

// Compatibility output for static toon renderers. Full assets use readSceneGLB.
export function readScultaMesh(glb) {
  const scene = readSceneGLB(glb);
  if (scene.skins.length || scene.clips.length || scene.images.length)
    throw Error("Use the scene reader for animated or textured meshes");
  const parts = [],
    world = [];
  for (const node of scene.nodes) {
    const m =
      node.parent === -1
        ? node.matrix
        : product(world[node.parent], node.matrix);
    world.push(m);
    const { cof, reverse } = normalTransform(m);
    for (const id of node.primitives) {
      const p = scene.primitives[id];
      if (!p.normals) throw Error("Missing Sculta normals");
      const color = scene.materials[p.material].base.slice(0, 3);
      const uv = p.uv ? { uv: p.uv.slice() } : {};
      if (m.every((v, i) => v === (i % 5 === 0 ? 1 : 0))) {
        // Preserve the exporter's original float32 values, including unit normals.
        parts.push({
          name: node.name,
          positions: p.positions.slice(),
          normals: p.normals.slice(),
          indices: p.indices.slice(),
          color,
          ...uv,
        });
        continue;
      }
      const positions = [],
        normals = [],
        indices = p.indices.slice();
      for (let i = 0; i < p.positions.length; i += 3) {
        const v = point(m, ...p.positions.slice(i, i + 3));
        if (!v.every(Number.isFinite)) throw Error("Non-finite Sculta vertex");
        positions.push(...v);
        const [x, y, z] = p.normals.slice(i, i + 3);
        const n = [0, 1, 2].map(
          (j) => cof[j] * x + cof[j + 3] * y + cof[j + 6] * z,
        );
        const size = Math.hypot(...n);
        if (!Number.isFinite(size) || !size)
          throw Error("Invalid Sculta normal");
        normals.push(...n.map((x) => x / size));
      }
      if (reverse)
        for (let i = 0; i < indices.length; i += 3)
          [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
      parts.push({
        name: node.name,
        positions,
        normals,
        indices,
        color,
        ...uv,
      });
    }
  }
  return { schema: 1, parts };
}
