import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { qaDependency } from "./qa/dependencies.mjs";

export const pixiWorkbenchRevision = Object.freeze({
  version: "8.24.0",
  url: "https://static.iqiyi.com/lequ/pixi/8.24.0.js",
  guide: "https://play.iqiyi.com/pixi-824-guide-2a4010a2/index.html?v=2",
  sha256: "642e7ed76311ccc424fe991de81086b3c6785a518a9139bfb8d90b077acd74c1",
  licenseSha256:
    "2c27c725e2d48045002352e09d5233e1ad531c5166bcf35f5a9e7c151e30517c",
});
export const pixiWorkbenchDirectory = fileURLToPath(
  new URL("../vendor/pixi-workbench/", import.meta.url),
);
const names = [
  "Application",
  "Assets",
  "Container",
  "Graphics",
  "Matrix",
  "Particle",
  "ParticleContainer",
  "Point",
  "Rectangle",
  "RenderTexture",
  "Sprite",
  "Text",
  "TextStyle",
  "Texture",
  "Ticker",
  "VERSION",
  "WebGLRenderer",
  "createApplication",
];
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

export function readPixiWorkbench(directory = pixiWorkbenchDirectory) {
  const code = fs.readFileSync(path.join(directory, "pixi.js"));
  const license = fs.readFileSync(path.join(directory, "LICENSES.txt"));
  if (
    hash(code) !== pixiWorkbenchRevision.sha256 ||
    hash(license) !== pixiWorkbenchRevision.licenseSha256
  )
    throw Error("Pixi Workbench source or license hash mismatch");
  return code.toString("utf8");
}

export function pixiWorkbenchPageSource(directory = pixiWorkbenchDirectory) {
  const code = readPixiWorkbench(directory),
    parser = qaDependency("acorn");
  const ast = parser.parse(code, { ecmaVersion: "latest" }),
    edits = [];
  const workerNames = new Set([
    "WORKER_CODE",
    "WORKER_URL",
    "WorkerInstance",
    "WORKER_CODE2",
    "WORKER_URL2",
    "WorkerInstance2",
    "UUID",
    "MAX_WORKERS",
    "WorkerManagerClass",
    "WorkerManager",
  ]);
  const found = new Set();
  let revoke = 0,
    fallback = 0,
    config = 0,
    regexChanges = 0,
    replacements = 0;
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (
      node.type === "VariableDeclaration" &&
      node.declarations.some((d) => workerNames.has(d.id.name))
    ) {
      if (!node.declarations.every((d) => workerNames.has(d.id.name)))
        throw Error("Pixi Workbench worker declarations changed");
      node.declarations.forEach((d) => found.add(d.id.name));
      edits.push([node.start, node.end, ""]);
      return;
    }
    if (
      node.type === "ExpressionStatement" &&
      node.expression.type === "AssignmentExpression"
    ) {
      const left = node.expression.left;
      if (
        left.type === "MemberExpression" &&
        ["WorkerInstance", "WorkerInstance2"].includes(left.object.name) &&
        left.property.name === "revokeObjectURL"
      ) {
        edits.push([node.start, node.end, ""]);
        revoke++;
        return;
      }
    }
    if (
      node.type === "ConditionalExpression" &&
      code
        .slice(node.test.start, node.test.end)
        .includes("WorkerManager.isImageBitmapSupported()")
    ) {
      // Retain the upstream main-thread decoder exactly as written.
      edits.push([
        node.start,
        node.end,
        code.slice(node.alternate.start, node.alternate.end),
      ]);
      fallback++;
      return;
    }
    if (node.type === "Property" && node.key.name === "preferWorkers") {
      edits.push([node.value.start, node.value.end, "false"]);
      config++;
      return;
    }
    if (
      node.type === "CallExpression" &&
      node.callee?.property?.name === "replace" &&
      node.arguments[1]?.value === "\\$&"
    ) {
      const arg = node.arguments[1];
      edits.push([arg.start, arg.end, 'match=>"\\\\"+match']);
      replacements++;
    }
    if (node.regex) {
      const original = node.regex.pattern;
      let pattern = original;
      if (original.startsWith("[.*+?^$"))
        pattern = "(?![#%])" + original.replace("^$", "^#-%");
      else if (original.startsWith("^data:"))
        pattern = original
          .replaceAll("!#$%", "!#-%")
          .replace("([a-z0-9!$&", "((?:(?!#)[a-z0-9!#-%&")
          .replace("%\\s<>]*?)", "%\\s<>])*?)");
      else if (original.startsWith("^[0-9A-Za-z%:/?"))
        pattern = original.replace("\\$", "#-%");
      if (pattern !== original) {
        edits.push([
          node.start,
          node.end,
          "/" + pattern + "/" + node.regex.flags,
        ]);
        regexChanges++;
      }
    }
    for (const value of Object.values(node))
      if (value && typeof value === "object") visit(value);
  };
  visit(ast);
  if (
    found.size !== workerNames.size ||
    revoke !== 2 ||
    fallback !== 1 ||
    config !== 1 ||
    regexChanges !== 3 ||
    replacements !== 2
  )
    throw Error("Pixi Workbench page-decoder selection changed");
  let result = code;
  for (const [start, end, text] of edits.sort((a, b) => b[0] - a[0]))
    result = result.slice(0, start) + text + result.slice(end);
  return result;
}

// Rendering/static interpreters are upstream. The platform build removes only
// optional bitmap workers and selects their existing main-thread fallback.
export function pixiWorkbenchPlugin({
  directory = pixiWorkbenchDirectory,
  packageRoot,
} = {}) {
  if (packageRoot)
    throw Error(
      "Pixi 8.23 packageRoot is no longer supported; use the bundled Pixi 8.24.0 Workbench build",
    );
  return {
    name: "pixi-workbench-8.24.0",
    setup(build) {
      build.onResolve({ filter: /^pixi\.js(?:\/.*)?$/ }, (args) => {
        if (args.path !== "pixi.js")
          return {
            errors: [
              {
                text: "Pixi Workbench uses the pixi.js entry only; remove legacy unsafe-eval/subpath imports",
              },
            ],
          };
        return { path: "pixi.js", namespace: "pixi-workbench" };
      });
      build.onLoad({ filter: /.*/, namespace: "pixi-workbench" }, () => ({
        contents:
          pixiWorkbenchPageSource(directory) +
          "\n" +
          names
            .map(
              (name) => "export const " + name + "=WorkbenchPixi." + name + ";",
            )
            .join("\n") +
          "\nexport default WorkbenchPixi;\n",
        loader: "js",
        resolveDir: directory,
        watchFiles: [
          path.join(directory, "pixi.js"),
          path.join(directory, "LICENSES.txt"),
        ],
      }));
    },
  };
}
