import {
  c,
  e,
  p,
  box,
  grad,
  txt,
  step,
  star,
  paw,
  icon,
  ink,
  paper,
  gold,
} from "./paint.mjs";
import { eye, mouth, accents, rays } from "./comic.mjs";
import { arc } from "./acting.mjs";

function pawUp(x, y, coat, angle, raised) {
  step(
    x,
    y,
    1,
    () => {
      if (raised) {
        p(
          "M-14 22 Q-29 -20 -11 -20 Q-2 -28 7 -21 Q24 -25 19 16 Q12 29 -14 22Z",
          paper,
          ink,
          3,
        );
        paw(0, 0, 1.14, "#f18d78");
      } else {
        e(0, 0, 23, 17, coat, ink, 3.5);
        e(0, 4, 21, 12, paper);
        p("M-7 14V7M5 14V8", null, "#ad7445", 2.2);
      }
    },
    angle,
  );
}
function tail(rx, t, coat) {
  const a = rx.face === "guard" || rx.face === "hide" || rx.face === "fume";
  if (!a && rx.face !== "stars" && rx.face !== "bliss") return;
  step(
    49,
    -19,
    1,
    () => {
      const line = a
        ? "M0 0 Q49 -3 62 -26 C78 -55 34 -88 76 -98"
        : "M0 0 C84 1 52 -80 89 -78 Q108 -77 99 -59";
      p(line, null, ink, 29);
      p(line, null, coat, 22);
      p(
        a ? "M58 -20L64 -30M63 -50L60 -62" : "M45 -17L50 -26 M61 -51L66 -61",
        null,
        "#b95d24",
        21,
      );
      p(a ? "M66 -94L76 -98" : "M101 -68L99 -59", null, paper, 21);
    },
    Math.sin(t * (a ? 15 : 7)) * 0.11 - 0.1 * rx.burst,
  );
}
export function kitten(
  x,
  y,
  z,
  m,
  t,
  rx = {},
  prop = "",
  mark = "",
  coat = "#ed9531",
) {
  const {
    face: f = "",
    weight: w = 0,
    hit = 0,
    jump = 0,
    lean = 0,
    paws = 0,
    burst = 0,
    flutter = 0,
    land = false,
  } = rx;
  const nap = m === "sleep" && !f,
    joy = m === "happy" && !f,
    blink = (t * 1.05 + x * 0.12) % 4 < 0.14;
  const dodge = f === "guard" || f === "hide",
    hide = f === "hide" || f === "fume",
    heart = f === "stars",
    fume = f === "fume";
  const smug = f === "gloat",
    boom = f === "alarm" || f === "wail",
    active = heart || f === "bliss",
    small = rx.small;
  const sway = Math.sin(t * 2.55),
    wag = Math.sin(t * 7),
    shake = Math.sin(t * 32);
  const leanX = dodge
    ? -31 * w
    : fume
      ? -8 * w
      : active
        ? 27 * lean
        : lean * 14;
  const spin = dodge
    ? -0.19 * w
    : fume
      ? -0.03 + shake * 0.016
      : active
        ? 0.14 * lean
        : lean * 0.105;
  const ySink =
    (nap ? 7 : 0) +
    (smug ? 5 : 0) +
    (fume ? 8 : 0) +
    (f === "cuddle" ? 10 : 0) +
    (rx.nod || 0);
  const xSlide = leanX + (dodge ? shake * 1.5 : 0) + flutter * (dodge ? -9 : 0);
  const headY =
    -116 +
    3 * sway +
    ySink +
    (f === "sigh" ? 9 * rx.relief : 0) -
    (heart ? 6 + 3 * wag : 0) -
    (dodge ? 5 : 0) +
    hit * 7;
  const turn =
    spin +
    (nap ? -0.08 + 0.024 * sway : 0) +
    (f === "cuddle" ? 0.17 : 0) +
    jump * 0.085;
  step(x, y, z, () => {
    e(0, -3, 102 - 15 * jump, 15, "#361e2c5c");
    c.translate(xSlide * 0.51, -(small ? 20 : 13) * jump - 5 * burst);
    c.scale(
      1 + hit * 0.14 - jump * 0.055 - (dodge ? 0.035 * w : 0),
      1 - hit * 0.18 + jump * 0.035,
    );
    const stow = prop === "leg" ? rx.stow || 0 : 0;
    const tuckX = -93 * Math.sin(stow * 1.86),
      tuckY = -39 - 6 * stow + wag * 3;
    const behind = stow > 0.7;
    if (behind)
      step(tuckX, tuckY, 1.14, () => icon("leg", 0, 0, 1), -2.14 + 0.085 * wag);
    tail(rx, t, coat);
    p("M-60 -70Q-81 -51 -75 -5 Q-22 15 72 -4 Q81 -48 52 -75Z", coat, ink, 4);
    e(0, -31, 50, 38, paper, ink, 3);
    p("M-67 -70 Q0 -32 64 -74L64 -48 Q18 -16 -61 -45Z", "#239886", ink, 4);
    p("M36 -47 Q60 -22 90 -31 Q71 -50 56 -55Z", "#37b9a2", ink, 3);
    e(0, -37, 13, 13, "#ffbf33", ink, 3);
    e(-3, -41, 6, 3, "#fff2a6");
    p("M0 -27V-36", null, ink, 2.8);
    step(
      xSlide * 0.49,
      headY,
      1,
      () => {
        c.scale(
          1 + (heart ? 0.065 * w : fume ? 0.09 : 0) + hit * 0.06,
          1 + (dodge ? 0.038 * w : 0) - hit * 0.06,
        );
        for (let side of [-1, 1])
          step(0, 0, 1, () => {
            c.scale(side, 1);
            step(
              60,
              -36,
              1,
              () => {
                p(
                  "M-39 -16 Q-21 -45 8 -66 Q26 -79 31 -63 Q40 -35 28 13Z",
                  coat,
                  ink,
                  4.8,
                );
                p(
                  "M-11 -24Q-2 -41 15 -50Q23 -54 20 -12Z",
                  "#ff9b8b",
                  "#b86435",
                  2.4,
                );
              },
              nap
                ? 0.1
                : (dodge ? 0.74 * w : fume ? 0.5 : heart ? -0.14 : 0) +
                    0.05 * Math.sin(t * 3 + side) +
                    hit * 0.7 -
                    0.27 * jump,
            );
          });
        p(
          "M-88 -5 C-94 -40 -65 -75 -10 -74 Q63 -79 85 -32Q94 -12 90 4 Q106 20 90 23 Q102 35 81 36 C57 75 -63 76 -85 37 Q-106 31 -92 23 Q-106 14 -88 -5Z",
          grad(55, "#ffd274", coat, -68),
          ink,
          4.5,
        );
        p(
          "M-75 28 Q-67 -5 -16 6 Q0 11 16 6 Q68 -5 76 28 C84 68 -75 77 -75 28Z",
          "#fff3d5",
        );
        for (let side of [-1, 1])
          step(0, 0, 1, () => {
            c.scale(side, 1);
            p(
              "M47 -62 Q48 -38 25 -32 Q27 -44 23 -67Z M81 -34Q68 -26 60 -7Q77 -9 88 -16Z M89 -3 Q75 0 65 11L91 5Z",
              "#bc6127",
            );
            e(58, 20, 18, 9, "#ff9279");
            e(54, 17, 5, 1.9, "#ffc7a3");
            p("M60 25L97 20 M62 31L94 37", null, ink, 2.5);
            if (eye(side, f, t, rx, blink)) return;
            if (nap || blink || (m === "wink" && side === -1))
              p("M18 1 Q33 13 49 -1", null, ink, 5.5);
            else if (joy) p("M18 4 Q33 -18 49 3", null, ink, 5.4);
            else {
              e(34, -1, 11, 15, "#432321");
              e(31, -6, 4.1, 5, "white");
              e(38, 4, 2, 2, "#ffe1ad");
            }
            if (m === "sad") p("M15 -28 L39 -21", null, ink, 4);
            else p("M20 -21 Q30 -26 39 -20", null, ink, 3.5);
          });
        p("M-6 12 Q0 8 6 12 Q4 19 0 19 Q-5 18 -6 12Z", "#80372d", ink, 2);
        if (!mouth(f, t)) {
          if (nap) {
            e(0, 33, 6, 5 + 2 * sway, "#79382a", ink, 2);
            e(0, 35, 4, 2, "#ff9a82");
          } else {
            if (joy || m === "hungry")
              p("M-13 26Q0 57 13 26Z", "#ff8775", ink, 2.6);
            p("M-17 22Q-10 33 0 19Q11 33 17 22", null, ink, 3);
          }
        }
        p("M-12 -72Q0 -77 13 -72Q11 -51 0 -43Q-9 -53 -12 -72Z", "#bc6127");
        if (mark)
          step(
            0,
            -49,
            1 + hit * 0.41,
            () => {
              box(-25, -12, 50, 26, 4, "#ffdfab", "#c93922", 2);
              txt(mark, 0, 0, 17, "#c2321d");
            },
            -0.15,
          );
        if (nap) {
          e(11, 25, 7 + 3 * sway, 7 + 3 * sway, "#c9f6ff75", "#baf5ff", 1.5);
          e(13, 22, 2, 2, "white");
        }
        accents(f, t, rx);
      },
      turn,
    );
    // Props remain in the same pair of paws as the actor changes direction.
    const clutch = dodge && !hide,
      shield = rx.id === "keeper" || rx.id === "inn",
      receipt = rx.id === "share" || rx.id === "audit";
    const dx =
      stow > 0.05
        ? tuckX
        : clutch
          ? -12 * paws
          : shield || receipt
            ? paws * 47
            : 11 * paws;
    const dy = clutch
      ? -15
      : shield || receipt
        ? -23 * Math.abs(paws)
        : smug
          ? -12
          : 0;
    const py = stow > 0.05 ? tuckY : -33 + dy + hit * 5;
    if (prop && !behind)
      step(
        dx,
        py,
        1,
        () => {
          const size =
            prop === "leg"
              ? 0.96
              : shield || receipt
                ? 1 + 0.27 * Math.abs(paws)
                : 0.95;
          icon(prop, 0, 0, size);
        },
        stow > 0.05
          ? -0.12 - stow * 2.83
          : -0.12 + paws * (clutch ? -0.29 : 0.26),
      );
    for (const i of [-1, 1]) {
      const reach = boom || fume || f === "wail";
      let px = dx + i * (clutch ? 25 : shield ? 41 : receipt ? 32 : 40),
        yy = py + (clutch ? 5 : 16),
        rot = i * (clutch ? 0.54 : 0.1);
      if (stow > 0.05 || hide) {
        px = i < 0 ? -41 + dx * 0.45 : 41 + dx * 0.11;
        yy = i < 0 ? -26 - 8 * stow : -19;
        rot = -i * 0.31;
        if (fume) {
          px = i * 69;
          yy = -68 + shake * 2;
        }
      }
      if (f === "hush" && i === 1) {
        px = 9;
        yy = -72;
        rot = -0.32;
      }
      if (boom) {
        px = i * (82 + 4 * wag);
        yy = -63 + wag * i * 8;
        rot = i * 0.7;
      }
      if (heart && stow < 0.05) {
        px = dx + i * 37;
        yy = -25 + 4 * wag;
        rot = i * 0.3;
      }
      if (rx.nod) yy -= rx.nod * 0.16;
      if (yy < -34 || Math.abs(px) > 59) {
        const arm = "M" + i * 54 + " -17 Q" + i * 68 + " -22 " + px + " " + yy;
        p(arm, null, ink, 27);
        p(arm, null, coat, 21);
      }
      pawUp(px, yy, coat, rot, reach);
    }
    if (nap) {
      for (let i = 0; i < 3; i++) {
        const f = (t * 0.48 + i / 3) % 1;
        c.save();
        c.globalAlpha = Math.min(1, (1 - f) * 4);
        txt(
          "Z",
          87 + Math.sin(f * 4) * 10,
          -123 - 84 * f,
          14 + 17 * f,
          "#fff5c7",
          900,
          "#543d4d",
        );
        c.restore();
      }
    }
    if (joy)
      for (const i of [-1, 1])
        star(111 * i, -77 + Math.sin(t * 3 + i) * 6, 1.1, gold);
    if (!f && m === "sad")
      p(
        "M105 -142Q83 -118 102 -117Q117 -117 105 -142Z",
        "#a6eaff",
        "#35668c",
        2.2,
      );
  });
}
export function owl(x, y, z, t, sleep = false, rx = {}) {
  const scare = ["work", "audit", "full", "double"].includes(rx.id) && rx.face;
  const rest = rx.id === "rest" && rx.face;
  const hop = scare ? rx.weight * 0.7 + (rx.burst || 0) * 0.4 : 0;
  sleep = rest || (sleep && !scare);
  y -= hop * 15;
  x += scare ? 6 : 0;
  step(
    x,
    y,
    z,
    () => {
      e(0, 0, 55, 9, "#4f254838");
      p(
        "M-52 -45L-57 -116L-30 -101Q0 -112 30 -101L57 -116L52 -43Q61 0 0 0Q-63 0 -52 -45Z",
        "#72506b",
        "#392339",
        4,
      );
      e(0, -35, 37, 33, "#efd5ab");
      for (let i of [-1, 1]) {
        e(23 * i, -64, 24, 26, paper, ink, 3);
        e(23 * i, -64, 20, 21, null, "#eba139", 2);
        if (sleep || t % 4 < 0.2) e(23 * i, -63, 10, 1.8, ink);
        else {
          const px = 21 * i - 4 + 2 * (rx.look || 0);
          e(px, -62, scare ? 3 : 7, scare ? 5 : 10, ink);
          e(px - 2, -66, 2, 3, "white");
        }
        e(
          (46 + 12 * hop) * i,
          -26 - hop * 23,
          12,
          25,
          "#51354f",
          ink,
          2,
          (-0.3 + hop * 1.7) * i,
        );
      }
      p("M-10 -52L0 -39L10 -52L0 -57Z", "#ffa933", ink, 2.5);
      c.save();
      c.translate(0, -25 * hop);
      c.rotate(hop * 0.095);
      box(-44, -117, 88, 14, 4, "#282338", ink);
      box(-32, -139, 64, 27, 8, "#37435c", ink);
      e(0, -117, 8, 8, gold, ink);
      c.restore();
      if (scare) rays(-35, -158, 0.67, -0.47);
      for (let i of [-1, 1]) e(20 * i, 1, 11, 5, "#ffa335", ink, 2);
      if (sleep) txt("Z", 45, -135, 22, paper, 900, ink);
    },
    0.05 * Math.sin(t * 2),
  );
}
export function seal(x, y, z, rot = 0) {
  step(
    x,
    y,
    z,
    () => {
      e(0, 28, 55, 12, "#40182070");
      box(-47, -4, 94, 33, 8, grad(23, "#ed5543", "#88222a", -4), "#461823", 3);
      box(-48, 13, 96, 7, 3, "#ffc344", "#9a441b", 1.4);
      box(-47, -11, 94, 19, 7, grad(9, "#ff9763", "#d32e29", -11), ink, 3);
      box(-34, -17, 68, 15, 5, "#ffdb62", "#973c20", 2.7);
      box(-28, -23, 56, 11, 4, "#bb5018", ink, 2.6);
      p(
        "M-26 -24Q-38 -34 -29 -60L-12 -49 Q0 -54 12 -49 L29 -60 Q38 -37 26 -24 Q0 -13 -26 -24Z",
        grad(-18, "#ffed86", "#e48716", -56),
        "#6c351b",
        3.3,
      );
      paw(0, -35, 1.12, "#ae4e16");
      e(-23, -41, 3, 7, "#fff7ac", null, 0, 0.25);
      box(-39, -7, 16, 4, 2, "#ffd6a2");
    },
    rot,
  );
}
