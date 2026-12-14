import { c, p, e, step, star, grad, ink, paper, gold } from "./paint.mjs";

function heart(x, y, s, angle) {
  step(
    x,
    y,
    s,
    () => {
      p(
        "M0 15C-29 -2 -13 -21 0 -10C13 -21 29 -2 0 15Z",
        "#ff5b70",
        "#872b37",
        5,
      );
      p(
        "M0 15C-29 -2 -13 -21 0 -10C13 -21 29 -2 0 15Z",
        "#ff5b70",
        "#ffe2b0",
        2.2,
      );
      e(-7, -6, 4, 2, "#fffbd9", 0, 0, -0.62);
    },
    angle,
  );
}
function drop(x, y, s, angle) {
  step(
    x,
    y,
    s,
    () => {
      p("M0 -20Q-19 3 -8 11Q2 19 10 9Q17 2 0 -20Z", "#63d9fa", "#245574", 3);
      e(-4, 4, 3, 5, "#fff");
    },
    angle,
  );
}
function steam(x, y, s) {
  step(
    x,
    y,
    s,
    () => {
      p(
        "M-21 14Q-5 5 -8 0C-20 -4 -9 -17 -2 -13C3 -25 21 -17 16 -7C30 0 15 15 7 8Q3 14 -21 14Z",
        "#fffae3",
        "#804231",
        2.3,
      );
    },
    -0.18,
  );
}
function angry(x, y, s, r) {
  step(
    x,
    y,
    s,
    () => {
      for (let i = 0; i < 4; i++)
        step(
          0,
          0,
          1,
          () => {
            p("M-3 -16Q-2 -1 -16 -3", null, ink, 9);
            p("M-3 -16Q-2 -1 -16 -3", null, "#fff5ce", 6);
            p("M-3 -16Q-2 -1 -16 -3", null, "#e73520", 3.7);
          },
          (i * Math.PI) / 2,
        );
    },
    r,
  );
}
export function rays(x, y, s, angle, color = gold) {
  step(
    x,
    y,
    s,
    () => {
      for (let i = -1; i <= 1; i++)
        step(
          0,
          0,
          1,
          () => p("M-1 -8L-5 -30 Q-1 -37 5 -30L2 -8Z", color, ink, 2.2),
          i * 0.58,
        );
    },
    angle,
  );
}
const sweet = new Set(["stars", "bliss", "cuddle", "pounce"]);
const fear = new Set(["guard", "hide", "alarm"]);
const laugh = new Set(["bliss", "cuddle", "sigh"]);
const white = "#fffdf0",
  dark = "#412132";
