// The same named, solid-fill paths feed Canvas, the SVG editor and Rigby.
import { createRig2D, solveTwoLink } from "./rig-2d.mjs";
const rig = createRig2D({
  bones: [
    { id: "root", bind: [0, 0] },
    { id: "head", parent: "root", bind: [128, 99] },
    ...[-1, 1].flatMap((side) => {
      const id = side < 0 ? "L" : "R";
      return [
        { id: id + "_upperarm", parent: "root", bind: [128 + side * 31, 155] },
        { id: id + "_forearm", parent: id + "_upperarm", bind: [36, 0] },
        { id: id + "_hand", parent: id + "_forearm", bind: [34, 0] },
      ];
    }),
  ],
  sockets: ["L", "R"].map((id) => ({ id, bone: id + "_hand", offset: [0, 0] })),
});
const restLeft = [73, 220.2],
  restRight = [183, 220.4];
const ink = "#39283b",
  cream = "#fff4d5",
  gold = "#ffcd65",
  rad = 180 / Math.PI;
const oval = (x, y, a, b = a) =>
  "M" +
  (x - a) +
  " " +
  y +
  "c0 " +
  -1.3333 * b +
  " " +
  2 * a +
  " " +
  -1.3333 * b +
  " " +
  2 * a +
  " 0s" +
  -2 * a +
  " " +
  1.3333 * b +
  " " +
  -2 * a +
  " 0Z";
const star = (x, y, r) =>
  "M" +
  x +
  " " +
  (y - r) +
  "q1 " +
  (r - 1) +
  " " +
  r +
  " " +
  r +
  "q-" +
  (r - 1) +
  " 1 -" +
  r +
  " " +
  r +
  "q-1 -" +
  (r - 1) +
  " -" +
  r +
  " -" +
  r +
  "q" +
  (r - 1) +
  " -1 " +
  r +
  " -" +
  r +
  "Z";
