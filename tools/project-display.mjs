import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const engine = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const marker = "<!--engine:display:";
const blocks = /<!--engine:display:(head|body)-->[\s\S]*?<!--\/engine:display:\1-->/g;
export function projectDisplay(config) {
  if (config.display === undefined) return null;
  const value = config.display;
  if (!value || !["landscape", "portrait", "auto"].includes(value.orientation))
    throw Error("display.orientation must be landscape, portrait or auto");
  const stage = value.stage ?? "main";
  if (typeof stage !== "string" || !/^(?:main|body|#[A-Za-z_][\w-]*)$/.test(stage))
    throw Error("display.stage must be main, body or a single #id");
  return { orientation: value.orientation, stage, native: config.target === "iqiyi" };
}

function markup(display) {
  const mod = process.env.ENGINE_ESBUILD_MODULE || require.resolve("esbuild", {
    paths: [engine, path.join(engine, "work/build-deps"), process.cwd()],
  });
  const code = require(mod).buildSync({
    stdin: {
      contents: 'import {startProjectDisplay} from "./src/project-display.mjs";startProjectDisplay(' + JSON.stringify(display) + ');',
      resolveDir: engine,
    },
    bundle: true, write: false, format: "iife", legalComments: "none", target: "es2021",
    minifySyntax: true, minifyWhitespace: true, charset: "utf8",
  }).outputFiles[0].text.trim();
  const { orientation, stage } = display;
  let head = "";
  if (orientation !== "auto") {
    head = '<meta name="screen-orientation" content="' + orientation + '">' +
      '<meta name="x5-orientation" content="' + orientation + '">';
  }
  if (orientation === "landscape") {
    head += "<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}" +
      stage + "{position:absolute;inset:0;width:100%;height:100%;box-sizing:border-box}</style>";
  }
  return {
    head: marker + "head-->" + head + "<!--/engine:display:head-->",
    body: marker + "body--><script>" + code + "</script><!--/engine:display:body-->",
  };
}

// Work only on the generated entry. Refreshing an incremental build must be idempotent.
export function displayHtml(html, display) {
  if (!display && !html.includes(marker)) return html;
  const clean = html.replace(blocks, "");
  if (clean.includes(marker)) throw Error("Damaged engine display block");
  if (!display) return clean;
  const h = clean.toLowerCase().lastIndexOf("</head>");
  const b = clean.toLowerCase().lastIndexOf("</body>");
  if (h < 0 || b <= h) throw Error("Display startup needs explicit </head> and </body>");
  const { head, body } = markup(display);
  return clean.slice(0,h) + head + clean.slice(h,b) + body + clean.slice(b);
}

export function installDisplay(runtime, display) {
  const file = path.join(runtime, "index.html");
  if (!fs.existsSync(file) && !display) return;
  if (fs.lstatSync(file).isSymbolicLink()) throw Error("Linked entry is not writable");
  const before = fs.readFileSync(file, "utf8");
  const after = displayHtml(before, display);
  if (before !== after) fs.writeFileSync(file, after);
}

export function checkDisplay(runtime, display) {
  const file = path.join(runtime, "index.html");
  if (!fs.existsSync(file) && !display) return;
  const html = fs.readFileSync(file, "utf8");
  if (displayHtml(html, display) !== html)
    throw Error("DISPLAY_STARTUP_MISMATCH: rebuild preview with the current display configuration");
}