export function eye(side, f, t, rx, blink) {
  const d = side,
    w = rx.weight || 0;
  if (!f) return false;
  if (f === "wail") {
    p("M16 -8L47 4L18 7", null, dark, 5.7);
    p(
      "M24 7Q34 9 43 5Q46 22 62 36 Q52 49 36 55Q30 24 24 7Z",
      "#79dcfd",
      "#346683",
      2.2,
    );
    p("M31 12Q35 27 42 40", null, white, 3.5);
    p("M16 -28Q26 -16 48 -18", null, ink, 4);
  } else if (f === "stars" || f === "pounce") {
    e(35, -1, 19.5, 22, dark, ink, 2);
    e(35, 1, 15.6, 17.7, grad(20, "#fe9840", "#6e311f", -13));
    step(
      34,
      -2,
      1,
      () =>
        p(
          "M0 -17L5 -6L16 -5L8 3L10 15L0 9L-10 15L-8 3L-16 -5L-5 -6Z",
          "#ffe956",
          white,
          1.8,
        ),
      -0.24 + Math.sin(t * 6) * 0.18,
    );
    e(46, -14, 4.5, 4.5, white);
    e(41, 9, 2.8, 2.8, white);
    p("M20 -29Q26 -36 43 -31", null, ink, 4);
  } else if (f === "fume") {
    p("M14 -3Q16 12 34 14C49 14 58 1 51 -19Z", white, ink, 3.2);
    e(31 + d * 4, 0, 6, 9, dark);
    p("M12 -2L53 -21", null, ink, 6);
    e(62, 21, 21, 13, "#fe784e");
    p("M53 20L57 15M61 21L65 15M68 22L72 17", null, "#cc4726", 2);
  } else if (fear.has(f)) {
    const wide = f === "hide" ? 19 : 23;
    e(35, -1, wide, wide + 1, white, ink, 3.3);
    const x = 35 + d * (rx.look || 0) * 8,
      y = 3 + Math.sin(t * 13) * 1.25;
    e(x, y, f === "hide" ? 6.8 : 5.6, 8.5, dark);
    e(x - 1, y - 3, 2, 2, white);
    p("M14 -36Q22 -27 46 -29", null, ink, 4.2);
    p("M52 19L58 22 M48 25L53 28", null, "#d6614e", 2);
  } else if (f === "gloat") {
    p("M18 -6Q36 23 53 -14Q36 -2 18 -6Z", white, ink, 3);
    p("M20 -5L52 -13", null, ink, 4);
    e(32, -4, 4, 6, dark);
    p("M17 -17L43 -27", null, ink, 4);
  } else if (f === "hush") {
    if (side < 0) p("M15 5Q29 -15 49 1", null, ink, 5.4);
    else {
      e(33, -1, 14, 19, dark);
      e(28, -9, 6, 6, white);
      e(36, 5, 3, 3, white);
    }
    p("M18 -23Q30 -31 43 -24", null, ink, 3.5);
  } else if (laugh.has(f)) {
    p(
      f === "sigh" ? "M18 -1 Q35 12 53 -6" : "M16 4 Q34 -23 53 1",
      null,
      ink,
      5.5,
    );
    p("M21 -25Q32 -31 46 -26", null, ink, 3.6);
    if (f !== "sigh")
      p("M46 17L51 11M51 21L58 13M60 21L65 15", null, "#d94c3f", 2.3);
  } else if (f === "watch") {
    if ((d === -1 && w < 0.18) || blink) p("M18 1Q33 13 49 -1", null, ink, 5);
    else {
      e(35, -1, 16, 17, white, ink, 3);
      e(35 + d * (rx.look || 0) * 9, 4, 8, 11, dark);
      e(33 + d * (rx.look || 0) * 9, 0, 3, 3, white);
    }
    p("M20 -21Q30 -29 42 -22", null, ink, 3.4);
  } else return false;
  return true;
}
export function mouth(f, t) {
  if (sweet.has(f) || f === "wail" || f === "guard" || f === "alarm") {
    const yell = f === "wail" || f === "alarm";
    const w = yell ? 27 : f === "guard" ? 11 : f === "cuddle" ? 11 : 20;
    const h = yell ? 20 : f === "guard" ? 11 : f === "cuddle" ? 9 : 14;
    step(0, 34, 1, () => {
      c.scale(w / 20, h / 15);
      const path =
        yell || f === "guard"
          ? "M-21 7C-21 -22 20 -22 21 7C21 17 14 12 0 13C-14 13 -21 17 -21 7Z"
          : "M-20 -11Q0 -6 20 -11C17 26 -17 26 -20 -11Z";
      p(path, "#752437", ink, 2.7);
      c.clip(new Path2D(path));
      e(0, 16, 17, 13, "#ff8591");
      if (!yell && f !== "guard")
        p("M-15 -10L-10 -2L-5 -9M15 -10L10 -2L5 -9", white);
    });
  } else if (f === "fume") {
    for (const i of [-1, 1])
      step(0, 0, 1, () => {
        c.scale(i, 1);
        p("M30 17Q55 31 31 40", null, "#c4763e", 3);
      });
    p("M-18 32L-10 26L0 32L10 26L18 32", null, ink, 4);
  } else if (f === "hide")
    p("M-20 34L-14 27L-8 32L0 26L8 32L14 27L20 34", null, ink, 3.5);
  else if (f === "hush" || f === "sigh") {
    e(0, 31, 6, 7 + Math.sin(t * 8), ink);
    e(0, 35, 3, 2, "#ff867c");
  } else if (f === "gloat") {
    p("M-21 25Q5 38 26 18C25 41 -9 54 -21 25Z", white, ink, 3);
    p("M-9 31L-5 39M11 29L14 37", null, "#b8733f", 1.7);
  } else return false;
  return true;
}
export function accents(f, t, rx) {
  const s = 1 + 0.15 * Math.sin(t * 7),
    sway = Math.sin(t * 5);
  if (f === "guard" || f === "hide" || f === "alarm") {
    drop(107, -22 + 7 * sway, 1.06, 0.2);
    drop(127, -2 - 5 * sway, 0.62, 0.5);
    rays(-91, -57, 1.02 + rx.burst * 0.23, -1.17, "#ffda50");
  } else if (f === "fume") {
    angry(76, -55, 1.2 + 0.09 * sway, -0.24);
    steam(116, 6 + 7 * sway, s);
    step(-118, 14, 1, () => {
      c.scale(-1, 1);
      steam(0, 0, 1.15 - 0.14 * sway);
    });
  } else if (f === "stars" || f === "bliss") {
    heart(-106, -27 + sway * 8, s, -0.35);
    heart(108, -8 - sway * 9, 1.12 - 0.13 * sway, 0.42);
    for (const i of [-1, 1]) {
      star(i * 121, 30 + sway * 6, s * 1.25, gold);
      star(i * 99, 52 - sway * 6, 0.75, "#fff6c5");
    }
  } else if (f === "wail") {
    for (const i of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const u = ((rx.age || 0) * 2.7 + j / 3) % 1;
        drop(
          i * (68 + 68 * u),
          28 - 44 * Math.sin(u * Math.PI) + 17 * u,
          0.6 * (1 - u) + 0.3,
          -i * 1.26,
        );
      }
  } else if (f === "sigh" && rx.relief > 0.01)
    steam(
      31 + 115 * Math.min(1, rx.relief / 1.28),
      46 - 23 * rx.relief,
      rx.relief * 1.25,
    );
  else if (f === "gloat") {
    star(35, 25, 1.48 * s, "#fff");
    star(101, -14, 1.66 * s, gold);
  } else if (f === "cuddle") heart(-105, -11 + sway * 9, s, -0.34);
}
