import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
const root = fileURLToPath(new URL("../", import.meta.url)),
  src = path.join(root, "examples/lantern"),
  dest = path.join(root, "dist/lantern");
await fs.mkdir(dest, { recursive: true });
for (const name of ["index.html", "courier.svg", "botanist.svg"])
  await fs.copyFile(path.join(src, name), path.join(dest, name));
await build({
  entryPoints: [path.join(src, "play.mjs")],
  bundle: true,
  format: "esm",
  target: "es2022",
  minify: true,
  outfile: path.join(dest, "play.mjs"),
  legalComments: "inline",
});
await fs.copyFile(
  path.join(root, "vendor/rigby2d-0.5.0/LICENSE-MIT"),
  path.join(dest, "Rigby2D-LICENSE.txt"),
);
await fs.copyFile(path.join(root, "LICENSE"), path.join(dest, "LICENSE.txt"));
