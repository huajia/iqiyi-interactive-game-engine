import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import * as terser from "terser";
import { compactRuntime } from "./modern-build.mjs";
import { readProject } from "./engine.mjs";

const { root, config } = readProject(
  fileURLToPath(new URL("../examples/lantern/project.json", import.meta.url)),
);
const src = path.join(root, "examples/lantern");
const dest = path.join(root, config.runtime);
const html = await fs.readFile(path.join(src, "index.html"), "utf8");
const entry = '<script type="module" src="./play.mjs"></script>';
if (!html.includes(entry)) throw Error("Missing Lantern module entry");
const { code, report } = await compactRuntime({
  esbuild,
  terser,
  root,
  entryPoint: path.join(src, "play.mjs"),
  targets: ["es2020"],
  profile: { id: "lantern", mode: "size", target: config.target },
});

const copies = new Map([
  ["courier.svg", path.join(src, "courier.svg")],
  ["botanist.svg", path.join(src, "botanist.svg")],
  ["Rigby2D-LICENSE.txt", path.join(root, "vendor/rigby2d-0.5.0/LICENSE-MIT")],
  ["LICENSE.txt", path.join(root, "LICENSE")],
]);
await fs.mkdir(dest, { recursive: true });
if ((await fs.realpath(dest)) !== dest) throw Error("Linked Lantern output");
const outputs = new Set([
  "index.html",
  "play.js",
  "play.mjs",
  ...copies.keys(),
]);
for (const file of await fs.readdir(dest, { withFileTypes: true })) {
  if (!file.isFile() || !outputs.has(file.name))
    throw Error("Unexpected file in Lantern output: " + file.name);
}
for (const [name, source] of copies)
  await fs.copyFile(source, path.join(dest, name));
await fs.writeFile(path.join(dest, "play.js"), code);
await fs.writeFile(
  path.join(dest, "index.html"),
  html.replace(entry, '<script defer src="./play.js"></script>'),
);
// Remove the previous Pages-only bundle when upgrading an existing checkout.
await fs.rm(path.join(dest, "play.mjs"), { force: true });
const reports = path.join(root, config.reports);
await fs.mkdir(reports, { recursive: true });
await fs.writeFile(
  path.join(reports, "build.json"),
  JSON.stringify(report, null, 2) + "\n",
);