export function paperActor({
  style = "courier",
  coat,
  accent,
  skin = "#ffdbb6",
  hair = "#493047",
  mood = "smile",
  pose = "idle",
  left,
  right,
  tilt = 0,
  look = 0,
  prop,
} = {}) {
  if (
    !["courier", "botanist"].includes(style) ||
    !["idle", "reach", "carry", "wave"].includes(pose) ||
    !["smile", "surprise", "focus", "blink"].includes(mood)
  )
    throw Error("Unknown actor style, pose or expression");
  const hat = style === "courier";
  coat ??= hat ? "#198786" : "#a44a5c";
  accent ??= hat ? "#eb6744" : "#6da872";
  if (
    ![coat, accent, skin, hair].every((c) => /^#[0-9a-f]{6}$/i.test(c)) ||
    !Number.isFinite(tilt) ||
    !Number.isFinite(look) ||
    Math.abs(look) > 1
  )
    throw Error("Invalid actor palette or pose");
  const shade =
    "#" +
    coat
      .slice(1)
      .match(/../g)
      .map((c) =>
        Math.round(parseInt(c, 16) * 0.85)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("");
  const angles = { head: { angle: tilt } },
    misses = [],
    arms = {};
  for (const [id, side] of [
    ["L", -1],
    ["R", 1],
  ]) {
    // A relaxed sleeve falls nearly straight from the shoulder. Shortening
    // the wrist distance forces a fixed-length arm to fold into the coat.
    const base = { x: 128 + side * 31, y: 155 },
      point =
        side < 0
          ? (left ?? restLeft)
          : (right ??
            {
              idle: restRight,
              reach: [224, 176],
              carry: [215, 193],
              wave: [219, 136],
            }[pose]);
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !point.every(Number.isFinite)
    )
      throw Error("Invalid wrist target");
    const target = { x: point[0], y: point[1] };
    const result = solveTwoLink({
      root: base,
      target,
      lengthA: 36,
      lengthB: 34,
      bend: side,
    });
    const a =
      Math.atan2(result.joint.y - base.y, result.joint.x - base.x) * rad;
    const b =
      Math.atan2(result.end.y - result.joint.y, result.end.x - result.joint.x) *
      rad;
    angles[id + "_upperarm"] = { angle: a };
    angles[id + "_forearm"] = { angle: b - a };
    angles[id + "_hand"] = { angle: -b };
    if (!result.reachable) misses.push({ id, error: result.error });
    arms[id] = result;
  }
  const sample = rig.sample({ pose: angles }),
    layers = [];
  const layer = (
    slot,
    matrix = sample.world.get(slot) ?? sample.world.get("root"),
  ) => {
    const paths = [];
    layers.push({ slot, matrix, paths });
    return (fill, d) => paths.push({ fill, d });
  };
  let p = layer("hair_back");
  if (!hat) {
    for (const side of [-1, 1]) {
      const x = 128 + side * 57;
      p(ink, oval(x, 75, 31, 36));
      p(hair, oval(x, 74, 27, 32));
      p(accent, oval(x - 3, 66, 25, 6));
      p(gold, star(x + side * 17, 62, 10));
    }
    p(
      ink,
      "M66 83Q46 136 67 192Q97 207 126 174Q170 208 192 183Q204 132 188 85Z",
    );
    p(
      hair,
      "M68 96Q54 146 71 188Q102 198 125 162Q170 202 188 180Q197 132 187 94Z",
    );
  }
  for (const side of [-1, 1]) {
    const x = 128 + side * 18,
      id = side < 0 ? "L" : "R";
    p = layer(id + "_leg");
    p(ink, oval(x, 236, 16, 30));
    p("#564159", oval(x, 235, 12, 25));
    p(cream, oval(x, 248, 11, 8));
    p = layer(id + "_foot");
    p(ink, oval(x + side * 5, 262, 21, 11));
    p("#935043", oval(x + side * 5, 260, 17, 7));
    p(gold, oval(x + side * 9, 258, 5, 2));
  }
  p = layer("torso");
  p(ink, "M86 167Q87 142 128 141Q169 142 170 167L178 229Q135 246 78 229Z");
  p(coat, "M90 168Q94 146 128 146Q162 146 166 168L173 226Q133 239 83 226Z");
  p("#283849", "M86 211Q134 222 170 211L171 220Q135 233 85 219Z");
  p(cream, "M122 182L127 181L130 215L125 215Z");
  p(ink, "M111 172L117 166L161 211L154 218Z");
  p("#c07a46", "M113 172L117 169L159 211L155 215Z");
  p(gold, oval(130, 196, 5));
  p(ink, oval(130, 196, 2));
  p(hat ? "#c44b3b" : "#4c7e54", "M98 149Q102 179 127 181Q153 180 158 149Z");
  p(accent, "M98 149Q102 175 127 177Q151 174 158 149Z");
  p(gold, star(116, 174, 7));
  for (const id of ["L", "R"]) {
    p = layer(id + "_upperarm");
    p(ink, "M0 -14C-19 -14 -19 14 0 14L36 14C55 14 55 -14 36 -14Z");
    p(coat, "M0 -10C-14 -10 -14 10 0 10L36 10C50 10 50 -10 36 -10Z");
    p(
      shade,
      id === "R"
        ? "M7 10Q31 2 37 6Q43 9 36 10Z"
        : "M7 -10Q31 -2 37 -6Q43 -9 36 -10Z",
    );
    p = layer(id + "_forearm");
    p(ink, "M0 -14Q10 -14 30 -16L34 15Q10 14 0 14C-19 14 -19 -14 0 -14Z");
    p(coat, "M0 -10L26 -12L29 11L0 10C-14 10 -14 -10 0 -10Z");
    p(
      shade,
      id === "R"
        ? "M-4 7Q-4 11 3 10L26 11L25 8Q6 4 -4 7Z"
        : "M-4 -7Q-4 -11 3 -10L26 -11L25 -8Q6 -4 -4 -7Z",
    );
    p(cream, "M19 -11L26 -12L29 11L22 11Z");
    p(gold, "M11 -10L15 -11L18 10L14 10Z");
    p = layer(id + "_hand");
    if (pose === "wave" && id === "R") {
      p(
        ink,
        "M-8 9Q-17 4 -17 -5Q-16 -11 -11 -8L-9 -6L-10 -17Q-8 -24 -3 -20Q1 -27 5 -20Q11 -21 11 -13L13 -14Q18 -12 14 -2Q14 12 0 12Z",
      );
      p(
        skin,
        "M-6 7Q-13 2 -14 -5Q-14 -7 -11 -4L-7 1L-7 -16Q-6 -20 -4 -16L-3 -7L-2 -18Q0 -21 2 -18L2 -7L4 -16Q7 -19 8 -14L7 -5L11 -10Q14 -12 13 -6L10 3Q6 12 -6 7Z",
      );
    } else {
      p(ink, oval(0, 0, 12, 11));
      p(skin, oval(0, 0, 9, 8));
      p("#e9a380", oval(id === "R" ? -4 : 4, 2, 3, 4));
      p(skin, oval(id === "R" ? -4 : 4, 0, 3, 4));
      p(skin, oval(0, 0, 6, 7));
    }
    const held = id === "R" && (prop ?? pose === "carry");
    if (held) {
      p(ink, "M-24 -18L21 -24L25 6L-20 12Z");
      p(cream, "M-20 -15L18 -20L21 3L-17 8Z");
      p("#c87e50", "M-20 -15L0 -3L18 -20L0 1Z");
      p(accent, oval(0, -3, 5));
      p(gold, star(0, -3, 3));
    }
    if (held) {
      p(ink, oval(-5, 6, 7, 5));
      p(skin, oval(-5, 6, 5, 3));
    }
  }
  p = layer("head");
  p(ink, oval(0, -2, 73, 64));
  p(hair, oval(0, -3, 69, 60));
  for (const side of [-1, 1]) {
    p(ink, oval(62 * side, 16, 12, 14));
    p(skin, oval(62 * side, 16, 8, 10));
    p("#df8c74", oval(63 * side, 16, 4, 6));
  }
  p(ink, oval(0, 10, 62, 50));
  p("#efac87", oval(0, 10, 59, 47));
  p(skin, oval(0, 7, 59, 47));
  p(
    hair,
    "M-64 12Q-83 -59 -13 -62Q60 -70 65 -6L55 13Q39 1 37 -24Q21 -7 -6 -10L10 -25Q-10 -8 -42 -5L-34 -17Q-47 -11 -53 12Z",
  );
  p("#805269", "M-54 -29Q-33 -52 8 -48Q-38 -39 -54 -29Z");
  if (hat) {
    p(
      ink,
      "M-68 -23C-101 -63 -49 -86 -6 -82Q66 -85 70 -42L65 -25Q-3 -5 -68 -23Z",
    );
    p(
      coat,
      "M-65 -27C-94 -62 -42 -82 -6 -78Q61 -82 66 -45L62 -28Q-3 -9 -65 -27Z",
    );
    p("#4ab4a2", "M-67 -43Q-62 -72 -8 -72Q-49 -65 -67 -43Z");
    p(ink, "M-63 -36Q-6 -25 61 -41Q80 -37 59 -24Q7 -8 -63 -26Z");
    p("#275261", "M-58 -32Q-6 -20 63 -37Q73 -34 54 -27Q7 -14 -58 -28Z");
    p(ink, oval(0, -43, 18));
    p(gold, oval(0, -43, 14));
    p(accent, oval(0, -43, 10));
    p(cream, star(0, -43, 9));
  } else {
    p(accent, "M34 -39Q41 -70 62 -62Q63 -45 34 -39Z");
    p("#a3ca76", "M37 -39Q23 -49 17 -61Q45 -66 37 -39Z");
    p(gold, oval(36, -39, 7));
    p(cream, star(36, -39, 5));
  }
  const gaze = look * 4;
  for (const s of [-1, 1]) {
    const x = s * 26 + gaze;
    p = layer((s < 0 ? "L" : "R") + "_eye", sample.world.get("head"));
    p("#f39983", oval(s * 40, 29, 11, 5));
    p("#ffe7c1", oval(s * 42, 27, 3, 1.5));
    const y = mood === "focus" ? -1 : -4;
    p(
      ink,
      "M" +
        (x - 11) +
        " " +
        (y - (mood === "focus" ? s * -4 : 0)) +
        "q10 -7 22 " +
        (mood === "focus" ? s * -8 : 0) +
        "q-9 -2 -22 4Z",
    );
    if (mood === "blink") {
      p(ink, "M" + (x - 11) + " 17q9 7 21 -1q-9 14 -21 1Z");
      continue;
    }
    p(ink, oval(x, 15, 9, mood === "surprise" ? 15 : 12));
    p("#975348", oval(x, 21, 6, 4));
    p("#ffffff", oval(x - 3, 10, 3.8));
    p(cream, oval(x + 3, 18, 1.8));
  }
  p = layer("mouth", sample.world.get("head"));
  if (mood === "surprise") p(ink, oval(gaze, 34, 5, 7));
  else if (mood === "focus") p(ink, oval(gaze, 34, 7, 1.8));
  else {
    p(ink, "M-10 32Q0 36 10 32Q8 45 0 45Q-8 45 -10 32Z");
    p("#ef796b", "M-6 39Q0 35 6 39Q0 47 -6 39Z");
  }
  if (!layers[0].paths.length) layers.shift();
  return {
    layers,
    order: garmentOrder(layers),
    arms,
    skin,
    misses,
    sockets: sample.sockets,
    width: 256,
    height: 288,
  };
}
// Keep the outline of a garment behind every panel that belongs to it.
// Each path retains its own slot for independent transforms during animation.
export function garmentOrder(layers) {
  const group = (slot) =>
    slot === "torso" || /^[LR]_(?:upperarm|forearm)$/.test(slot);
  const indices = layers.flatMap(({ slot, paths }, i) =>
    paths.map((_, j) => [i, j]),
  );
  const torso = layers.findIndex((l) => l.slot === "torso");
  const rank = ([i, j]) => {
    const slot = layers[i].slot;
    if (group(slot))
      return j === 0 ? 1 : j === 1 ? 2 : slot === "torso" ? 3 : 4;
    if (slot.endsWith("_hand")) return 5;
    return i < torso ? 0 : 6;
  };
  return indices.sort((a, b) => rank(a) - rank(b));
}
export function actorLayersSvg(actor) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 288" width="256" height="288">' +
    actor.layers
      .map(
        ({ slot, matrix, paths }) =>
          '<g id="' +
          slot +
          '" transform="matrix(' +
          matrix.join(" ") +
          ')">' +
          paths
            .map(({ fill, d }) => '<path fill="' + fill + '" d="' + d + '"/>')
            .join("") +
          "</g>",
      )
      .join("") +
    "</svg>"
  );
}
const pathCache = new Map();
function curve(d) {
  if (!pathCache.has(d)) {
    if (pathCache.size >= 480) pathCache.clear();
    pathCache.set(d, new Path2D(d));
  }
  return pathCache.get(d);
}
export function paintActor(
  ctx,
  actor,
  { x = 0, y = 0, scale = 1, skip = [] } = {},
) {
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    for (const [i, j] of actor.order) {
      const { slot, matrix, paths } = actor.layers[i];
      if (skip.includes(slot)) continue;
      const { fill, d } = paths[j];
      ctx.save();
      try {
        ctx.transform(...matrix);
        ctx.fillStyle = fill;
        ctx.fill(curve(d));
      } finally {
        ctx.restore();
      }
    }
  } finally {
    ctx.restore();
  }
}
// Coordinates are local to the supplied drawing context. Contact cannot stretch a limb.
export function wristPair({
  distance = 164,
  height = 184,
  release = 0,
  first = {},
  second = {},
} = {}) {
  if (
    ![distance, height, release].every(Number.isFinite) ||
    release < 0 ||
    release > 1
  )
    throw Error("Invalid contact");
  const mid = 128 + distance / 2;
  const releasePoint = (x, [rx, ry]) => [
    x + (rx - x) * release,
    height + (ry - height) * release,
  ];
  const a = paperActor({
    ...first,
    prop: false,
    right: releasePoint(mid, restRight),
  });
  const b = paperActor({
    style: "botanist",
    ...second,
    left: releasePoint(mid - distance, restLeft),
  });
  const point = a.sockets.R;
  const error = Math.hypot(
    point.x - b.sockets.L.x - distance,
    point.y - b.sockets.L.y,
  );
  return {
    a,
    b,
    distance,
    point,
    error,
    contact:
      release === 0 && error < 0.01 && !a.misses.length && !b.misses.length,
  };
}
export function paintWristPair(ctx, pair) {
  if (!pair.contact) {
    paintActor(ctx, pair.a);
    paintActor(ctx, pair.b, { x: pair.distance });
    return;
  }
  // Palm behind the other cuff. Fingers curl over the sleeve, short of its hand.
  paintActor(ctx, pair.b, { x: pair.distance, skip: ["L_hand"] });
  ctx.save();
  ctx.translate(pair.point.x, pair.point.y);
  const fill = (color, d) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  };
  fill(ink, oval(-7, 2, 19, 15));
  fill(pair.b.skin, oval(-7, 2, 16, 12));
  ctx.restore();
  paintActor(ctx, pair.a);
  ctx.save();
  ctx.translate(pair.point.x, pair.point.y);
  const joint = pair.a.arms.R.joint;
  ctx.rotate(Math.atan2(pair.point.y - joint.y, pair.point.x - joint.x));
  for (let i = 0; i < 4; i++) {
    const x = -24 + i * 4.6,
      y = -11 + (i === 0 ? 3 : 0);
    ctx.fillStyle = ink;
    ctx.fill(new Path2D(oval(x, y, 3.7, 8 - i * 0.6)));
    ctx.fillStyle = pair.b.skin;
    ctx.fill(new Path2D(oval(x, y, 2.25, 6 - i * 0.6)));
  }
  fill(ink, oval(-9, 10, 9, 5));
  fill(pair.b.skin, oval(-9, 10, 7, 3));
  ctx.restore();
}
