import { Acting, arc } from "./acting.mjs";
import { FrameHost } from "../../src/frame-host.mjs";
import {
  cv,
  c,
  ink,
  paper,
  gold,
  step,
  grad,
  box,
  e,
  p,
  txt,
  star,
  paw,
  icon,
  leg,
  glow,
  sky,
  table,
} from "./paint.mjs";
import { kitten, owl, seal } from "./cat.mjs";
import { replay } from "./rounds.mjs";
import { ReadWindow, StampRhythm } from "./tempo.mjs";
const read = new ReadWindow(),
  rhythm = new StampRhythm();
const W = 390,
  clamp = (v, a, b) => Math.max(a, Math.min(v, b)),
  song = "xiaoman.inn.v1",
  k = () => {};
let H = 800,
  dpr = 1,
  t = 0,
  lastFrame = 0,
  history = [],
  now = replay(),
  audio,
  quiet = false,
  drag = null,
  aim = 0,
  fx = [],
  arrive = 0,
  beat = null,
  seen = new Set(),
  done = 0;
const actor = new Acting(),
  impacts = [-10, -10, -10];
try {
  const data = JSON.parse(localStorage.getItem(song));
  if (Array.isArray(data?.route)) {
    now = replay(data.route);
    history = data.route;
    quiet = !!data.quiet;
    seen = new Set(Array.isArray(data.seen) ? data.seen : []);
    if (
      now.state.node === "sweep" &&
      Number.isInteger(data.done) &&
      data.done >= 0 &&
      data.done < 7
    )
      done = data.done;
    if (now.state.node === "end") seen.add(now.last.id);
  }
} catch {}
// Retain the original three-bit save format, including out-of-order old stamps.
const slots = [0, 1, 2],
  marked = (mask, i) => Boolean(mask & (1 << i));
const count = (mask) => slots.filter((i) => marked(mask, i)).length;
const taps = [];
let inked = done,
  lastHit = -10,
  hitSlot = -1;
function resetBatch() {
  rhythm.reset();
  impacts.fill(-10);
  done = inked = 0;
  taps.length = 0;
  lastHit = -10;
  hitSlot = -1;
}
function save() {
  // Once released the choice is final. The impact animation may still be playing.
  try {
    const committed =
      beat?.op ??
      (done === 7 && place() === "sweep" ? view().choices[0] : null);
    const route = committed ? [...history, committed.id] : history;
    const completed = new Set(seen);
    if (beat?.op.to === "end") completed.add(beat.op.id);
    localStorage.setItem(
      song,
      JSON.stringify({
        route,
        quiet,
        seen: [...completed],
        done: committed ? 0 : done,
      }),
    );
  } catch {}
}
const place = () => now.state.node,
  view = () => now.view;
