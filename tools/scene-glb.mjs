// Authoring only. Single-buffer glTF 2, metres, Y up, column-major transforms.
const check = (ok, why) => {
  if (!ok) throw Error("Invalid or unsupported GLB: " + why);
};
const uint = (n) => Number.isSafeInteger(n) && n >= 0;
const get = (list, i, label) => {
  check(
    Array.isArray(list) && uint(i) && i < list.length && list[i] != null,
    label,
  );
  return list[i];
};
const vector = (a, n, label) => {
  check(Array.isArray(a) && a.length === n && a.every(Number.isFinite), label);
  return a.slice();
};
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function product(a, b) {
  return b.map((_, i) => {
    const r = i % 4,
      c = i - r;
    return (
      a[r] * b[c] +
      a[r + 4] * b[c + 1] +
      a[r + 8] * b[c + 2] +
      a[r + 12] * b[c + 3]
    );
  });
}
function matrix(n) {
  if (n.matrix !== undefined) {
    check(
      n.translation === undefined &&
        n.rotation === undefined &&
        n.scale === undefined,
      "matrix plus TRS",
    );
    const m = vector(n.matrix, 16, "matrix");
    check(!m[3] && !m[7] && !m[11] && m[15] === 1, "affine matrix");
    return m;
  }
  const [a, b, c] = vector(n.scale ?? [1, 1, 1], 3, "scale");
  let [x, y, z, w] = vector(n.rotation ?? [0, 0, 0, 1], 4, "quaternion");
  const q = Math.hypot(x, y, z, w);
  check(Math.abs(q - 1) < 0.001, "quaternion length");
  x /= q;
  y /= q;
  z /= q;
  w /= q;
  return [
    (1 - 2 * (y * y + z * z)) * a,
    2 * (x * y + z * w) * a,
    2 * (x * z - y * w) * a,
    0,
    2 * (x * y - z * w) * b,
    (1 - 2 * (x * x + z * z)) * b,
    2 * (y * z + x * w) * b,
    0,
    2 * (x * z + y * w) * c,
    2 * (y * z - x * w) * c,
    (1 - 2 * (x * x + y * y)) * c,
    0,
    ...vector(n.translation ?? [0, 0, 0], 3, "translation"),
    1,
  ];
}
export function normalTransform(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m;
  const cof = [
    e * i - f * h,
    f * g - d * i,
    d * h - e * g,
    h * c - i * b,
    i * a - g * c,
    g * b - h * a,
    b * f - c * e,
    c * d - a * f,
    a * e - b * d,
  ];
  const det = a * cof[0] + b * cof[1] + c * cof[2];
  check(Number.isFinite(det) && det !== 0, "singular transform");
  return { reverse: det < 0, cof: cof.map((v) => v / Math.sign(det)) };
}
export function point(m, x, y, z) {
  return [0, 1, 2].map(
    (i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12],
  );
}
function reader(file) {
  check(
    Buffer.isBuffer(file) &&
      file.length >= 48 &&
      file.length <= 67108864 &&
      file.toString("ascii", 0, 4) === "glTF" &&
      file.readUInt32LE(4) === 2 &&
      file.readUInt32LE(8) === file.length,
    "header",
  );
  const length = file.readUInt32LE(12),
    end = 20 + length;
  check(
    length % 4 === 0 &&
      end + 8 <= file.length &&
      file.readUInt32LE(16) === 0x4e4f534a &&
      file.readUInt32LE(end + 4) === 0x004e4942,
    "chunk types",
  );
  const size = file.readUInt32LE(end);
  check(size % 4 === 0 && end + 8 + size === file.length, "binary chunk");
  const data = JSON.parse(
    new TextDecoder("utf8", { fatal: true }).decode(file.subarray(20, end)),
  );
  const buffer = get(data.buffers, 0, "buffer");
  check(
    data.asset?.version === "2.0" &&
      !data.extensionsRequired?.length &&
      data.buffers.length === 1 &&
      !("uri" in buffer) &&
      uint(buffer.byteLength) &&
      size >= buffer.byteLength &&
      size - buffer.byteLength < 4,
    "buffer or required extension",
  );
  const bin = file.subarray(end + 8, end + 8 + buffer.byteLength);
  function view(id) {
    const v = get(data.bufferViews, id, "view"),
      start = v.byteOffset ?? 0;
    check(
      v.buffer === 0 &&
        uint(start) &&
        uint(v.byteLength) &&
        start + v.byteLength <= bin.length &&
        !v.extensions,
      "view bounds",
    );
    return {
      bytes: bin.subarray(start, start + v.byteLength),
      stride: v.byteStride,
      start,
    };
  }
  let scalars = 0;
  function read(id, type, allowed = [5126], mode = "raw") {
    const a = get(data.accessors, id, "accessor"),
      c = a.componentType,
      n = { VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16, SCALAR: 1 }[type];
    check(
      a.type === type &&
        allowed.includes(c) &&
        !a.sparse &&
        uint(a.count) &&
        a.count > 0,
      "accessor format",
    );
    const { bytes, stride, start } = view(a.bufferView),
      offset = a.byteOffset ?? 0,
      len = c === 5121 ? 1 : c === 5123 ? 2 : 4;
    const step = stride ?? n * len;
    check(
      uint(offset) &&
        (start + offset) % len === 0 &&
        offset % len === 0 &&
        uint(step) &&
        step >= n * len &&
        (stride === undefined || (step <= 252 && step % 4 === 0)) &&
        offset + (a.count - 1) * step + n * len <= bytes.length,
      "accessor range",
    );
    check((scalars += n * a.count) <= 12000000, "decoded scalar budget");
    check(!!a.normalized === (mode === "unit" && c !== 5126), "normalization");
    const values = new Array(n * a.count);
    for (let i = 0, k = 0; i < a.count; i++)
      for (let j = 0; j < n; j++) {
        const at = offset + i * step + j * len;
        const v =
          c === 5126 ? bytes.readFloatLE(at) : bytes.readUIntLE(at, len);
        check(Number.isFinite(v), "non-finite value");
        values[k++] = a.normalized ? v / (len === 1 ? 255 : 65535) : v;
      }
    return values;
  }
  return { data, read, view };
}
export function readSceneGLB(file) {
  const { data: d, read, view } = reader(file);
  const roots = get(d.scenes, d.scene ?? 0, "scene").nodes;
  check(
    Array.isArray(roots) && roots.length && d.nodes?.length <= 4096,
    "scene nodes",
  );
  const nodes = [],
    primitives = [],
    images = [],
    materials = [],
    skins = [],
    clips = [],
    parts = new Map(),
    mats = new Map(),
    textures = new Map(),
    visited = new Map();
  function texture(t) {
    if (t === undefined) return;
    check((t.texCoord ?? 0) === 0 && !t.extensions, "texture coordinate set");
    if (textures.has(t.index)) return textures.get(t.index);
    const ref = get(d.textures, t.index, "texture"),
      img = get(d.images, ref.source, "image");
    const sampler =
      ref.sampler === undefined ? {} : get(d.samplers, ref.sampler, "sampler");
    check(
      !img.uri &&
        ["image/png", "image/jpeg", "image/webp"].includes(img.mimeType),
      "embedded texture",
    );
    const { bytes } = view(img.bufferView);
    check(bytes.length > 12 && bytes.length <= 8388608, "image size");
    check(
      img.mimeType === "image/png"
        ? bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
        : img.mimeType === "image/jpeg"
          ? bytes.readUInt16BE(0) === 65496
          : bytes.toString("ascii", 0, 4) === "RIFF" &&
            bytes.toString("ascii", 8, 12) === "WEBP",
      "image signature",
    );
    check(
      [sampler.wrapS ?? 10497, sampler.wrapT ?? 10497].every((v) =>
        [33071, 33648, 10497].includes(v),
      ) &&
        [9728, 9729].includes(sampler.magFilter ?? 9729) &&
        [9728, 9729, 9984, 9985, 9986, 9987].includes(
          sampler.minFilter ?? 9987,
        ),
      "texture sampler",
    );
    const id = images.length;
    check(id < 64, "image count");
    images.push({
      bytes,
      mime: img.mimeType,
      sampler: {
        wrapS: sampler.wrapS ?? 10497,
        wrapT: sampler.wrapT ?? 10497,
        minFilter: sampler.minFilter ?? 9987,
        magFilter: sampler.magFilter ?? 9729,
      },
    });
    textures.set(t.index, id);
    return id;
  }
  function material(index) {
    if (mats.has(index)) return mats.get(index);
    const m = index === undefined ? {} : get(d.materials, index, "material"),
      p = m.pbrMetallicRoughness ?? {};
    const base = vector(p.baseColorFactor ?? [1, 1, 1, 1], 4, "base color"),
      emissive = vector(m.emissiveFactor ?? [0, 0, 0], 3, "emissive");
    const metallic = p.metallicFactor ?? 1,
      roughness = p.roughnessFactor ?? 1,
      alphaMode = m.alphaMode ?? "OPAQUE",
      cutoff = m.alphaCutoff ?? 0.5;
    check(
      [...base, ...emissive, metallic, roughness, cutoff].every(
        (v) => Number.isFinite(v) && v >= 0 && v <= 1,
      ) && ["OPAQUE", "MASK", "BLEND"].includes(alphaMode),
      "material factors",
    );
    check(
      !m.extensions && !m.occlusionTexture && !m.emissiveTexture,
      "material extension or texture",
    );
    const normalScale = m.normalTexture?.scale ?? 1;
    check(Number.isFinite(normalScale), "normal map scale");
    const id = materials.length;
    materials.push({
      name: m.name ?? "",
      base,
      emissive,
      metallic,
      roughness,
      alphaMode,
      cutoff,
      doubleSided: !!m.doubleSided,
      map: texture(p.baseColorTexture),
      metalRough: texture(p.metallicRoughnessTexture),
      normal: texture(m.normalTexture),
      normalScale,
    });
    mats.set(index, id);
    return id;
  }
  function primitive(p) {
    if (parts.has(p)) return parts.get(p);
    check(
      (p.mode ?? 4) === 4 && !p.targets && !p.extensions,
      "triangle primitives",
    );
    const a = p.attributes;
    check(
      a &&
        Object.keys(a).every((k) =>
          [
            "POSITION",
            "NORMAL",
            "TEXCOORD_0",
            "JOINTS_0",
            "WEIGHTS_0",
            "TANGENT",
            "COLOR_0",
          ].includes(k),
        ),
      "vertex attributes",
    );
    const positions = read(a.POSITION, "VEC3"),
      n = positions.length / 3;
    const indices =
      p.indices === undefined
        ? Array.from({ length: n }, (_, i) => i)
        : read(p.indices, "SCALAR", [5121, 5123, 5125]);
    check(
      indices.length % 3 === 0 && indices.every((k) => k < n),
      "triangle index",
    );
    const row = { positions, indices, material: material(p.material) };
    const mat = materials[row.material];
    check(
      a.TEXCOORD_0 !== undefined ||
        [mat.map, mat.normal, mat.metalRough].every((t) => t === undefined),
      "missing UV",
    );
    for (const [attr, key, components] of [
      ["NORMAL", "normals", 3],
      ["TANGENT", "tangents", 4],
      ["TEXCOORD_0", "uv", 2],
      ["JOINTS_0", "joints", 4],
      ["WEIGHTS_0", "weights", 4],
      ["COLOR_0", "colors", getColorSize()],
    ]) {
      if (a[attr] === undefined) continue;
      const unit = ["uv", "weights", "colors"].includes(key);
      const array = read(
        a[attr],
        "VEC" + components,
        unit ? [5121, 5123, 5126] : key === "joints" ? [5121, 5123] : [5126],
        unit ? "unit" : "raw",
      );
      check(array.length === n * components, "attribute count");
      row[key] = array;
    }
    function getColorSize() {
      return d.accessors?.[a.COLOR_0]?.type === "VEC4" ? 4 : 3;
    }
    if (row.normals)
      for (let i = 0; i < positions.length; i += 3)
        check(Math.hypot(...row.normals.slice(i, i + 3)) > 1e-9, "normal");
    check(!!row.joints === !!row.weights, "skin attributes");
    if (row.weights)
      for (let i = 0; i < row.weights.length; i += 4) {
        const w = row.weights.slice(i, i + 4);
        check(
          w.every((n) => n >= 0) &&
            Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 0.01,
          "weights",
        );
      }
    const id = primitives.push(row) - 1;
    parts.set(p, id);
    return id;
  }
  function visit(index, parent, world) {
    check(
      !visited.has(index) && nodes.length < 4096,
      "cycle or multiple parents",
    );
    const n = get(d.nodes, index, "node"),
      local = matrix(n),
      global = product(world, local);
    check(
      Array.isArray(n.children ?? []) && typeof (n.name ?? "") === "string",
      "node fields",
    );
    check(
      global.every(Number.isFinite) && !n.extensions && !n.weights,
      "node transform",
    );
    normalTransform(global);
    const id = nodes.length;
    visited.set(index, id);
    const refs =
      n.mesh === undefined
        ? []
        : get(d.meshes, n.mesh, "mesh").primitives.map(primitive);
    const node = {
      name: n.name ?? "node-" + index,
      parent,
      matrix: local,
      primitives: refs,
    };
    if (n.skin !== undefined) node.skin = n.skin;
    if (n.extras?.anchors)
      node.anchors = Object.fromEntries(
        Object.entries(n.extras.anchors).map(([name, p]) => [
          name,
          vector(p, 3, "anchor"),
        ]),
      );
    nodes.push(node);
    return { children: n.children ?? [], world: global, parent: id };
  }
  const stack = [{ children: roots, world: identity, parent: -1 }];
  let instances = 0,
    expanded = 0;
  while (stack.length) {
    check(stack.length <= 256, "hierarchy depth");
    const entry = stack.at(-1);
    entry.cursor ??= 0;
    if (entry.cursor >= entry.children.length) {
      stack.pop();
      continue;
    }
    const next = visit(
      entry.children[entry.cursor++],
      entry.parent,
      entry.world,
    );
    const ids = nodes[next.parent].primitives;
    instances += ids.length;
    for (const id of ids)
      expanded +=
        primitives[id].positions.length + primitives[id].indices.length;
    check(instances <= 8192 && expanded <= 12000000, "instance budget");
    stack.push(next);
  }
  check(primitives.length > 0, "empty scene");
  const mapped = (i) => {
    check(visited.has(i), "node outside active scene");
    return visited.get(i);
  };
  const skinIds = new Map();
  for (const node of nodes)
    if (node.skin !== undefined) {
      if (!skinIds.has(node.skin)) {
        const s = get(d.skins, node.skin, "skin");
        check(Array.isArray(s.joints), "skin joints");
        check(
          s.joints.length > 0 &&
            s.joints.length <= 256 &&
            new Set(s.joints).size === s.joints.length,
          "joints",
        );
        const joints = s.joints.map(mapped),
          inverse =
            s.inverseBindMatrices === undefined
              ? joints.flatMap(() => identity)
              : read(s.inverseBindMatrices, "MAT4");
        check(inverse.length === joints.length * 16, "inverse bind count");
        skinIds.set(node.skin, skins.push({ joints, inverse }) - 1);
      }
      node.skin = skinIds.get(node.skin);
      for (const id of node.primitives)
        check(
          primitives[id].joints?.every(
            (i) => i < skins[node.skin].joints.length,
          ),
          "skin index",
        );
    }
  for (const anim of d.animations ?? []) {
    const names = new Set();
    const tracks = anim.channels.map((c) => {
      const { path, node } = c.target,
        s = get(anim.samplers, c.sampler, "animation sampler"),
        target = mapped(node),
        key = target + "/" + path;
      check(
        ["translation", "rotation", "scale"].includes(path) &&
          !names.has(key) &&
          !d.nodes[node].matrix,
        "TRS channel",
      );
      names.add(key);
      const mode = s.interpolation ?? "LINEAR",
        times = read(s.input, "SCALAR"),
        rotation = path === "rotation",
        values = read(s.output, rotation ? "VEC4" : "VEC3");
      check(
        ["LINEAR", "STEP"].includes(mode) &&
          times.every((v, i) => v >= 0 && (!i || v > times[i - 1])) &&
          values.length === times.length * (rotation ? 4 : 3),
        "animation keys",
      );
      if (rotation)
        for (let i = 0; i < values.length; i += 4)
          check(
            Math.abs(Math.hypot(...values.slice(i, i + 4)) - 1) < 0.001,
            "rotation key",
          );
      return { target, path, times, values, mode };
    });
    const name = anim.name ?? "clip-" + clips.length;
    check(
      tracks.length &&
        typeof name === "string" &&
        name &&
        !clips.some((c) => c.name === name),
      "clip name",
    );
    clips.push({ name, tracks });
  }
  return { schema: 2, nodes, primitives, materials, images, skins, clips };
}
