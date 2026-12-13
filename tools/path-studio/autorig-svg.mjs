import { autoRig } from "../../vendor/rigby2d-0.5.0/core/autorig.js";
import {
  Skeleton,
  makeSlot,
  makeAttachment,
} from "../../vendor/rigby2d-0.5.0/core/model.js";
import { transform } from "../../vendor/rigby2d-0.5.0/core/math.js";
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
    for (const [time, amount] of [
      [0, 0],
      [0.4, 1],
      [0.65, 0.7],
      [0.9, 1],
      [1.2, 0.72],
      [1.6, 0],
    ]) {
      if (hand)
        track.translate.push(
          makeKey(time, [
            amount * vectors.width * 0.095 * (hand.endsWith("_l") ? -1 : 1),
            amount * vectors.height * 0.16,
          ]),
        );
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
