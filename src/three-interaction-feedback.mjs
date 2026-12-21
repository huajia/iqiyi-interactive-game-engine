// Two pooled draw submissions, independent of the number of short bursts.
export function createInteractionFeedbackVisuals(
  THREE,
  { maxBursts = 24, particlesPerBurst = 4, groundHeight = 0.073 } = {},
) {
  if (
    !Number.isInteger(maxBursts) ||
    maxBursts < 1 ||
    maxBursts > 64 ||
    !Number.isInteger(particlesPerBurst) ||
    particlesPerBurst < 1 ||
    particlesPerBurst > 8
  )
    throw Error("Invalid feedback visual budget");
  const root = new THREE.Group(),
    sparkGeometry = new THREE.PlaneGeometry(1, 1),
    ringGeometry = new THREE.RingGeometry(0.44, 0.5, 24),
    material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: true,
      depthWrite: false,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    }),
    sparks = new THREE.InstancedMesh(
      sparkGeometry,
      material,
      maxBursts * particlesPerBurst,
    ),
    rings = new THREE.InstancedMesh(ringGeometry, material, maxBursts),
    dummy = new THREE.Object3D(),
    color = new THREE.Color();
  root.add(sparks, rings);
  // Create the instanceColor attributes before the first render. Both counts
  // remain zero until a real event, with no shader variant switch on tap.
  sparks.setColorAt(0, color);
  rings.setColorAt(0, color);
  sparks.count = rings.count = 0;
  sparks.frustumCulled = rings.frustumCulled = false;
  let closed = false,
    last = [];
  const colors = {
    take: 0xfff3cc,
    receive: 0xf0c76a,
    produce: 0x8fc589,
    serve: 0x7db7a1,
    cash: 0xf2cb60,
    upgrade: 0xa0cf8a,
    blocked: 0xe3a367,
    target: 0x9bc18d,
  };
  return {
    root,
    update(state, camera) {
      if (closed) return;
      let s = 0,
        r = 0;
      last = [];
      for (const burst of (state?.bursts ?? []).slice(-maxBursts)) {
        const t = Math.max(0, Math.min(1, burst.age / 0.48));
        if (t >= 1) continue;
        last.push({ id: burst.id, kind: burst.kind, targetId: burst.targetId });
        color.setHex(colors[burst.kind]);
        if (
          ["target", "blocked", "upgrade", "serve", "cash"].includes(burst.kind)
        ) {
          dummy.position.set(burst.x, groundHeight, burst.z);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.setScalar(
            (burst.kind === "upgrade" ? 1.8 : 0.75) * (1 + t * 1.3),
          );
          dummy.scale.multiplyScalar(Math.max(0.01, 1 - t * 0.45));
          dummy.updateMatrix();
          rings.setMatrixAt(r, dummy.matrix);
          rings.setColorAt(
            r++,
            color.clone().lerp(new THREE.Color(0xfff2cf), t * 0.6),
          );
        }
        if (["target", "blocked"].includes(burst.kind)) continue;
        for (let i = 0; i < particlesPerBurst; i++) {
          const angle = (i * Math.PI * 2) / particlesPerBurst + burst.id * 0.73,
            d = 0.07 + t * 0.45 * burst.strength;
          dummy.position.set(
            burst.x + Math.cos(angle) * d,
            burst.y + 0.1 + Math.sin(t * Math.PI) * 0.32 + t * 0.12,
            burst.z + Math.sin(angle) * d,
          );
          dummy.quaternion.copy(camera.quaternion);
          dummy.rotateZ(angle + t);
          dummy.scale.setScalar(
            Math.max(0.005, (1 - t) * 0.16 * burst.strength),
          );
          dummy.updateMatrix();
          sparks.setMatrixAt(s, dummy.matrix);
          sparks.setColorAt(s++, color);
        }
      }
      sparks.count = s;
      rings.count = r;
      sparks.instanceMatrix.needsUpdate =
        rings.instanceMatrix.needsUpdate = true;
      if (s) sparks.instanceColor.needsUpdate = true;
      if (r) rings.instanceColor.needsUpdate = true;
    },
    snapshot: () => ({
      sparks: sparks.count,
      rings: rings.count,
      active: last.map((b) => ({ ...b })),
      closed,
    }),
    dispose() {
      if (closed) return;
      closed = true;
      root.clear();
      sparks.dispose();
      rings.dispose();
      sparkGeometry.dispose();
      ringGeometry.dispose();
      material.dispose();
    },
  };
}
