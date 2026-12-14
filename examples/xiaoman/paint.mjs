export const cv = document.querySelector("canvas"),
  c = cv.getContext("2d", { alpha: false }),
  ink = "#542b22",
  paper = "#fff2cf",
  gold = "#ffcf72";
c.lineJoin = c.lineCap = "round";
export const step = (x, y, scale, fun, r = 0) => {
  c.save();
  c.translate(x, y);
  c.rotate(r);
  c.scale(scale, scale);
  fun();
  c.restore();
};
export function grad(y, a, b, z = 0) {
  let g = c.createLinearGradient(0, z, 0, y);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}
export function style(f, s, l) {
  if (f) {
    c.fillStyle = f;
    c.fill();
  }
  if (s) {
    c.lineWidth = l || 2;
    c.strokeStyle = s;
    c.stroke();
  }
}
export function box(x, y, w, h, r, f, s, l) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(w / 2, h / 2, r));
  style(f, s, l);
}
export function e(x, y, w, h, f, s, l, a = 0) {
  c.beginPath();
  c.ellipse(x, y, w, h, a, 0, Math.PI * 2);
  style(f, s, l);
}
export function p(a, f, s, l) {
  const q = new Path2D(a);
  if (f) {
    c.fillStyle = f;
    c.fill(q);
  }
  if (s) {
    c.strokeStyle = s;
    c.lineWidth = l || 2;
    c.stroke(q);
  }
}
export function txt(
  t,
  x,
  y,
  sz,
  color = ink,
  w = 800,
  outline = "",
  max = 382,
) {
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = w + " " + sz + 'px "Microsoft YaHei", "PingFang SC",sans-serif';
  if (outline) {
    c.strokeStyle = outline;
    c.lineWidth = sz * 0.23;
    c.strokeText(t, x, y, max);
  }
  c.fillStyle = color;
  c.fillText(t, x, y, max);
}
export function glow(x, y, r, clr) {
  let g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, clr);
  g.addColorStop(1, "#ffe28a00");
  e(x, y, r, r, g);
}
export function star(x, y, s, col) {
  step(x, y, s, () =>
    p("M0 -10 Q1 -1 8 0Q1 1 0 10Q-1 1 -8 0Q-1 -1 0 -10", col),
  );
}
function lamp(x, y, s, t) {
  step(
    x,
    y,
    s,
    () => {
      box(-2, -200, 4, 223, 1, "#502727");
      glow(0, 12, 91, "#ffb53491");
      for (let j = -1; j <= 1; j++)
        box(j * 4, 32, 3, j ? 27 : 36, 2, "#eb5940");
      e(0, 0, 26, 34, grad(31, "#eb4220", "#ffc850", -24), "#7d3428", 3);
      for (let w of [11, 20]) e(0, 0, w, 34, null, "#b7362980", 1.6);
      for (let y of [-35, 28]) box(-14, y, 28, 7, 3, "#763a24", gold, 1.6);
      e(0, 37, 4, 4, gold);
      glow(0, 3, 34, "#ffcf5580");
      p("M-8 -9Q0 -13 8 -9L8 8L0 13L-8 8Z", "#ffdf7d95");
      e(-17, -9, 3, 8, "#ffdf88");
    },
    Math.sin(t * 1.75 + x) * 0.045,
  );
}
function roof(x, y, s) {
  step(x, y, s, () => {
    box(-50, -15, 100, 86, 2, "#225264");
    for (let a = -36; a < 45; a += 16)
      box(a, -5, 8, 22, 2, a % 3 ? "#f9bb6490" : "#222e49");
    p(
      "M-83 -22Q-50 -9 0 -60 Q53 -10 83 -21L52 -4L-52 -4Z",
      "#142f47",
      "#446175",
      3,
    );
    p("M-78 -20 Q0 -7 78 -19", null, "#122a39", 4);
    box(-2, -70, 4, 21, 2, "#132d41");
  });
}
export function sky(h, t) {
  const base = h * 0.5;
  c.fillStyle = grad(base, "#112442", "#4aafaf", 48);
  c.fillRect(0, 0, 390, h);
  glow(284, base * 0.52, 126, "#ffedb55a");
  e(284, base * 0.52, 40, 40, "#fff3c7");
  e(300, base * 0.49, 9, 5, "#f8dba44e");
  for (let j = 0; j < 35; j++)
    star(
      (j * 53.35) % 390,
      65 + ((j * 139.4) % (base - 100)),
      0.1 + 0.23 * (Math.sin(t * 2 + j) * 0.35 + 0.65),
      "#fff4b4",
    );
  for (let j = 0; j < 3; j++) {
    let u = 20 + 105 * j + Math.sin(t * 0.19 + j) * 16,
      v = base * 0.57 + (j === 1 ? 27 : 4);
    box(u - 15, v, 98, 6, 3, "#d4f1db4a");
    box(u + 15, v - 5, 44, 6, 4, "#d4f1db4a");
  }
  step(0, base, 1, () => {
    p(
      "M0 -82 Q17 -166 54 -121 L93 -177 L229 -65 Q318 -166 390 -141 V0H0Z",
      "#286077",
    );
    roof(62, -70, 0.7);
    roof(344, -66, 0.61);
    roof(376, -40, 0.8);
    for (let i = 0; i < 2; i++)
      step(i ? 390 : 0, 0, 1, () => {
        if (i) c.scale(-1, 1);
        for (let j = 0; j < 23; j++) {
          let px = (j * 17) % 123,
            py = -15 - ((j * 11) % 56);
          e(px, py, 13, 24, "#123c46", "#1b4d49", 1, j * 0.6);
        }
        box(0, -40, 390, 45, 2, "#522e30");
        box(0, -42, 390, 7, 2, "#c5703d");
        box(4, -40, 15, 38, 1, "#753a2d");
      });
  });
  for (let x of [0, 369]) {
    box(x, 0, 21, base, 0, grad(base, "#301b27", "#984633"));
    box(x + 3, 0, 4, base, 0, "#d892462b");
    box(x - 2, base - 33, 25, 31, 3, "#382635", ink);
    box(x - 3, base - 33, 27, 6, 2, "#ed9560");
  }
  box(0, 0, 390, 39, 0, "#49232c");
  for (let x = 0; x < 410; x += 24)
    box(x - 8, 0, 21, 39, 6, "#422032", "#2f1d2a");
  box(0, 16, 390, 32, 0, "#773528", "#43202c", 2);
  box(0, 42, 390, 4, 0, "#c5783d");
  p("M0 47 Q118 86 199 52 Q296 86 390 47", null, "#69302c", 3);
  lamp(37, 141, 0.85, t);
  lamp(352, 141, 0.85, t);
}
export function table(h) {
  let y = h * 0.5;
  box(0, y, 390, h - y, 0, grad(h, "#d68647", "#7a3c27", y));
  box(0, y - 8, 390, 16, 3, "#fbb95f", ink, 3);
  box(0, y - 4, 390, 5, 1, "#ffda89");
  for (let i = 1; i <= 5; i++) {
    let b = y + (i * (h - y)) / 5;
    box(0, b, 390, 3, 0, "#5a272396");
    box(0, b + 3, 390, 2, 0, "#ffb05868");
  }
  for (let i = 0; i < 45; i++) {
    let a = ((i * 77) % 400) - 10,
      b = y + 16 + ((i * 97) % (h - y));
    e(a, b, 11 + (i % 6) * 8, 1.5 + (i % 2), null, "#79382248", 1.35);
  }
}
export function leg(x, y, z, r = 0) {
  step(
    x,
    y,
    z,
    () => {
      p(
        "M10 -10 L23 -27 C20 -39 32 -40 34 -32 C43 -36 49 -24 36 -21 L22 -3Z",
        "#fff5da",
        ink,
        2.8,
      );
      p(
        "M-26 29 Q-51 9 -25 -10 Q-13 -20 13 -19 Q28 -17 26 0 Q17 23 -4 30 Q-17 35 -26 29Z",
        grad(26, "#ffb841", "#be4617", -14),
        ink,
        3.5,
      );
      e(-14, 0, 12, 5, "#ffe685", null, 0, -0.43);
      p("M-26 19Q-11 28 8 13", null, "#8e301b85", 4);
      for (let [a, b] of [
        [6, -7],
        [-19, 11],
        [-3, 6],
      ])
        e(a, b, 2, 2, "#ac471e");
    },
    r,
  );
}
export function moon(x, y, z) {
  step(x, y, z, () => {
    p("M9 -30 A30 30 0 1 0 29 12 Q-12 19 9 -30Z", "#ffca38", "#904624", 3);
    star(22, -19, 1.3, "#ffec71");
    star(10, -7, 0.68, "#fff0a5");
    p("M-19 -13Q-25 6 -11 15", null, "#fff18b", 3);
  });
}
export function paw(x, y, z, col) {
  step(x, y, z, () => {
    e(0, 4, 9, 6, col);
    for (let j = -1; j <= 1; j++) e(j * 8, -6 + Math.abs(j) * 3, 3.3, 4.4, col);
  });
}
export function icon(type, x, y, z) {
  step(x, y, z, () => {
    if (type === "leg") return leg(0, 3, 0.92);
    if (type === "moon") return moon(0, 0, 1);
    if (type === "bell") {
      p(
        "M-6 -23Q0 -36 6 -23 M-26 15Q-18 4 -18 -8Q-17 -25 0 -25Q17 -25 18 -8Q18 4 26 15Z",
        "#ffb737",
        ink,
        3,
      );
      e(0, 19, 6, 6, "#db6e22", ink);
      box(-27, 10, 54, 9, 4, "#ffdf6d", ink);
      e(-8, -10, 3, 7, paper);
    } else if (type === "note" || type === "sign") {
      let sign = type === "sign";
      if (sign) p("M-25 -8L0 -31L25 -8", null, ink, 3);
      box(
        sign ? -34 : -22,
        sign ? -13 : -30,
        sign ? 68 : 44,
        sign ? 37 : 57,
        5,
        sign ? "#945028" : paper,
        ink,
        3,
      );
      if (sign) txt("闭关", 0, 5, 21, "#ffe9ac");
      else {
        for (let i = 0; i < 3; i++) box(-14, -19 + 10 * i, 28, 3, 1, "#945d43");
        e(7, 13, 10, 10, "#d84b31");
        paw(7, 13, 0.56, paper);
      }
    } else if (type === "pillow") {
      p(
        "M-30 -16 Q-39 -31 -21 -24 Q0 -19 21 -24 Q42 -30 30 -13 L30 16 Q39 29 22 23Q0 20 -22 23 Q-43 31 -30 13Z",
        "#fff5dd",
        ink,
        3,
      );
      paw(0, 0, 1.25, "#e08a40");
    } else if (type === "bowl") {
      e(0, -5, 31, 11, "#fff3c4", ink);
      p("M-31 -5 Q-26 30 0 24Q26 30 31 -5 Q0 8 -31 -5Z", "#a9e4e1", ink, 3);
      paw(0, 12, 0.68, "#448aa9");
      p("M-6 -17Q-12 -27 -3 -34 M7 -17Q0 -24 9 -31", null, paper, 3);
    } else {
      e(0, 0, 30, 30, "#fff0c5", ink, 3);
      paw(0, 0, 1.8, type === "cat" ? "#d67a28" : "#75518a");
    }
  });
}
