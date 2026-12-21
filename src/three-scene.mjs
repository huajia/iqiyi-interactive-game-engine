// Imports nothing from the maker. Pass the same Three instance as the host renderer.
// Decoded images are borrowed. Every GPU resource created here is owned by this scene.
export function mountSceneAsset(
  T,
  data,
  {
    images = new Map(),
    batch = true,
    cellSize = 12,
    distances = [12, 25, 45, 80],
    maxBufferBytes = 32 * 1024 * 1024,
    maxTextureBytes = 32 * 1024 * 1024,
  } = {},
) {
  if (
    data?.schema !== 2 ||
    ![cellSize, maxBufferBytes, maxTextureBytes].every(
      (v) => Number.isFinite(v) && v > 0,
    ) ||
    !distances.every(
      (n, i) => Number.isFinite(n) && n > (distances[i - 1] ?? 0),
    )
  )
    throw Error("Invalid scene options");
  const root = new T.Group(),
    owned = new Set(),
    geometry = new Map(),
    maps = new Map(),
    skeletons = [],
    bank = new Map();
  const own = (o) => {
    owned.add(o);
    return o;
  };
  const metrics = {
    instances: 0,
    batched: 0,
    batches: 0,
    meshObjects: 0,
    bufferBytes: 0,
    textureBytes: 0,
    lods: 0,
  };
  let closed = false,
    mixer,
    current,
    active = null;
  function dispose() {
    if (closed) return;
    closed = true;
    mixer?.stopAllAction();
    mixer?.uncacheRoot(root);
    root.removeFromParent();
    root.clear();
    for (const obj of owned) obj.dispose();
    owned.clear();
    maps.clear();
    geometry.clear();
    bank.clear();
  }
  function texture(id, color = false) {
    if (id === undefined) return null;
    const key = id + "/" + color;
    if (maps.has(key)) return maps.get(key);
    const { file, sampler } = data.images[id],
      bitmap = images.get(file);
    const w = bitmap?.naturalWidth || bitmap?.width,
      h = bitmap?.naturalHeight || bitmap?.height;
    if (!w || !h) throw Error("Missing decoded texture " + file);
    const mip = sampler.minFilter > 9729;
    metrics.textureBytes += Math.ceil(w * h * 4 * (mip ? 4 / 3 : 1));
    if (metrics.textureBytes > maxTextureBytes)
      throw Error("Texture budget exceeded");
    const t = own(new T.Texture(bitmap));
    t.flipY = false;
    t.generateMipmaps = mip;
    const wrap = {
      33071: T.ClampToEdgeWrapping,
      10497: T.RepeatWrapping,
      33648: T.MirroredRepeatWrapping,
    };
    const filter = {
      9728: T.NearestFilter,
      9729: T.LinearFilter,
      9984: T.NearestMipmapNearestFilter,
      9985: T.LinearMipmapNearestFilter,
      9986: T.NearestMipmapLinearFilter,
      9987: T.LinearMipmapLinearFilter,
    };
    t.wrapS = wrap[sampler.wrapS];
    t.wrapT = wrap[sampler.wrapT];
    t.minFilter = filter[sampler.minFilter];
    t.magFilter = filter[sampler.magFilter];
    if (color) t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    maps.set(key, t);
    return t;
  }
  function reserve(bytes) {
    metrics.bufferBytes += bytes;
    if (metrics.bufferBytes > maxBufferBytes)
      throw Error("Geometry budget exceeded");
  }
  function meshData(id) {
    if (geometry.has(id)) return geometry.get(id);
    const p = data.primitives[id],
      m = data.materials[p.material];
    const mat = own(
      new T.MeshStandardMaterial({
        color: new T.Color(...m.base.slice(0, 3)),
        opacity: m.alphaMode === "OPAQUE" ? 1 : m.base[3],
        metalness: m.metallic,
        roughness: m.roughness,
        emissive: new T.Color(...m.emissive),
        side: m.doubleSided ? T.DoubleSide : T.FrontSide,
        vertexColors: !!p.colors,
        transparent: m.alphaMode === "BLEND",
        depthWrite: m.alphaMode !== "BLEND",
        alphaTest: m.alphaMode === "MASK" ? m.cutoff : 0,
        map: texture(m.map, true),
        metalnessMap: texture(m.metalRough),
        roughnessMap: texture(m.metalRough),
        normalMap: texture(m.normal),
        normalScale: new T.Vector2(m.normalScale, m.normalScale),
      }),
    );
    const attrs = {};
    for (const [name, values, n] of [
      ["position", p.positions, 3],
      ["normal", p.normals, 3],
      ["uv", p.uv, 2],
      ["color", p.colors, p.colors?.length / (p.positions.length / 3)],
      ["tangent", p.tangents, 4],
      ["skinIndex", p.joints, 4],
      ["skinWeight", p.weights, 4],
    ]) {
      if (!values) continue;
      const arr =
        name === "skinIndex"
          ? new Uint16Array(values)
          : new Float32Array(values);
      reserve(arr.byteLength);
      attrs[name] = new T.BufferAttribute(arr, n);
    }
    const levels = [p, ...(p.lods ?? []).slice(0, distances.length)].map(
      ({ indices }) => {
        const g = own(new T.BufferGeometry());
        for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
        g.setIndex(indices);
        reserve(g.index.array.byteLength);
        if (!attrs.normal) {
          g.computeVertexNormals();
          reserve(g.attributes.normal.array.byteLength);
        }
        g.computeBoundingSphere();
        return g;
      },
    );
    const entry = { levels, mat };
    geometry.set(id, entry);
    return entry;
  }
  try {
    const jointIndices = new Set(data.skins.flatMap((s) => s.joints)),
      nodes = [],
      anchors = new Map();
    const moving = new Set(
      data.clips.flatMap((c) => c.tracks.map((t) => t.target)),
    );
    data.nodes.forEach((n, id) => {
      const obj = jointIndices.has(id) ? new T.Bone() : new T.Group();
      obj.name = "node_" + id;
      obj.userData.sourceName = n.name;
      obj.matrix.fromArray(n.matrix);
      if (moving.has(id))
        obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
      else obj.matrixAutoUpdate = false;
      if (moving.has(n.parent)) moving.add(id);
      (n.parent < 0 ? root : nodes[n.parent]).add(obj);
      nodes.push(obj);
      for (const [key, at] of Object.entries(n.anchors ?? {})) {
        if (anchors.has(key)) throw Error("Duplicate anchor " + key);
        const marker = new T.Object3D();
        marker.position.fromArray(at);
        obj.add(marker);
        anchors.set(key, marker);
      }
    });
    root.updateMatrixWorld(true);
    for (const s of data.skins) {
      const bones = s.joints.map((i) => nodes[i]),
        inverse = bones.map((_, i) =>
          new T.Matrix4().fromArray(s.inverse, i * 16),
        );
      skeletons.push(own(new T.Skeleton(bones, inverse)));
    }
    function attach(parent, id, skin, instances) {
      const { levels, mat } = meshData(id),
        lod = levels.length > 1 ? new T.LOD() : null;
      if (lod) {
        parent.add(lod);
        metrics.lods++;
      }
      levels.forEach((g, i) => {
        let mesh;
        if (instances) {
          reserve(instances.length * 64);
          mesh = own(new T.InstancedMesh(g, mat, instances.length));
          instances.forEach((n, j) => mesh.setMatrixAt(j, n.matrixWorld));
          mesh.computeBoundingSphere();
        } else if (skin !== undefined) {
          mesh = new T.SkinnedMesh(g, mat);
          mesh.bind(skeletons[skin], new T.Matrix4());
          mesh.normalizeSkinWeights();
          mesh.frustumCulled = false;
        } else mesh = new T.Mesh(g, mat);
        mesh.castShadow = mesh.receiveShadow = true;
        if (lod) lod.addLevel(mesh, i ? distances[i - 1] : 0, 0.1);
        else parent.add(mesh);
        metrics.meshObjects++;
      });
    }
    const groups = new Map();
    data.nodes.forEach((n, i) => {
      for (const id of n.primitives) {
        metrics.instances++;
        const obj = nodes[i],
          elements = obj.matrixWorld.elements;
        if (
          !batch ||
          moving.has(i) ||
          n.skin !== undefined ||
          obj.matrixWorld.determinant() < 0 ||
          data.materials[data.primitives[id].material].alphaMode === "BLEND"
        ) {
          attach(obj, id, n.skin);
          continue;
        }
        const key = [
          id,
          ...elements.slice(12, 15).map((x) => Math.floor(x / cellSize)),
        ].join("/");
        if (!groups.has(key)) groups.set(key, { id, items: [] });
        groups.get(key).items.push(obj);
      }
    });
    for (const { id, items } of groups.values()) {
      if (items.length === 1) {
        attach(items[0], id);
        continue;
      }
      const center = new T.Group();
      center.position.setFromMatrixPosition(items[0].matrixWorld);
      root.add(center);
      const inv = new T.Matrix4().makeTranslation(
        -center.position.x,
        -center.position.y,
        -center.position.z,
      );
      attach(
        center,
        id,
        undefined,
        items.map((o) => ({
          matrixWorld: o.matrixWorld.clone().premultiply(inv),
        })),
      );
      metrics.batched += items.length;
      metrics.batches++;
    }
    if (data.clips.length) mixer = new T.AnimationMixer(root);
    for (const c of data.clips) {
      const tracks = c.tracks.map((t) => {
        const rotation = t.path === "rotation",
          Track = rotation ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack;
        const name =
          nodes[t.target].uuid +
          "." +
          { translation: "position", rotation: "quaternion", scale: "scale" }[
            t.path
          ];
        return new Track(
          name,
          t.times,
          t.values,
          t.mode === "STEP" ? T.InterpolateDiscrete : T.InterpolateLinear,
        );
      });
      bank.set(
        c.name,
        mixer.clipAction(new T.AnimationClip(c.name, -1, tracks)),
      );
    }
    // Mark only static links on a socket chain. A caller can query the socket
    // between mixer.update() and the renderer's next world-matrix traversal.
    const socketLinks = new Set();
    for (const marker of anchors.values())
      for (
        let link = marker.parent;
        link && link !== root;
        link = link.parent
      ) {
        if (!link.matrixAutoUpdate) socketLinks.add(link);
      }
    return {
      root,
      anchor: (key) => anchors.get(key),
      // Release the old renderer's disposal hooks while the old context is lost.
      // Three rebuilds the GPU handles from retained CPU arrays on the next draw.
      contextLost() {
        if (closed) return;
        for (const o of owned) {
          if (o.isTexture) o.needsUpdate = true;
          o.dispose();
        }
      },
      play(name, fade = 0.16) {
        if (closed || !bank.has(name) || !Number.isFinite(fade) || fade < 0)
          throw Error("Invalid clip");
        const goal = bank.get(name);
        if (current === goal) return;
        if (current) {
          if (fade) current.fadeOut(fade);
          else current.stop();
        }
        goal.reset().setEffectiveWeight(1);
        if (current && fade) goal.fadeIn(fade);
        current = goal.play();
        active = name;
      },
      update(dt) {
        if (closed || !Number.isFinite(dt) || dt < 0) return;
        mixer?.update(dt);
        for (const link of socketLinks) link.matrixWorldNeedsUpdate = true;
      },
      snapshot: () => ({ ...metrics, active, closed, resources: owned.size }),
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
