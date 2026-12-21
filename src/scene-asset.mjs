// Maker-side standard for palette-styled static meshes. USD/MDL, texture baking
// and rig/animation extraction belong to source adapters, never to this reader.
export function prepareStaticSceneAsset({
  id,
  parts,
  source,
  metersPerUnit = 1,
  upAxis = "y",
  palette,
  anchors = {},
  maxTriangles = 5000,
  maxVertices = 100000,
} = {}) {
  if (
    typeof id !== "string" ||
    !id ||
    !Array.isArray(parts) ||
    !parts.length ||
    parts.length > 128 ||
    !Number.isFinite(metersPerUnit) ||
    metersPerUnit <= 0 ||
    !["y", "z"].includes(upAxis) ||
    !Number.isSafeInteger(maxTriangles) ||
    maxTriangles < 1 ||
    !Number.isSafeInteger(maxVertices) ||
    maxVertices < 1 ||
    !source ||
    ["uri", "revision", "license", "attribution"].some(
      (k) => typeof source[k] !== "string" || !source[k],
    )
  )
    throw Error("Invalid static asset contract");
  const validColor = (c) =>
    Array.isArray(c) &&
    c.length === 3 &&
    c.every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
  if (
    palette !== undefined &&
    (!Array.isArray(palette) ||
      !palette.length ||
      palette.length > 32 ||
      palette.some((c) => !validColor(c)))
  )
    throw Error("Invalid asset palette");
  const rotate = (x, y, z) => (upAxis === "z" ? [x, z, -y] : [x, y, z]),
    bounds = {
      min: [Infinity, Infinity, Infinity],
      max: [-Infinity, -Infinity, -Infinity],
    };
  let triangles = 0,
    vertices = 0;
  for (const part of parts) {
    if (
      !Array.isArray(part.positions) ||
      part.positions.length % 3 ||
      !part.positions.length ||
      !Array.isArray(part.normals) ||
      part.normals.length !== part.positions.length ||
      !Array.isArray(part.indices) ||
      part.indices.length % 3 ||
      !part.indices.length ||
      !validColor(part.color) ||
      part.positions.some((n) => !Number.isFinite(n)) ||
      part.normals.some((n) => !Number.isFinite(n)) ||
      part.indices.some(
        (n) =>
          !Number.isSafeInteger(n) || n < 0 || n >= part.positions.length / 3,
      )
    )
      throw Error("Invalid static mesh part");
    triangles += part.indices.length / 3;
    vertices += part.positions.length / 3;
  }
  if (triangles > maxTriangles || vertices > maxVertices)
    throw Error("Static asset exceeds geometry budget");
  const prepared = parts.map((part) => {
    const positions = [],
      normals = [];
    for (let i = 0; i < part.positions.length; i += 3) {
      const point = rotate(...part.positions.slice(i, i + 3)).map(
          (n) => n * metersPerUnit,
        ),
        normal = rotate(...part.normals.slice(i, i + 3)),
        length = Math.hypot(...normal);
      if (
        !point.every(Number.isFinite) ||
        !Number.isFinite(length) ||
        length < 1e-8
      )
        throw Error("Invalid static mesh normal");
      for (let c = 0; c < 3; c++) {
        positions.push(point[c]);
        normals.push(normal[c] / length || 0);
        bounds.min[c] = Math.min(bounds.min[c], point[c]);
        bounds.max[c] = Math.max(bounds.max[c], point[c]);
      }
    }
    const color = palette
      ? [...palette].sort(
          (a, b) =>
            a.reduce((n, c, i) => n + (c - part.color[i]) ** 2, 0) -
            b.reduce((n, c, i) => n + (c - part.color[i]) ** 2, 0),
        )[0]
      : part.color;
    if (
      part.uv &&
      (!Array.isArray(part.uv) ||
        part.uv.length * 3 !== positions.length * 2 ||
        !part.uv.every(Number.isFinite))
    )
      throw Error("Invalid asset UV");
    return {
      ...(typeof part.name === "string" ? { name: part.name } : {}),
      positions,
      normals,
      indices: [...part.indices],
      color: [...color],
      ...(part.uv ? { uv: part.uv.slice() } : {}),
    };
  });
  const dimensions = bounds.max.map((n, i) => n - bounds.min[i]);
  if (!dimensions.every(Number.isFinite))
    throw Error("Static asset extent overflow");
  const pivot = [
    bounds.min[0] * 0.5 + bounds.max[0] * 0.5,
    bounds.min[1],
    bounds.min[2] * 0.5 + bounds.max[2] * 0.5,
  ];
  for (const part of prepared)
    for (let i = 0; i < part.positions.length; i++)
      part.positions[i] -= pivot[i % 3];
  const ports = {};
  for (const [name, value] of Object.entries(anchors)) {
    if (
      !Array.isArray(value) ||
      value.length !== 3 ||
      !value.every(Number.isFinite)
    )
      throw Error("Invalid asset anchor");
    ports[name] = rotate(...value).map((n, i) => n * metersPerUnit - pivot[i]);
  }
  return {
    id,
    parts: prepared,
    metersPerUnit: 1,
    upAxis: "y",
    pivot: "floor-center",
    dimensions,
    anchors: ports,
    source: { ...source },
    stats: { triangles, vertices, parts: prepared.length },
    materialMode: palette ? "palette-flat" : "source-flat",
  };
}
