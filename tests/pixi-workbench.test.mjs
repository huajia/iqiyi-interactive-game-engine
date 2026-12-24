import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import {
  pixiWorkbenchPlugin,
  pixiWorkbenchDirectory,
  readPixiWorkbench,
  pixiWorkbenchPageSource,
} from "../tools/pixi-workbench-build.mjs";
import {
  findDynamicExecution,
  findUnsupportedWorkers,
} from "../tools/dynamic-execution-check.mjs";
import { qaDependency } from "../tools/qa/dependencies.mjs";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const dependency = (name) => {
  try {
    return require(name);
  } catch {
    return require(path.resolve("work/build-deps/node_modules", name));
  }
};

test("page build preserves upstream escaping and URL classification across punctuation and Unicode", () => {
  const parse = (source) =>
    qaDependency("acorn").parse(source, { ecmaVersion: "latest" });
  const collect = (ast, test) => {
    const result = [];
    const walk = (node) => {
      if (!node || typeof node !== "object") return;
      if (test(node)) result.push(node);
      if (Array.isArray(node)) node.forEach(walk);
      else
        for (const value of Object.values(node))
          if (value && typeof value === "object") walk(value);
    };
    walk(ast);
    return result;
  };
  const original = readPixiWorkbench(),
    page = pixiWorkbenchPageSource();
  const asts = [parse(original), parse(page)];
  const escapeFunctions = asts.map((ast, i) => {
    const n = collect(
      ast,
      (n) => n.type === "FunctionDeclaration" && n.id.name === "escapeRegExp",
    )[0];
    return vm.runInNewContext(
      "(" + [original, page][i].slice(n.start, n.end) + ")",
    );
  });
  const samples = [
    "",
    "a.b[0](x)+?^{}|",
    "中文 字体",
    "line\nnext",
    'quote"back\\slash',
    ...Array.from({ length: 128 }, (_, i) => String.fromCharCode(i)),
  ];
  for (const s of samples)
    assert.equal(
      escapeFunctions[1](s),
      escapeFunctions[0](s),
      JSON.stringify(s),
    );
  const patterns = asts.map((ast) =>
    collect(
      ast,
      (n) =>
        n.regex &&
        (n.regex.pattern.startsWith("^data:") ||
          n.regex.pattern.startsWith("^[0-9AZa-z") ||
          n.regex.pattern.startsWith("^[0-9A-Za-z")),
    ).map((n) => new RegExp(n.regex.pattern, n.regex.flags)),
  );
  assert.equal(patterns[0].length, 2);
  assert.equal(patterns[1].length, 2);
  for (const ch of samples)
    for (const s of [
      ch,
      "data:image/png;name=" + ch + "," + ch,
      "data:text/plain," + ch,
      "https://example.test/" + ch,
    ])
      for (let i = 0; i < 2; i++)
        assert.equal(patterns[1][i].test(s), patterns[0][i].test(s), s);
});

test("official Pixi 8.24 source and licenses are pinned; platform selection removes optional workers", () => {
  const original = readPixiWorkbench(),
    page = pixiWorkbenchPageSource();
  assert.match(original, /PixiJS v8\.24\.0/);
  assert.equal(findUnsupportedWorkers(original).length, 2);
  assert.deepEqual(findDynamicExecution(page), []);
  assert.deepEqual(findUnsupportedWorkers(page), []);
  assert.match(page, /src=await loadImageBitmap\(url,asset\)/);
  assert.throws(
    () => pixiWorkbenchPlugin({ packageRoot: "." }),
    /no longer supported/,
  );
  const root = fs.mkdtempSync(path.resolve("work/pixi-integrity-"));
  try {
    for (const name of ["pixi.js", "LICENSES.txt"])
      fs.copyFileSync(
        path.join(pixiWorkbenchDirectory, name),
        path.join(root, name),
      );
    fs.appendFileSync(path.join(root, "pixi.js"), " ");
    assert.throws(() => readPixiWorkbench(root), /hash mismatch/);
    fs.copyFileSync(
      path.join(pixiWorkbenchDirectory, "pixi.js"),
      path.join(root, "pixi.js"),
    );
    fs.appendFileSync(path.join(root, "LICENSES.txt"), " ");
    assert.throws(() => readPixiWorkbench(root), /hash mismatch/);
  } finally {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync("work"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("ESM builds use the official Workbench classes and reject legacy initialization imports", async () => {
  const esbuild = dependency("esbuild");
  const options = {
    stdin: {
      contents:
        "import {WebGLRenderer,Graphics,ParticleContainer,VERSION} from 'pixi.js';globalThis.pixiFixture={WebGLRenderer,Graphics,ParticleContainer,VERSION};",
      resolveDir: path.resolve("."),
    },
    bundle: true,
    write: false,
    format: "iife",
    minify: true,
    plugins: [pixiWorkbenchPlugin()],
    logLevel: "silent",
  };
  const result = await esbuild.build(options),
    code = result.outputFiles[0].text;
  assert.deepEqual(findDynamicExecution(code), []);
  assert.deepEqual(findUnsupportedWorkers(code), []);
  await assert.rejects(
    esbuild.build({
      ...options,
      stdin: { ...options.stdin, contents: "import 'pixi.js/unsafe-eval';" },
    }),
    /remove legacy/,
  );
});
