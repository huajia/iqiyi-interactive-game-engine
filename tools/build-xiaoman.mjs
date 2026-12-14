import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import * as terser from "terser";
import { compactRuntime } from "./modern-build.mjs";
import { readProject } from "./engine.mjs";

const { root, config } = readProject(
  fileURLToPath(new URL("../examples/xiaoman/project.json", import.meta.url)),
);
const src = path.join(root, "examples/xiaoman");
const dest = path.join(root, config.runtime);
const html = await fs.readFile(path.join(src, "index.html"), "utf8");
const entry = '<script type="module" src="./main.mjs"></script>';
if (!html.includes(entry)) throw Error("Missing Xiaoman module entry");
const { code, report } = await compactRuntime({
  esbuild,
  terser,
  root,
  entryPoint: path.join(src, "main.mjs"),
  targets: ["es2020"],
  profile: { id: "xiaoman", mode: "size", target: config.target },
});

await fs.mkdir(dest, { recursive: true });
if ((await fs.realpath(dest)) !== dest) throw Error("Linked Xiaoman output");
const outputs = new Set(["index.html", "main.js", "LICENSE.txt"]);
for (const file of await fs.readdir(dest, { withFileTypes: true })) {
  if (!file.isFile() || !outputs.has(file.name))
    throw Error("Unexpected file in Xiaoman output: " + file.name);
}
await fs.copyFile(path.join(root, "LICENSE"), path.join(dest, "LICENSE.txt"));
await fs.writeFile(path.join(dest, "main.js"), code);
await fs.writeFile(
  path.join(dest, "index.html"),
  html.replace(entry, '<script defer src="./main.js"></script>'),
);
const reports = path.join(root, config.reports);
await fs.mkdir(reports, { recursive: true });
await fs.writeFile(
  path.join(reports, "build.json"),
  JSON.stringify(report, null, 2) + "\n",
);
