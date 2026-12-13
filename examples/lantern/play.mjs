import { FrameHost } from "../../src/frame-host.mjs";
import { bindRiggedSvg } from "../../src/rigby-svg.mjs";
import {
  chooseStory,
  storyScene,
  planSceneWindow,
  createStoryTransition,
  storyObservationId,
} from "../../src/story-flow.mjs";
import { story, start } from "./story.mjs";
const $ = (selector) => document.querySelector(selector),
  canvas = $("canvas"),
  ctx = canvas.getContext("2d");
const cache = new Map();
let state = start,
  current = null,
  started = 0,
  busy = false,
  transitionFrame = null,
  gesture = null;
const observations = Object.create(null);
function load(file, { signal }) {
  if (cache.has(file)) return cache.get(file);
  return fetch(new URL(file, document.baseURI), { signal }).then(
    async (response) => {
      if (!response.ok) throw Error("角色资源载入失败");
      const sprite = bindRiggedSvg(await response.text());
      signal.throwIfAborted();
      cache.set(file, sprite);
      return sprite;
    },
  );
}
// A held letter stays at rest until the player chooses an action.
export function letterPose(seconds, holding, action = null, elapsed = 0) {
  if (!holding) return [0, 0];
  const breath = Math.sin(seconds * 2.1);
  const x = 24,
    y = -16 + breath * 0.65;
  if (!action) return [x, y];
  const [dx, dy] = {
    send: [42, -45],
    show: [41, -53],
    open: [41, -43],
    keep: [7, -3],
    leave: [4, -2],
  }[action] ?? [x, y];
  // Brief anticipation, then extend and hold through the scene change.
  const t = Math.min(1, Math.max(0, (elapsed - 0.075) / 0.345));
  const p = t * t * (3 - 2 * t);
  const prep =
    elapsed > 0 && elapsed < 0.15 ? Math.sin((Math.PI * elapsed) / 0.15) : 0;
  return [
    x + (dx - x) * p - 1.5 * prep,
    y + (dy - y) * p + 0.75 * prep - 1.2 * Math.sin(p * Math.PI),
  ];
}
function sceneFrame(
  g,
  sprite,
  seconds,
  scene,
  flags = state.flags,
  motion = null,
) {
  g.save();
  g.scale(2, 2);
  const sky = g.createLinearGradient(0, 0, 0, 240);
  sky.addColorStop(0, scene.place === "灯塔" ? "#4d507d" : "#246481");
  sky.addColorStop(1, "#ffb27e");
  g.fillStyle = sky;
  g.fillRect(0, 0, 480, 295);
  function dot(x, y, r, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  function shape(d, c) {
    g.fillStyle = c;
    g.fill(new Path2D(d));
  }
  dot(359, 122, 56, "#ffe3a0");
  for (let i = 0; i < 19; i++)
    dot((i * 137 + 8) % 475, 8 + ((i * 41) % 80), i % 2 ? 0.9 : 1.7, "#f8ebce");
  shape(
    "M0 159Q60 84 153 157Q231 108 288 152Q402 114 480 146L480 200H0Z",
    "#6c617c",
  );
  shape(
    "M0 178Q74 112 144 164Q209 157 279 171Q397 106 480 159V210H0Z",
    "#395571",
  );
  g.fillStyle = "#236176";
  g.fillRect(0, 176, 480, 120);
  for (let i = 0; i < 38; i++) {
    g.fillStyle = i % 2 ? "#ffa773" : "#64929c";
    g.fillRect(
      (317 + i * 29) % 481,
      178 + ((i * 37) % 84),
      5 + (i % 7) * 4,
      1.5,
    );
  }
  shape("M275 187Q358 120 457 188Z", "#244259");
  shape("M340 167L350 89H374L385 167Z", "#ffe2ab");
  shape("M347 108L377 102L380 122L345 128Z", "#c65240");
  g.fillStyle = "#283851";
  g.fillRect(342, 85, 41, 7);
  g.fillRect(349, 65, 27, 22);
  g.fillRect(357, 147, 10, 20);
  shape("M341 67L362 51L384 67Z", "#8d4141");
  g.fillStyle = scene.end === "success" ? "#fffabb" : "#e39c66";
  g.fillRect(353, 69, 19, 14);
  if (scene.end === "success")
    shape("M350 70L60 14L70 131L350 80Z", "#fff0ab70");
  shape("M0 220L359 245L480 295H0Z", "#815353");
  for (let i = 0; i < 6; i++)
    shape(
      "M0 " + (223 + i * 14) + "l410 29v4L0 " + (228 + i * 14) + "Z",
      "#523d48",
    );
  for (const x of [32, 286]) {
    g.fillStyle = "#503843";
    g.fillRect(x, 194, 25, 76);
    g.fillStyle = "#e9b880";
    g.fillRect(x, 202, 25, 5);
  }
  g.translate(37, 0);
  const holding =
    !scene.end &&
    ((scene.actor === "courier" && !flags.includes("letter")) ||
      (scene.actor === "botanist" && flags.includes("letter")));
  sprite.sample(null, 0, {
    ik_hand_r: letterPose(
      seconds,
      holding,
      motion?.id,
      seconds - (motion?.start ?? seconds),
    ),
  });
  for (const shape of sprite.art.parts) {
    g.fillStyle = shape.fill;
    g.fill(shape.path, shape.rule);
  }
  g.restore();
  if (holding) {
    g.save();
    g.scale(2, 2);
    const grip = sprite.bones().find((b) => b.name === "hand_r").start;
    g.translate(grip[0] + 41, grip[1] + 1);
    g.rotate(-0.16);
    shape("M-7 -18H36V9H-7Z", "#39283b");
    shape("M-4 -15H33V6H-4Z", "#fff3d3");
    shape("M-4 -15L15 -3L33 -15L15 0Z", "#cc7954");
    dot(15, -3, 4.3, "#d44c38");
    dot(15, -3, 1.8, "#fbd478");
    dot(-4, 5, 6, "#39283b");
    dot(-4, 5, 4, "#ffdbb6");
    g.restore();
  }
}
function render(now) {
  if (!current || document.hidden) return;
  sceneFrame(
    ctx,
    current,
    Math.max(0, (now - started) / 1000),
    storyScene(story, state),
    state.flags,
    gesture,
  );
  if (transitionFrame) {
    const p = Math.min(1, Math.max(0, (now - started) / 210));
    ctx.save();
    ctx.globalAlpha = 1 - p;
    if (transitionFrame.black) {
      ctx.fillStyle = "#122c3d";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else ctx.drawImage(transitionFrame.old, 0, 0);
    ctx.restore();
    if (p >= 1) transitionFrame = null;
  }
}
const transition = createStoryTransition({
  load,
  async ready(result, { signal }) {
    const scene = storyScene(story, result.next);
    const sprite = await load(scene.actor + ".svg", { signal });
    const frame = document.createElement("canvas");
    frame.width = canvas.width;
    frame.height = canvas.height;
    sceneFrame(frame.getContext("2d"), sprite, 0, scene, result.next.flags);
    signal.throwIfAborted();
    result.frame = frame;
    result.sprite = sprite;
  },
  enter(result) {
    const old = state;
    state = result.next;
    current = result.sprite;
    if (result.id) {
      const oldFrame = document.createElement("canvas");
      oldFrame.width = canvas.width;
      oldFrame.height = canvas.height;
      oldFrame.getContext("2d").drawImage(canvas, 0, 0);
      transitionFrame = { black: result.cut === "black", old: oldFrame };
    } else transitionFrame = null;
    ctx.drawImage(result.frame, 0, 0);
    gesture = null;
    started = performance.now();
    const scene = storyScene(story, state);
    $("h1").textContent = scene.title;
    $("#place").textContent = scene.place;
    $("#line").textContent = scene.text;
    const nav = $("nav");
    nav.replaceChildren();
    for (const option of scene.end
      ? [{ id: null, label: "重新走一遍" }]
      : scene.choices) {
      const b = document.createElement("button");
      b.textContent = option.label;
      b.onclick = () => pick(option.id);
      nav.append(b);
    }
    if (result.id) {
      const id = storyObservationId(old, result.id);
      const seen = observations[id];
      seen.commits++;
      seen.node = state.node;
      seen.flags = [...state.flags];
      seen.readyBeforeClock = !!result.frame;
    }
    transition.prefetch(planSceneWindow(story, state)).catch(() => {});
  },
});
async function pick(id) {
  if (busy) return;
  busy = true;
  try {
    const result = id ? chooseStory(story, state, id) : { next: start };
    if (id) {
      gesture = { id, start: (performance.now() - started) / 1000 };
      document.querySelectorAll("button").forEach((b) => (b.disabled = true));
      const line = $("#event");
      const action = document.createElement("strong");
      action.textContent = result.action ?? result.caption;
      const text = document.createTextNode(
        result.action ? "　" + result.caption : "",
      );
      const bridge = document.createElement("span");
      bridge.textContent = result.bridge;
      line.replaceChildren(action, text, document.createElement("br"), bridge);
      observations[storyObservationId(state, id)] = {
        commits: 0,
        shown: action.textContent,
        bridge: bridge.textContent,
      };
      await new Promise((resolve) => setTimeout(resolve, 550));
    } else $("#event").replaceChildren();
    await transition.switchTo(result);
  } catch {
    gesture = null;
    $("#event").textContent = "画面暂时没准备好，请重试。";
    const retry = document.createElement("button");
    retry.textContent = "重试";
    retry.onclick = () => pick(id);
    $("nav").replaceChildren(retry);
  } finally {
    busy = false;
  }
}
export function readPlayback() {
  return structuredClone({ state, observations, busy });
}
void pick(null);
const host = new FrameHost({
  draw: render,
  policy: () => ({ fps: 30, covered: document.hidden, idleMs: 200 }),
});
host.start();
window.addEventListener("pagehide", () => {
  transition.cancel();
  host.stop();
});
window.addEventListener("pageshow", () => host.start());