function onShown() {
  actor.reset();
  const v = view(),
    node = place();
  const assist =
    node === "nap"
      ? now.state.flags.includes("permit")
        ? "“嘘，闭关牌我都做好了。”"
        : "“掌柜的，规矩是你定的。”"
      : now.last?.feedback;
  read.reset(t, v.text.length + (assist?.length || 0) + (v.line?.length || 0));
  read.aside = assist;
  const options =
    node === "sweep"
      ? "连点印章，一次盖一张"
      : node === "end"
        ? "左边改最后一手，右边重新值夜"
        : v.choices
            .map((item, i) => (i ? "右边" : "左边") + item.label)
            .join("，");
  cv.setAttribute(
    "aria-label",
    [v.text, v.line || assist, options].filter(Boolean).join("。"),
  );
}
function guarded() {
  return place() !== "sweep" && read.active(t);
}
function deliberate(dx, dy) {
  return aim * dx >= 48 && Math.abs(dx) > Math.abs(dy) * 0.55;
}
function size() {
  const w = innerWidth,
    h = innerHeight;
  H = clamp(Math.round((h * W) / w), 676, 884);
  const scale = Math.min(w / W, h / H);
  cv.style.width = W * scale + "px";
  cv.style.height = H * scale + "px";
  dpr = Math.min(3, Math.max(1, devicePixelRatio * scale));
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.lineJoin = c.lineCap = "round";
  abort();
  paint();
}
function unlock() {
  try {
    if (!audio)
      audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume().catch(k);
  } catch {}
}
function bell(n, d = 0.16, l = 0.06, type = "sine", delay = 0, end = n) {
  if (!audio || quiet) return;
  const at = audio.currentTime + delay,
    g = audio.createGain(),
    o = audio.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(n, at);
  o.frequency.exponentialRampToValueAtTime(end, at + d);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(l, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  o.connect(g);
  g.connect(audio.destination);
  o.start(at);
  o.stop(at + d + 0.01);
}
function thunk(i) {
  bell(230, 0.18, 0.28, "triangle", 0, 40);
  bell(1240, 0.065, 0.065, "triangle", 0.004, 170);
  bell([523, 659, 784, 988][i], 0.35, 0.067, "sine", 0.045);
}
function shower(x, y, num = 17) {
  for (let j = 0; j < num; j++) {
    let a = Math.random() * 6.28,
      v = Math.random() * 142;
    fx.push({
      x,
      y,
      u: t,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 109,
      a,
      sz: 0.4 + Math.random() * 0.62,
      col: [gold, "#fff7b3", "#ff9c44", "#fffcdf"][j % 4],
    });
  }
}
function particles() {
  fx = fx.filter((f) => t - f.u < 0.75);
  for (let f of fx) {
    let u = t - f.u;
    c.globalAlpha = 1 - u / 0.75;
    step(
      f.x + f.vx * u,
      f.y + f.vy * u + 220 * u * u,
      f.sz,
      () => star(0, 0, 1, f.col),
      u * 6 + f.a,
    );
  }
  c.globalAlpha = 1;
}
function restart(back) {
  beat = null;
  history = back ? history.slice(0, -1) : [];
  now = replay(history);
  resetBatch();
  arrive = t;
  fx = [];
  abort();
  onShown();
  save();
  bell(610, 0.14);
}
function abort(peek = false) {
  drag = null;
  aim = 0;
  actor.release(t, peek === true);
  cv.style.cursor = "grab";
}
function preview(i, pressure = i) {
  const level = actor.track(t, pressure);
  if (aim !== i) {
    if (i) bell(i < 0 ? 572 : 462, 0.09, 0.047, "triangle");
    aim = i;
  }
  if (place() === "first" && level) {
    const h = [0, 522, 672, 264][level];
    bell(h, 0.135, 0.038, "triangle", 0, h * 1.63);
    bell(h * 1.48, 0.15, 0.034, "sine", 0.088, h * 0.78);
  }
}
const centers = [105, 285],
  hitY = () => H * 0.625,
  sealY = () => H * 0.869;
function strike(i) {
  if (beat || place() === "end") return;
  const op = view().choices[i];
  if (!op) return;
  beat = {
    at: t,
    op,
    i,
    stow: actor.pocket.value,
    x: place() === "sweep" ? 195 : centers[i],
    sweep: place() === "sweep",
    origin: place(),
    active: false,
  };
  abort();
  save();
}
function tapSeal() {
  if (beat || place() !== "sweep" || done === 7) return;
  const i = slots.find((j) => !marked(done, j));
  // Each real tap reserves one slip. Very fast taps still get separate impacts.
  const previous = taps.length ? taps[taps.length - 1].at : lastHit;
  rhythm.hit(t);
  taps.push({ i, at: Math.max(t + 0.058, previous + 0.205) });
  done |= 1 << i;
  save();
}
function advance() {
  if (taps.length && t >= taps[0].at) {
    hitSlot = taps.shift().i;
    impacts[hitSlot] = lastHit = t;
    inked |= 1 << hitSlot;
    const n = count(inked);
    thunk(n);
    shower(195, H * 0.65, 9 + n * 3);
    if (n === 3) {
      bell(1318, 0.32, 0.047, "sine", 0.075);
      if (rhythm.inTime) {
        bell(659, 0.52, 0.052, "sine", 0.1);
        bell(1568, 0.42, 0.041, "sine", 0.15);
        for (const x of [74, 316]) shower(x, H * 0.645, 13);
      }
      strike(0);
    }
  }
  if (!beat) return;
  const age = t - beat.at;
  if (!beat.active && age > 0.115) {
    beat.active = true;
    if (!beat.sweep) {
      thunk(0);
      shower(beat.x, hitY(), 22);
    }
  }
  if (age > (beat.sweep ? 0.48 : 0.57)) {
    history.push(beat.op.id);
    now = replay(history);
    arrive = t;
    resetBatch();
    beat = null;
    onShown();
    if (place() === "end") {
      seen.add(now.last.id);
      shower(44, H * 0.49, 23);
      shower(344, H * 0.49, 23);
      [523, 659, 784, 1046].forEach((v, i) =>
        bell(v, 0.48, 0.07, "sine", i * 0.085),
      );
    }
    save();
  }
}
const host = new FrameHost({
  update(time) {
    const dt = lastFrame ? clamp((time - lastFrame) * 0.001, 0, 0.05) : 0;
    lastFrame = time;
    t += dt;
    actor.tick(t, dt);
    advance();
  },
  draw: paint,
  onError(phase, error) {
    console.error(phase, error);
  },
});
const pause = {
  paused: false,
  pause() {
    if (this.paused) return;
    this.paused = true;
    abort();
    rhythm.reset();
    actor.reset();
    read.cancelHint();
    host.stop();
    if (audio) audio.suspend().catch(k);
    paint();
  },
  resume() {
    if (!this.paused) return;
    abort();
    this.paused = false;
    unlock();
    lastFrame = 0;
    host.start();
  },
  toggle() {
    if (this.paused) this.resume();
    else this.pause();
  },
};
function coords(a) {
  const b = cv.getBoundingClientRect();
  return {
    x: ((a.clientX - b.left) * 390) / b.width,
    y: ((a.clientY - b.top) * H) / b.height,
  };
}
function down(a) {
  if (drag || a.button > 0 || !a.isPrimary) return;
  a.preventDefault();
  let { x, y } = coords(a);
  unlock();
  if (pause.paused) {
    if (y > H * 0.48 && y < H * 0.56 && Math.abs(x - 195) < 110) pause.resume();
    else if (y > H * 0.565 && y < H * 0.65 && Math.abs(x - 195) < 110) {
      restart(false);
      pause.resume();
    }
    return;
  }
  if (y < 75 && x < 73) {
    pause.pause();
    return;
  }
  if (y < 75 && x > 312) {
    quiet = !quiet;
    save();
    bell(700);
    return;
  }
  if (beat) return;
  if (place() === "end" && (y <= H * 0.745 || y >= H * 0.87)) return;
  read.cancelHint();
  drag = {
    x,
    y,
    cx: x,
    cy: y,
    id: a.pointerId,
    dist: 0,
    early: guarded(),
    scene: place(),
  };
  cv.setPointerCapture(a.pointerId);
  cv.style.cursor = "grabbing";
  if (place() === "end") return;
  if (place() === "sweep") {
    drag.ready = y >= H * 0.493 && done !== 7;
    return;
  }
  if (Math.abs(y - hitY()) < H * 0.11 && Math.abs(x - 195) > 9)
    preview(x < 195 ? -1 : 1);
  else {
    preview(0);
    bell(338, 0.1, 0.04, "triangle", 0, 535);
  }
}
function move(a) {
  if (
    !drag ||
    drag.id !== a.pointerId ||
    place() !== drag.scene ||
    place() === "end"
  )
    return;
  let { x, y } = coords(a);
  const dx = x - drag.x;
  if (place() === "sweep") {
    if (Math.hypot(dx, y - drag.y) > 32 || y < H * 0.49) drag.ready = false;
    return;
  }
  drag.cx = x;
  drag.cy = y;
  drag.dist = Math.max(drag.dist, Math.hypot(dx, y - drag.y));
  if (drag.dist < 8) return;
  const onCard =
    Math.abs(y - hitY()) < H * 0.118 ||
    Math.abs(drag.y - hitY()) < H * 0.11 ||
    Math.abs(drag.x - 195) < 46;
  const offset =
    Math.abs(drag.x - 195) < 46 && Math.abs(dx) < 16
      ? 0
      : onCard
        ? x - 195
        : dx;
  const direction =
    Math.abs(offset) > (aim ? 16 : 29) && y > 55 ? Math.sign(offset) : 0;
  preview(direction, direction ? clamp(offset / 99, -1, 1) : 0);
}
function up(a) {
  if (!drag || drag.id !== a.pointerId) return;
  if (place() !== drag.scene || beat) {
    abort();
    return;
  }
  const { x, y } = coords(a);
  if (x >= 0 && x < 390 && y > 0 && y < H) {
    move(a);
    if (place() === "sweep") {
      if (drag.ready) tapSeal();
    } else if (place() === "end") {
      if (drag.early) read.protect(t);
      else if (
        Math.hypot(x - drag.x, y - drag.y) < 26 &&
        x < 195 === drag.x < 195
      )
        restart(x < 195);
    } else if (drag.early && !deliberate(x - drag.x, y - drag.y)) {
      read.protect(t, aim);
      abort(!!aim);
      return;
    } else if (aim) strike(aim < 0 ? 0 : 1);
  }
  abort();
}
cv.onpointerdown = down;
cv.onpointermove = move;
cv.onpointerup = up;
cv.onpointercancel = cv.onlostpointercapture = (a) => {
  if (a.pointerId === drag?.id) abort();
};
cv.oncontextmenu = (a) => a.preventDefault();
addEventListener("keydown", (a) => {
  if (a.repeat) return;
  unlock();
  if (a.key === "Escape") {
    pause.toggle();
    return;
  }
  if (pause.paused || beat) return;
  if (place() === "sweep") {
    if (["ArrowLeft", "ArrowRight", "Enter", " "].includes(a.key)) {
      a.preventDefault();
      tapSeal();
    }
    return;
  }
  if (["ArrowLeft", "ArrowRight"].includes(a.key)) {
    a.preventDefault();
    const i = a.key === "ArrowRight" ? 1 : 0;
    if (guarded()) {
      read.protect(t, place() === "end" ? 0 : i ? 1 : -1);
      if (place() !== "end") {
        preview(i ? 1 : -1);
        abort(true);
      }
      return;
    }
    if (place() === "end") restart(i === 0);
    else strike(i);
  }
});
function sleepPage() {
  pause.pause("hidden");
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) sleepPage();
});
document.addEventListener("freeze", sleepPage);
addEventListener("pagehide", sleepPage);
addEventListener("blur", () => {
  if (drag) abort();
});
function badge(x, y, w, h, s, sub) {
  step(x, y, 1, () => {
    box(-w / 2, -h / 2 + 4, w, h, 15, "#411d27");
    box(
      -w / 2,
      -h / 2,
      w,
      h,
      15,
      grad(h / 2, "#244c56", "#173644", -h / 2),
      "#fbd184",
      2.6,
    );
    txt(s, 0, sub ? -8 : 0, 16, paper);
    if (sub) txt(sub, 0, 13, 12, gold);
  });
}
function header() {
  for (let x of [32, 358])
    step(x, 36, 1, () => {
      e(0, 2, 22, 22, ink);
      e(0, 0, 21, 21, "#27384b", "#ffd37e", 2);
      if (x < 100) {
        for (let i of [-6, 2]) box(i, -8, 4, 16, 2, paper);
      } else {
        p("M-12 -4H-7L0 -10V10L-7 4H-12Z", paper);
        p(
          quiet ? "M5 -4L12 4M12 -4L5 4" : "M4 -5Q9 0 4 5 M8 -9Q17 0 8 9",
          null,
          paper,
          2,
        );
      }
    });
  const act = ["first", "sweep", "nap", "again", "end"].indexOf(place());
  badge(195, 35, 163, 44, "");
  txt("小满客栈", 157, 35, 16, paper);
  for (let i = 0; i < 3; i++)
    paw(
      204 + i * 23,
      36,
      0.78,
      i <= (act > 2 ? 2 : act === 2 ? 1 : 0) ? "#ffcc56" : "#648183",
    );
}
function speech(title, aside) {
  const y = H * 0.131,
    w = clamp(title.length * 21 + 45, 209, 318);
  step(195, y, 1, () => {
    p("M-14 18L-7 39L13 20Z", paper, ink, 3);
    box(-w / 2, -25, w, 53, 18, ink, ink, 2);
    box(-w / 2, -28, w, 53, 18, grad(25, "#fffce4", "#ffe5ac", -27), ink, 2.8);
    box(-w / 2 + 5, -23, w - 10, 42, 14, null, "#e8b878", 1.2);
    p("M-12 20L-7 35L10 20Z", "#ffe5ac");
    txt(title, 0, -1, 20, ink, 900, "", w - 27);
  });
  if (aside) {
    const w = clamp(aside.length * 14 + 38, 130, 337);
    box(195 - w / 2, y + 37, w, 29, 14, "#142539e6", "#f4bd75", 1.1);
    txt(aside, 195, y + 51, 14, "#fff5d6", 700, "", w - 15);
  }
}
function stamp(x, y, words, s = 1, a = -0.15) {
  step(
    x,
    y,
    s,
    () => {
      box(-44, -23, 88, 46, 6, "#ffeed8f7", "#bb2415", 4);
      box(-39, -18, 78, 36, 3, null, "#bb2415", 1.6);
      txt(words, 0, 0, 25, "#c43320", 900, "", 70);
    },
    a,
  );
}
function card(opt, i, x, y) {
  const q =
      (aim || (!beat && !drag && t < read.hintUntil ? read.focus : 0)) ===
      (i === 0 ? -1 : 1),
    sel = beat && beat.i === i && !beat.sweep;
  const w = 152,
    h = Math.min(147, H * 0.182),
    color = i ? "#ab3923" : "#176457",
    tone = i ? "#fa8056" : "#34bb9d";
  const lift = q ? -7 : 0;
  step(
    x,
    y + lift,
    sel && beat.active ? 0.96 : q ? 1.045 : 1,
    () => {
      if (q) {
        glow(0, 0, 124, "#fff29aec");
        box(-w / 2 - 3, -h / 2 - 4, w + 6, h + 9, 19, null, "#fff6a6", 4);
      }
      box(-w / 2, -h / 2 + 7, w, h, 16, "#67301f", ink, 3);
      box(
        -w / 2,
        -h / 2,
        w,
        h,
        16,
        grad(h * 0.5, "#fffbe2", "#f8d293", -h * 0.5),
        ink,
        3,
      );
      box(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 12, null, "#c98d50", 1.5);
      for (let j of [-1, 1]) star(j * 58, -h / 2 + 19, 0.61, "#e0ad69");
      e(0, -21, 42, 37, i ? "#ffd5a1" : "#c9e8c7");
      icon(opt.icon, 0, -20, (0.97 * h) / 135);
      box(
        -w / 2 + 3,
        h / 2 - 49,
        w - 6,
        46,
        13,
        grad(h / 2, tone, color, h / 2 - 49),
        color,
        2,
      );
      txt(opt.label, 0, h / 2 - 26, 22, "#fffbe6", 900, color, 133);
      if (sel && beat.active)
        stamp(0, -20, opt.stamp, 1 + arc(t - beat.at, 0.115, 0.17) * 0.19);
    },
    q ? 0 : (i ? 1 : -1) * 0.043,
  );
}
function drawSlip(i, position, front = false) {
  const permit = now.state.flags.includes("permit");
  const y = H * 0.638,
    k = Math.min(H / 795, 1.035);
  const side = Math.abs(position),
    q = position < 0 ? -1 : 1;
  const progress = Math.min(1, side),
    fan = Math.max(0, side - 1);
  const x = 195 + q * (102 * progress + 21 * fan);
  const u = t - impacts[i],
    hit = u < 0.17;
  const z = k * (1 - progress * 0.255 - fan * 0.079);
  step(
    x,
    y +
      12 * progress +
      fan * 4 +
      (hit ? Math.sin(Math.min(1, u / 0.105) * Math.PI) * 4 : 0),
    z,
    () => {
      c.scale(
        1 + 0.07 * arc(u, 0, 0.113),
        1 - 0.11 * arc(u, 0, 0.113) + 0.035 * arc(u, 0.113, 0.09),
      );
      const accent = permit ? "#25765e" : "#9e442c";
      box(-89, -65, 178, 142, 12, "#50241f73");
      box(-89, -71, 178, 142, 12, grad(70, "#fffce5", "#ffe5aa", -68), ink, 3);
      box(-82, -64, 164, 128, 8, null, "#d69d58", 1.8);
      for (const j of [-1, 1]) {
        star(j * 68, -49, 0.55, "#db9643");
        star(j * 68, 49, 0.55, "#db9643");
      }
      if (position > 0.85) {
        // Expose only the paper edges of the next slip in the stack.
        for (let n = -1; n < 2; n++) box(-65, n * 18 - 2, 116, 4, 2, "#c9915c");
        paw(43, 42, 1, accent);
        return;
      }
      box(-53, -59, 106, 31, 11, accent);
      txt(
        permit ? "假  条" : ["公  账", "存  根", "回  执"][i],
        0,
        -43,
        19,
        "#fff7ce",
      );
      for (const j of [-1, 1])
        for (let a = 0; a < 4; a++)
          box(j * 59 - 6, -14 + a * 13, 12, 2, 1, "#d9ab74");
      if (marked(inked, i)) {
        stamp(
          0,
          11,
          view().choices[0].stamp,
          1.03 + (hit ? 0.25 * Math.max(0, 1 - u / 0.11) : 0),
          -0.14 + 0.06 * (i - 1),
        );
      } else {
        e(0, 9, 33, 24, "#f7dc9b", "#e9bd73", 1.6);
        paw(0, 10, 1.52, front ? "#c98c45" : "#d9aa6e");
      }
      for (let j = 0; j < 3; j++)
        e(
          (j - 1) * 15,
          49,
          j === i ? 4 : 2.8,
          j === i ? 4 : 2.8,
          j === i ? accent : "#daad65",
        );
    },
    q * (progress * 0.117 + fan * 0.062),
  );
}
function batchControls() {
  const age = t - lastHit;
  const slide = 1 - (1 - clamp((age - 0.065) / 0.152, 0, 1)) ** 3;
  const complete = inked === 7,
    leaving = hitSlot >= 0 && slide < 1 && !complete;
  const before = slots.filter((i) => marked(inked, i) && i !== hitSlot);
  const todo = slots.filter((i) => !marked(inked, i));
  const y = H * 0.638;
  const k = Math.min(H / 795, 1.035);
  const seconds = taps.length ? taps[0].at - t : 10;
  const push = clamp(1 - seconds / 0.064, 0, 1);
  const spring = (1 - clamp((age - 0.034) / 0.113, 0, 1)) ** 2;
  const down = Math.max(push * push, spring);
  const ready = drag?.ready && !beat;
  if (!inked && todo.length === 3) glow(195, y, 130, "#ffe889a3");
  const finish = complete
    ? 1 - (1 - clamp((age - 0.05) / 0.155, 0, 1)) ** 3
    : 0;
  before.forEach((v, i) => {
    const pos = -before.length + i - (complete ? 0 : slide);
    if (complete) {
      const startX = 195 - (102 + 21 * (1 - i)),
        x = startX + (74 + 121 * i - startX) * finish;
      step(x, y + 12 * (1 - finish), 1 - 0.16 * finish, () => {
        c.translate(-93, -y - 12);
        drawSlip(v, -1);
      });
    } else drawSlip(v, pos);
  });
  for (let j = todo.length - 1; j >= 0; j--)
    drawSlip(todo[j], j + (leaving ? 1 - slide : 0), j === 0);
  if (hitSlot !== -1) {
    if (complete)
      step(
        195 + 121 * finish,
        y,
        1 - 0.375 * finish,
        () => {
          c.translate(-195, -y);
          drawSlip(hitSlot, 0, true);
        },
        finish * 0.085,
      );
    else drawSlip(hitSlot, -slide, false);
  }
  if (age < 0.23) {
    c.save();
    c.globalAlpha = 1 - age / 0.23;
    e(195, y + 10, 22 + age * 365, 10 + age * 124, null, "#fff9bc", 3);
    c.restore();
  }
  const rest = sealY() - (ready ? 12 : 0) + Math.sin(t * 3) * 2;
  const impact = y - 10 * k;
  const sy = rest + (impact - rest) * down;
  const pulse = rhythm.pulse(t);
  if (pulse) {
    c.save();
    c.globalAlpha = pulse;
    glow(195, sy, 92, "#fff095");
    c.restore();
  }
  step(195, sy, k, () => {
    c.scale(1 + down * 0.1, 1 - down * 0.145);
    seal(0, 0, 1, down * -0.04);
  });
  if (!complete) {
    for (const j of [-1, 1])
      step(195 + j * 92, sealY() - 16, 1, () => {
        c.scale(j, 1);
        for (let i = 0; i < 3; i++)
          step(i * 13, 0, 1, () => {
            c.globalAlpha = 0.62 + 0.34 * Math.sin(t * 5 + i);
            p("M6 -9L-3 0L6 9", null, "#ffe8b2", 4);
          });
      });
  } else
    for (let i = 0; i < 3; i++) star(155 + 40 * i, sealY() - 69, 0.9, gold);
  txt(
    complete
      ? rhythm.inTime
        ? "三连合拍！"
        : "盖好了！"
      : "连点印章，一次盖一张",
    195,
    H - 26,
    16,
    paper,
    800,
    ink,
  );
}
function controls() {
  const y = hitY(),
    s = sealY();
  if (place() === "sweep") {
    batchControls();
    return;
  }
  view().choices.forEach((v, i) => card(v, i, centers[i], y));
  const f = beat ? clamp((t - beat.at) / 0.115, 0, 1) : 0;
  let x = 195,
    sy = s;
  if (drag) {
    x = clamp(195 + (drag.cx - drag.x) * 1.34, 65, 325);
    sy = s - 11;
    if (aim) {
      x = 195 + 94 * actor.look;
      sy = s - H * (0.022 + 0.04 * Math.abs(actor.look));
    } else if (Math.abs(drag.cx - drag.x) < 14) x = 195;
  }
  if (beat) {
    x = 195 + (beat.x - 195) * f;
    sy = s + (y - 35 - s) * f;
    if (beat.active) {
      sy -= Math.min(1, (t - beat.at - 0.115) * 6) * 65;
    }
  }
  if (!beat) {
    for (let i of [-1, 1])
      step(195 + i * 103, s - 14, 1, () => {
        c.scale(i, 1);
        for (let j = 0; j < 3; j++)
          step(-15 + j * 16, 0, 1, () => {
            c.globalAlpha =
              aim && aim !== i ? 0.14 : 0.68 + 0.29 * Math.sin(t * 5 - j);
            p("M-4 -10L5 0L-4 10", null, "#ffe8b2", 5);
          });
      });
    if (aim) {
      c.setLineDash([3, 7]);
      p(
        "M195 " + s + " Q" + x + " " + s + " " + x + " " + (y + 65),
        null,
        "#fff7b9",
        4,
      );
      c.setLineDash([]);
    }
  }
  if (!beat || !beat.active || t - beat.at < 0.28) {
    c.save();
    if (beat?.active) c.globalAlpha = clamp((0.28 - t + beat.at) * 8, 0, 1);
    const squash = beat ? arc(t - beat.at, 0.1, 0.11) : 0;
    step(
      x,
      sy + (aim || beat ? 0 : Math.sin(t * 3) * 3),
      1,
      () => {
        c.scale(1 + 0.12 * squash, 1 - 0.18 * squash);
        seal(0, 0, clamp(H / 800, 0.83, 1), aim * 0.09);
      },
      0,
    );
    c.restore();
  }
  const soft = drag
    ? drag.early && !deliberate(drag.cx - drag.x, drag.cy - drag.y)
    : guarded();
  const prompt =
    place() === "first"
      ? "按住印章左右逗它  ·  也可点选"
      : "左右滑动盖章  ·  也可直接点";
  const tip = soft
    ? read.focus && t < read.hintUntil
      ? "仅预览，未盖章"
      : "轻点预览  ·  左右滑动可直接选"
    : aim
      ? "松手盖章  ·  拉回取消"
      : prompt;
  if (!beat) txt(tip, 195, H - 25, 15, "#fff1be", 800, "#773924");
}
function ending() {
  const v = view(),
    y = H * 0.64;
  box(25, y - 74, 340, 151, 20, ink);
  box(25, y - 80, 340, 151, 20, paper, ink, 3);
  box(32, y - 73, 326, 137, 15, null, "#e0a85c", 2);
  txt("今夜结局    " + seen.size + " / 8", 195, y - 52, 14, "#965333");
  txt(v.text, 195, y - 12, 30, "#b13522");
  txt(v.line, 195, y + 33, 17, ink, 700, "", 300);
  if (guarded()) return;
  for (let j = 0; j < 2; j++) {
    let x = centers[j];
    badge(x, H * 0.81, 155, 58, j ? "重新值夜" : "改最后一手");
  }
  txt("换个判法，看看谁来找你", 195, H * 0.928, 16, paper, 800, ink);
}
function expression() {
  if (place() === "sweep") {
    if (now.state.flags.includes("permit")) return {};
    const n = count(inked),
      age = t - lastHit;
    return {
      face: ["", "alarm", "guard", "gloat"][n],
      id: "receipt",
      age,
      weight: 0.83,
      look: -0.85,
      burst: arc(age, 0, 0.23),
      flutter: 0,
      hit: arc(age, 0, 0.14),
      jump: arc(age, 0.085, 0.28),
      paws: n === 3 ? -0.73 : n === 2 ? 0.37 : 0,
      lean: n === 3 ? -0.73 : 0,
    };
  }
  if (place() === "end") return {};
  return actor.pose(t, view().choices, beat);
}
function paint() {
  sky(H, t);
  const v = view(),
    node = place(),
    s = H / 813,
    phase = t - arrive;
  const jumping = phase < 0.45 ? Math.sin(phase * 7) * 10 : 0;
  const base = H * 0.5,
    rx = expression(),
    permit = now.state.flags.includes("permit");
  if (node === "sweep" && permit)
    for (let j = 0; j < 3; j++) {
      const u = t - impacts[j],
        asleep = marked(inked, j);
      const bump = arc(u, 0, 0.135),
        bounce = arc(u, 0.077, 0.255);
      const anticipation = arc(phase, j * 0.07, 0.27);
      const tilt = asleep
        ? [-0.18, 0.07, 0.19][j] * clamp((u - 0.07) / 0.19, 0, 1)
        : 0;
      const pos = 78 + 117 * j,
        size = Math.min(0.603, s * 0.61);
      const react = {
        small: true,
        hit: bump,
        jump: bounce,
        nod: asleep ? [21, 13, 23][j] : 0,
        face:
          !asleep && hitSlot === j - 1 && hitSlot >= 0 && t - lastHit < 0.24
            ? "pounce"
            : "",
      };
      step(
        pos,
        base - 4 - anticipation * 14,
        size,
        () => {
          kitten(
            0,
            0,
            1,
            asleep ? "sleep" : "happy",
            t + j,
            react,
            "",
            asleep ? "准" : "",
            ["#d7ac83", "#f3a132", "#d9997c"][j],
          );
        },
        tilt,
      );
    }
  else {
    const helper = node === "again" || node === "end";
    if (helper)
      owl(
        321,
        base - 12,
        0.84 * s,
        t,
        node === "again" && v.mood === "owl",
        rx,
      );
    const mood = v.mood === "owl" ? "smug" : v.mood;
    const hmark =
      ((node === "nap" || node === "again") && permit) || rx.face === "bliss"
        ? "准睡"
        : "";
    const taking = beat?.active && beat.op.id === "fine";
    const offer = node === "nap" && !beat && !drag && phase < 0.61;
    if (offer && !rx.face) {
      rx.face = permit ? "hush" : "gloat";
      rx.paws = -0.86 * arc(phase, 0.02, 0.57);
      rx.lean = rx.paws * 0.4;
      rx.id = permit ? "keeper" : "share";
    }
    kitten(
      helper ? 161 : 195,
      base - 3 - jumping,
      Math.min(1.07, s * (helper ? 0.87 : node === "first" ? 1.02 : 0.92)),
      mood,
      t,
      rx,
      taking ? "" : v.prop,
      hmark,
    );
  }
  table(H);
  header();
  const assist = read.aside;
  speech(
    node === "end" ? now.last.feedback : v.text,
    node === "first" || node === "end" ? null : assist,
  );
  if (node === "end") ending();
  else controls();
  const taking = beat?.active && beat.op.id === "fine";
  const tipped = taking ? clamp((t - beat.at - 0.115) / 0.38, 0, 1) : 1;
  if (taking || (node === "sweep" && !permit)) {
    // The leg actually leaves the cat's paws and lands on the same plate as the next shot.
    step(95, base - 16 + 36 * (1 - clamp(tipped * 2, 0, 1)), 0.73, () => {
      e(0, 5, 70, 15, "#92d7d7", ink, 3);
      e(0, 0, 61, 10, paper, ink, 2);
      if (!taking) leg(-5, -23, 0.89);
    });
  }
  if (beat?.active && !beat.sweep) {
    const left = beat.i === 0,
      token = beat.op.icon;
    const u = taking ? tipped : clamp((t - beat.at - 0.115) / 0.44, 0, 1);
    const xa = taking ? 178 - 96 * beat.stow : beat.x,
      ya = taking ? base - 40 : hitY() - 21;
    const xb = taking ? 91.35 : 195,
      yb = taking ? base - 32.79 : base - 78;
    const px = xa + (xb - xa) * u,
      py = ya + (yb - ya) * u - (taking ? 57 : 83) * Math.sin(u * Math.PI);
    if (taking) {
      leg(
        px,
        py,
        1.04 - 0.39 * u,
        -beat.stow * 2.14 * (1 - u) + Math.sin(u * Math.PI) * 0.77,
      );
      if (u > 0.82) star(123, base - 42, arc(u, 0.82, 0.18) * 1.45, "#fff1aa");
    } else {
      c.save();
      c.globalAlpha = clamp((1 - u) * 6, 0, 1);
      step(
        px,
        py,
        0.75 + 0.45 * Math.sin(u * Math.PI),
        () => {
          glow(0, 0, 60, "#fff5a784");
          icon(token, 0, 0, 1);
        },
        (left ? 1 : -1) * Math.sin(u * Math.PI) * 0.55,
      );
      c.restore();
    }
  }
  if (node === "again" && now.state.flags.includes("inn")) {
    for (let i = 0; i < 2; i++)
      step(
        i ? 355 : 31,
        base - 145 * s,
        1,
        () => {
          box(-16, -35, 32, 67, 6, "#952e26", "#facc79", 2);
          txt(i ? "收" : "午", 0, -16, 17, paper);
          txt(i ? "客" : "睡", 0, 9, 17, paper);
        },
        i ? 0.09 : -0.09,
      );
  }
  if (node === "again" && now.state.flags.includes("audit")) {
    for (let i of [0, 1]) icon("bowl", 85 + i * 230, base - 18, 0.56);
  }
  particles();
  if (pause.paused) {
    box(0, 0, W, H, 0, "#0b142bc7");
    const y = H * 0.5;
    box(55, y - 121, 280, 248, 22, paper, ink, 4);
    txt("歇一会儿", 195, y - 75, 28);
    txt("这一手给你留着", 195, y - 40, 15);
    badge(195, y + 15, 205, 48, "继续值夜");
    badge(195, y + 79, 205, 48, "重新值夜");
  }
}
Object.defineProperty(window, "__nightStatus", {
  get: () => ({
    phase: place(),
    selected: aim,
    history: [...history],
    paused: pause.paused,
    completed: done,
    stampCount: count(done),
    inkedCount: count(inked),
    result: view().text,
    total: seen.size,
    busy: !!beat,
    tapReady: !pause.paused && !beat && !guarded(),
    previewOnly: guarded(),
    matched: rhythm.inTime,
    face: expression().face || view().mood,
    teases: actor.visits,
    H,
  }),
});
addEventListener("resize", size);
onShown();
size();
host.start();
