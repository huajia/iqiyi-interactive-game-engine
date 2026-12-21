// Bake one immutable product into a single indexed, vertex-coloured mesh.
// Labels, glass and custom shaders must retain their original materials.
export function productBatch(T, group, root) {
  const parts = [];
  group.updateMatrixWorld(true);
  group.traverseVisible((o) => {
    if (o.isMesh) parts.push(o);
  });
  if (
    !parts.length ||
    parts.some(
      (o) =>
        !o.material.isMeshToonMaterial ||
        o.material.map ||
        o.material.transparent ||
        o.material.gradientMap ||
        o.isSkinnedMesh ||
        o.isInstancedMesh ||
        !o.geometry.attributes.normal ||
        o.geometry.drawRange.count !== Infinity ||
        o.castShadow !== parts[0].castShadow ||
        o.receiveShadow !== parts[0].receiveShadow ||
        o.material.side !== T.FrontSide ||
        o.matrixWorld.determinant() < 0,
    )
  )
    return null;
  const positions = [],
    normals = [],
    colors = [],
    indices = [],
    inv = new T.Matrix4().copy(group.matrixWorld).invert();
  for (const o of parts) {
    const g = o.geometry
      .clone()
      .applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const { position: p, normal: n, color: c } = g.attributes,
      base = positions.length / 3,
      m = o.material.color;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      if (o.material.vertexColors && c)
        colors.push(m.r * c.getX(i), m.g * c.getY(i), m.b * c.getZ(i));
      else colors.push(m.r, m.g, m.b);
    }
    for (let i = 0; i < (g.index?.count ?? p.count); i++)
      indices.push(base + (g.index ? g.index.getX(i) : i));
    g.dispose();
  }
  const geometry = new T.BufferGeometry();
  for (const [name, data] of [
    ["position", positions],
    ["normal", normals],
    ["color", colors],
  ])
    geometry.setAttribute(name, new T.Float32BufferAttribute(data, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  const material = parts[0].material.clone();
  material.color.set(0xffffff);
  material.vertexColors = true;
  const { castShadow, receiveShadow } = parts[0],
    transform = new T.Matrix4(),
    probe = new T.Sphere();
  let mesh,
    capacity = 0,
    count = 0;
  function grow() {
    capacity = capacity ? capacity * 2 : 16;
    const next = new T.InstancedMesh(geometry, material, capacity);
    next.instanceMatrix.setUsage(T.DynamicDrawUsage);
    next.castShadow = castShadow;
    next.receiveShadow = receiveShadow;
    if (mesh) {
      next.instanceMatrix.array.set(mesh.instanceMatrix.array);
      mesh.removeFromParent();
      mesh.dispose();
    }
    mesh = next;
    root.add(mesh);
  }
  return {
    put(p, scale, angle, frustum) {
      transform.makeRotationY(angle);
      const a = transform.elements;
      for (const i of [0, 2, 5, 8, 10]) a[i] *= scale;
      transform.setPosition(p.x, p.y, p.z);
      if (frustum) {
        probe.copy(geometry.boundingSphere).applyMatrix4(transform);
        probe.radius += 1.1;
        if (!frustum.intersectsSphere(probe)) return;
      }
      if (count === capacity) grow();
      mesh.setMatrixAt(count++, transform);
    },
    finish() {
      if (!mesh) return;
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      count = 0;
    },
    dispose() {
      mesh?.removeFromParent();
      mesh?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
