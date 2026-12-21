// One bounded segment draw and one instanced flash draw, independent of shot count.
export function createTracers(T, { capacity = 32, color = 0xffdb70 } = {}) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4096)
    throw Error("Invalid tracer capacity");
  const root = new T.Group(),
    buffer = new T.BufferAttribute(new Float32Array(capacity * 6), 3);
  buffer.setUsage(T.DynamicDrawUsage);
  const lines = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color }),
  );
  lines.geometry.setAttribute("position", buffer);
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    capacity * 2,
  );
  const matrix = new T.Matrix4();
  root.add(lines, sparks);
  lines.frustumCulled = sparks.frustumCulled = false;
  root.visible = false;
  let count = 0,
    peak = 0,
    dropped = 0,
    closed = false;
  function begin() {
    count = 0;
  }
  function emit(a, b, strength = 1) {
    if (closed) return false;
    if (count >= capacity) {
      dropped++;
      return false;
    }
    buffer.setXYZ(count * 2, a.x, a.y, a.z);
    buffer.setXYZ(count * 2 + 1, b.x, b.y, b.z);
    for (let k = 0; k < 2; k++) {
      const r = (k ? 0.14 : 0.21) * Math.max(0.05, Math.min(1, strength));
      sparks.setMatrixAt(
        count * 2 + k,
        matrix.makeScale(r, r, r).setPosition(k ? b : a),
      );
    }
    count++;
    return true;
  }
  function end() {
    if (closed) return;
    root.visible = !!count;
    peak = Math.max(count, peak);
    lines.geometry.setDrawRange(0, count * 2);
    sparks.count = count * 2;
    if (count) {
      buffer.needsUpdate = true;
      sparks.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    root,
    begin,
    emit,
    end,
    snapshot: () => ({ count, peak, dropped, capacity, closed }),
    dispose() {
      if (closed) return;
      closed = true;
      root.removeFromParent();
      sparks.dispose();
      for (const obj of [lines, sparks]) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
      root.clear();
    },
  };
}
