import { autoRig } from "../../vendor/rigby2d-0.5.0/core/autorig.js";
import {
  Skeleton,
  makeSlot,
  makeAttachment,
} from "../../vendor/rigby2d-0.5.0/core/model.js";
import { Pose } from "../../vendor/rigby2d-0.5.0/core/pose.js";
import { transform, toAffine } from "../../vendor/rigby2d-0.5.0/core/math.js";
import {
  Animation,
  emptyBoneTimeline,
  makeKey,
} from "../../vendor/rigby2d-0.5.0/core/animation.js";
import { zip } from "../../vendor/rigby2d-0.5.0/editor/zip.js";

const encoder = new TextEncoder();
const encode = (obj) => encoder.encode(JSON.stringify(obj));
const operations = {
  M: "moveTo",
  L: "lineTo",
  Q: "quadraticCurveTo",
  C: "bezierCurveTo",
  Z: "closePath",
};

// Alpha silhouettes are used only to place bones and to embed the editor's textures.
// In the engine the original curves drive drawing and picking.
async function measureLayer(layer, scale, includeTextures) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(layer.width * scale));
  c.height = Math.max(1, Math.round(layer.height * scale));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.scale(c.width / layer.width, c.height / layer.height);
  for (const { color, fillRule, commands } of layer.paths) {
    if (!CSS.supports("color", color)) throw Error("无法识别填色 " + color);
    const path = new Path2D();
    for (const [op, ...coords] of commands) path[operations[op]](...coords);
    ctx.fillStyle = color;
    ctx.fill(path, fillRule);
  }
  const pixels = ctx.getImageData(0, 0, c.width, c.height).data,
    data = new Uint8Array(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4 + 3];
  if (!includeTextures)
    return { alpha: { width: c.width, height: c.height, data } };
  const png = await new Promise((resolve) => c.toBlob(resolve, "image/png"));
  if (!png) throw Error("无法导出部件贴图");
  return {
    alpha: { width: c.width, height: c.height, data },
    bytes: new Uint8Array(await png.arrayBuffer()),
  };
}

