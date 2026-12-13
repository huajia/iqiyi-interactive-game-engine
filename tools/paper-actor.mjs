import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { playwright } from "./qa/dependencies.mjs";
import {
  actorLayersSvg,
  paperActor,
  garmentOrder,
} from "../src/paper-actor.mjs";
const root = fileURLToPath(new URL("../", import.meta.url)),
  require = createRequire(import.meta.url);
export async function exportActor(dest, options = {}) {
  const out = path.resolve(dest);
  if (!out.toLowerCase().endsWith(".svg"))
    throw Error("Expected an output.svg file");
  if (
    await fs.lstat(out).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    })
  )
    throw Error("Choose a new SVG file");
  const actor = options.raster || options.svg ? null : paperActor(options);
  if (actor?.misses.length) throw Error("Unreachable wrist target");
  const source = options.raster
    ? ""
    : options.svg
      ? await fs.readFile(options.svg, "utf8")
      : actorLayersSvg(actor);
  const python = process.env.QA_PYTHON || "python";
  const parsed = spawnSync(
    python,
    options.raster
      ? ["-B", "-X", "utf8", "split_actor.py", path.resolve(options.raster)]
      : [
          "-B",
          "-X",
          "utf8",
          "-c",
          "from rig_vectors import read_layers; import json,sys; print(json.dumps(read_layers(sys.stdin.buffer.read())))",
        ],
    {
      input: source,
      encoding: "utf8",
      cwd: path.join(root, "tools/path-studio"),
      maxBuffer: 16 * 1024 * 1024,
    },
  );
  if (parsed.status !== 0) throw Error(parsed.error?.message || parsed.stderr);
  const vectors = JSON.parse(parsed.stdout);
  if (!options.svg && !options.raster)
    vectors.order = garmentOrder(vectors.layers);
  const esbuild = require(
    require.resolve("esbuild", {
      paths: [root, path.join(root, "work/build-deps")],
    }),
  );
  const built = await esbuild.build({
    stdin: {
      resolveDir: root,
      contents:
        'export {autoRigSvg} from "./tools/path-studio/autorig-svg.mjs";export {bindRiggedSvg} from "./src/rigby-svg.mjs";export {boundSvg} from "./tools/path-studio/bound-svg.mjs" ',
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "art",
  });
  const chrome = playwright().chromium;
  let channel = process.env.QA_TEST_BROWSER_CHANNEL;
  if (
    !channel &&
    process.platform === "win32" &&
    !(await fs.stat(chrome.executablePath()).catch(() => null))
  )
    channel = "chrome";
  const browser = await chrome.launch({ headless: true, channel });
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url === "http://localhost/")
        return route.fulfill({
          contentType: "text/html",
          body: "<!DOCTYPE html>",
        });
      if (url === "http://localhost/rig-vectors")
        return route.fulfill({ json: vectors });
      return route.abort();
    });
    await page.goto("http://localhost/");
    await page.addScriptTag({ content: built.outputFiles[0].text });
    const result = await page.evaluate(
      async ({ source }) => {
        const rig = await art.autoRigSvg(
          new File([source], "actor.svg", { type: "image/svg+xml" }),
          { archive: false },
        );
        const svg = art.boundSvg(rig),
          vectors = rig.vectors;
        const model = art.bindRiggedSvg(svg);
        const png = (w, h, draw) => {
          const c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          const ctx = c.getContext("2d");
          draw(ctx);
          const data = ctx.getImageData(0, 0, w, h).data;
          if (!data.some((x, i) => i % 4 === 3 && x))
            throw Error("Blank drawing");
          return c.toDataURL().split(",")[1];
        };
        function render(ctx) {
          const k = Math.min(2, 1600 / Math.max(vectors.width, vectors.height));
          ctx.scale(k, k);
          for (const part of model.art.parts) {
            ctx.fillStyle = part.fill;
            ctx.fill(part.path, part.rule);
          }
        }
        const k = Math.min(2, 1600 / Math.max(vectors.width, vectors.height));
        const preview = () =>
          png(
            Math.ceil(k * vectors.width),
            Math.ceil(k * vectors.height),
            render,
          );
        const images = { "actor.png": preview() };
        const clip = model.clips[0];
        if (clip) {
          model.sample(clip.name, clip.duration / 4);
          images["test-pose.png"] = preview();
          if (images["test-pose.png"] === images["actor.png"])
            throw Error("Inspection clip did not move");
        }
        model.sample(null, 0);
        if (preview() !== images["actor.png"])
          throw Error("Bind pose did not reset");
        return {
          svg,
          bones: rig.report.bones.length,
          layers: vectors.layers.length,
          ik: rig.report.ik,
          warnings: rig.report.warnings,
          clips: model.clips,
        };
      },
      { source },
    );
    await fs.mkdir(path.dirname(out), { recursive: true });
    const { svg, ...report } = result;
    await fs.writeFile(out, svg, { flag: "wx" });
    return { out, ...report, inferred: vectors.inferred };
  } finally {
    await browser.close();
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [dest, config, ...extra] = process.argv.slice(2);
  if (!dest || extra.length)
    throw Error(
      "Usage: node tools/paper-actor.mjs OUT.svg [actor.json | layers.svg | picture.png]",
    );
  const options = !config
    ? {}
    : /\.(png|webp|jpe?g)$/i.test(config)
      ? { raster: config }
      : config.toLowerCase().endsWith(".svg")
        ? { svg: config }
        : JSON.parse(await fs.readFile(config, "utf8"));
  console.log(JSON.stringify(await exportActor(dest, options), null, 2));
}
