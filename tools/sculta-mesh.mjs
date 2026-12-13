// Convert static indexed scenes produced by the pinned Sculta exporter, including
// translation/scaling of repeated primitives. Not a general glTF/PBR importer.
// Positions are already Y-up and in metres. Fail visibly if that contract changes.
export function readScultaMesh(glb) {
  const jsonLength = glb.readUInt32LE(12);
  const scene = JSON.parse(glb.toString("utf8", 20, 20 + jsonLength));
  const binary = glb.subarray(28 + jsonLength);
  function values(index, type, components) {
    const accessor = scene.accessors[index];
    const view = scene.bufferViews[accessor.bufferView];
    const scalar = accessor.componentType;
    const size = scalar === 5123 ? 2 : 4;
    const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const count = accessor.count * components;
    if (
      accessor.type !== type ||
      accessor.sparse ||
      view.buffer !== 0 ||
      view.byteStride ||
      !(components === 3
        ? scalar === 5126
        : scalar === 5123 || scalar === 5125) ||
      start + count * size > binary.length
    )
      throw Error("Unsupported Sculta accessor");
    return Array.from({ length: count }, (_, n) => {
      const offset = start + n * size;
      if (scalar === 5126) return binary.readFloatLE(offset);
      return scalar === 5123
        ? binary.readUInt16LE(offset)
        : binary.readUInt32LE(offset);
    });
  }
  const parts = [];
  for (const id of scene.scenes[scene.scene ?? 0].nodes) {
    const node = scene.nodes[id];
    if (node.children || node.matrix || node.rotation)
      throw Error("Unsupported Sculta node transform");
    const translation = node.translation ?? [0, 0, 0],
      scale = node.scale ?? [1, 1, 1];
    if (
      translation.length !== 3 ||
      scale.length !== 3 ||
      !translation.every(Number.isFinite) ||
      !scale.every((n) => Number.isFinite(n) && n !== 0)
    )
      throw Error("Invalid Sculta node transform");
    for (const primitive of scene.meshes[node.mesh].primitives) {
      if ((primitive.mode ?? 4) !== 4) throw Error("Expected Sculta triangles");
      const positions = values(primitive.attributes.POSITION, "VEC3", 3);
      const normals = values(primitive.attributes.NORMAL, "VEC3", 3);
      const indices = values(primitive.indices, "SCALAR", 1);
      if (
        indices.length % 3 ||
        normals.length !== positions.length ||
        indices.some((i) => i >= positions.length / 3)
      )
        throw Error("Invalid Sculta triangles");
      if (node.translation || node.scale) {
        for (let i = 0; i < positions.length; i += 3) {
          const normal = normals
              .slice(i, i + 3)
              .map((n, axis) => n / scale[axis]),
            size = Math.hypot(...normal);
          if (!Number.isFinite(size) || size === 0)
            throw Error("Invalid Sculta normal");
          for (let axis = 0; axis < 3; axis++) {
            positions[i + axis] =
              positions[i + axis] * scale[axis] + translation[axis];
            normals[i + axis] = normal[axis] / size;
          }
        }
        if (scale[0] * scale[1] * scale[2] < 0)
          for (let i = 0; i < indices.length; i += 3)
            [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
      }
      const material =
        scene.materials?.[primitive.material]?.pbrMetallicRoughness;
      parts.push({
        name: node.name,
        positions,
        normals,
        indices,
        color: (material?.baseColorFactor ?? [1, 1, 1, 1]).slice(0, 3),
      });
    }
  }
  if (!parts.length) throw Error("Empty Sculta scene");
  return { schema: 1, parts };
}