// Short, round cuffs can have their measured long axis reversed. The splitter
// already knows which end meets the palm. Keep these pivots through binding.
function fitInferredArms(doc, vectors) {
  if (!vectors.inferred?.length) return;
  const old = new Pose(doc);
  const changed = new Set();
  const point = ([x, y]) => [x, vectors.height - y];
  const index = (name) => doc.bones.findIndex((b) => b.name === name);
  for (const arm of vectors.inferred) {
    const side = arm.side.toLowerCase();
    const [a, b, c, d] = [arm.shoulder, arm.elbow, arm.wrist, arm.palm].map(
      point,
    );
    const target = index("ik_hand_" + side);
    const constraint = doc.ik.find((c) => c.target === target);
    if (!constraint || target < 0) throw Error("Missing inferred hand");
    let frame = old.world[doc.bones[constraint.bones[0]].parent];
    for (const [part, from, to] of [
      ["upperarm", a, b],
      ["forearm", b, c],
      ["hand", c, d],
    ]) {
      const i = index(part + "_" + side);
      const dx = to[0] - from[0],
        dy = to[1] - from[1];
      const length = Math.hypot(dx, dy);
      if (i < 0 || !(length > 0)) throw Error("Invalid inferred limb");
      const bone = doc.bones[i];
      bone.length = length;
      bone.setup = transform(
        ...frame.inverse().apply(from),
        (Math.atan2(dy, dx) * 180) / Math.PI - frame.rotation(),
      );
      frame = frame.mul(toAffine(bone.setup));
      changed.add(i);
    }
    doc.bones[target].setup = transform(...c);
    constraint.bendPositive =
      (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0;
  }
  const updated = new Pose(doc);
  for (const slot of doc.slots) {
    if (!changed.has(slot.bone)) continue;
    for (const attachment of slot.attachments) {
      if (attachment.type !== "region")
        throw Error("Expected an independent arm layer");
      const world = old.world[slot.bone].mul(toAffine(attachment.offset));
      attachment.offset = updated.world[slot.bone]
        .inverse()
        .mul(world)
        .decompose();
    }
  }
}

export async function autoRigSvg(file, { archive = true } = {}) {
  const raster = /\.(png|webp|jpe?g)$/i.test(file.name);
  const response = await fetch(raster ? "/split-actor" : "/rig-vectors", {
    method: "POST",
    headers: { "Content-Type": raster ? file.type : "image/svg+xml" },
    body: file,
  });
  if (!response.ok) throw Error(await response.text());
  const vectors = await response.json(),
    doc = new Skeleton(),
    masks = new Map(),
    entries = [];
  doc.name = file.name.replace(/\.(svg|png|jpe?g|webp)$/i, "");
  doc.settings = {
    fps: 30,
    width: Math.round(vectors.width),
    height: Math.round(vectors.height),
    background: null,
    frame: null,
  };
  doc.settingsInFile = true;
  const scale = Math.min(1, 640 / Math.max(vectors.width, vectors.height));
  for (const layer of vectors.layers) {
    const { alpha, bytes } = await measureLayer(layer, scale, archive);
    if (!alpha.data.some((value) => value >= 64))
      throw Error("部件没有可见像素 " + layer.slot);
    masks.set(layer.slot, alpha);
    const a = makeAttachment(
      layer.slot,
      layer.slot,
      transform(vectors.width / 2, vectors.height / 2),
      layer.width,
      layer.height,
    );
    doc.slots.push(makeSlot(layer.slot, 0, a));
    doc.images.push({
      name: layer.slot,
      path: layer.slot,
      width: alpha.width,
      height: alpha.height,
    });
    entries.push({ path: "images/" + layer.slot + ".png", bytes });
  }
  const report = autoRig(doc, (name) => masks.get(name));
  fitInferredArms(doc, vectors);
  // A rotation track on an IK-constrained limb is overwritten by the solver.
  // Animate the target instead, or use a free part when no IK was generated.
  const hand =
    report.ik.find((name) => name === "ik_hand_r") ??
    report.ik.find((name) => name.includes("hand")) ??
    report.ik[0];
  const part =
    ["head", "tail", "wing", "ear", "torso", "arm", "leg"]
      .map((role) => report.parts.find((p) => p.role === role))
      .find(Boolean) ?? report.parts[0];
  const target = hand ?? part?.bone;
  if (target) {
    const anim = new Animation(hand?.includes("hand") ? "招手" : "试摆", 1.6);
    const track = emptyBoneTimeline(
      doc.bones.findIndex((b) => b.name === target),
    );
    const sign = hand?.endsWith("_l") ? -1 : 1;
    let dx = vectors.width * 0.095 * sign,
      dy = vectors.height * 0.16;
    const inferred = vectors.inferred?.find(
      (arm) => hand === "ik_hand_" + arm.side.toLowerCase(),
    );
    if (inferred) {
      // Swing within reach even if the reference is already holding something out.
      const {
        shoulder: [sx, sy],
        elbow: [ex, ey],
        wrist: [wx, wy],
      } = inferred;
      const reach = Math.hypot(ex - sx, ey - sy) + Math.hypot(wx - ex, wy - ey);
      const angle = Math.atan2(wy - sy, (wx - sx) * sign);
      const end = inferred.extended ? angle - 0.57 : angle - 1.12;
      const fraction = inferred.extended ? 0.976 : 0.86;
      dx = sign * reach * fraction * Math.cos(end) - (wx - sx);
      dy = wy - sy - reach * fraction * Math.sin(end);
    }
    for (const [time, amount] of [
      [0, 0],
      [0.4, 1],
      [0.65, 0.7],
      [0.9, 1],
      [1.2, 0.72],
      [1.6, 0],
    ]) {
      if (hand) track.translate.push(makeKey(time, [amount * dx, amount * dy]));
      else track.rotate.push(makeKey(time, amount * 9));
    }
    anim.bones.push(track);
    doc.animations.push(anim);
  }
  const snapshot = doc.toObject();
  if (!archive) return { snapshot, vectors, report };
  entries.push(
    { path: "project.json", bytes: encode(snapshot) },
    { path: "vector-art.json", bytes: encode(vectors) },
    {
      path: raster
        ? "artwork." + file.name.split(".").at(-1).toLowerCase()
        : "artwork.svg",
      bytes: new Uint8Array(await file.arrayBuffer()),
    },
  );
  return { snapshot, vectors, report, bytes: zip(entries) };
}
