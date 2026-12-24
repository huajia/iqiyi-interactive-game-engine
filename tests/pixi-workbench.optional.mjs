import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { crc32, deflateSync } from "node:zlib";
import { createRequire } from "node:module";
import { compactRuntime } from "../tools/modern-build.mjs";
import { auditRelease } from "../tools/release-audit.mjs";
import { pixiWorkbenchPlugin } from "../tools/pixi-workbench-build.mjs";
import { playwright } from "../tools/qa/dependencies.mjs";
const require = createRequire(import.meta.url);
const dependency = (name) => {
  try {
    return require(name);
  } catch {
    return require(path.resolve("work/build-deps/node_modules", name));
  }
};

test("Workbench renders graphics, text, sprites and particles without workers under strict CSP through the shared renderer", async () => {
  const root = fs.mkdtempSync(path.resolve("work/pixi-browser-")),
    runtime = path.join(root, "runtime");
  fs.mkdirSync(runtime);
  let browser, server;
  try {
    const frameHost = new URL("../src/frame-host.mjs", import.meta.url).href,
      adapter = new URL("../src/pixi-adapter.mjs", import.meta.url).href,
      registry = new URL("../src/plugin-registry.mjs", import.meta.url).href;
    const entry = path.join(root, "entry.mjs");
    fs.writeFileSync(
      entry,
      `import {WebGLRenderer,Container,Graphics,Text,Sprite,Texture,Particle,ParticleContainer,Assets,VERSION,Ticker} from 'pixi.js';
import {FrameHost} from ${JSON.stringify(frameHost)};import {pixiRendererPlugin} from ${JSON.stringify(adapter)};import {PluginRegistry} from ${JSON.stringify(registry)};
async function run(){
const renderer=new WebGLRenderer();await renderer.init({width:128,height:64,preferWebGLVersion:1,backgroundAlpha:1});document.body.append(renderer.canvas);
const stage=new Container();stage.addChild(new Graphics().rect(0,0,32,32).fill(0xff0000));
const label=new Text({text:'Pixi',style:{fontFamily:'sans-serif',fontSize:14,fill:0xffffff}});label.x=40;stage.addChild(label);
await Assets.init();const texture=await Assets.load('./dot.png');const sprite=new Sprite(texture);sprite.x=90;sprite.width=16;sprite.height=16;stage.addChild(sprite);
const particles=new ParticleContainer({texture:Texture.WHITE,dynamicProperties:{position:true,rotation:true,color:true}});particles.addParticle(new Particle({texture:Texture.WHITE,x:100,y:40,scaleX:3,scaleY:3,tint:0x00ff00}));stage.addChild(particles);
const plugins=new PluginRegistry();plugins.install(pixiRendererPlugin({renderer,stage,ownsRenderer:true}));let draws=0,paused=false;
const host=new FrameHost({policy:()=>({animated:!paused}),draw:()=>{plugins.get('renderer').draw();draws++;if(draws===1){const pixel=new Uint8Array(4),gl=renderer.gl;gl.readPixels(16,48,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);window.pixiResult={version:VERSION,pixel:[...pixel],spriteReady:texture.width===1,canvases:document.querySelectorAll('canvas').length,tickerStarted:Ticker.shared.started};}}});
window.pixiControl={pause(){paused=true;return draws},resume(){paused=false},read:()=>draws,dispose(){host.dispose();plugins.dispose();stage.destroy({children:true});Assets.unload('./dot.png');}};host.start();
}run().catch(error=>window.pixiFailure=String(error.stack));`,
    );
    const built = await compactRuntime({
      esbuild: dependency("esbuild"),
      terser: dependency("terser"),
      root,
      entryPoint: entry,
      targets: ["es2020"],
      plugins: [pixiWorkbenchPlugin()],
      profile: {
        target: "iqiyi",
        id: "pixi-workbench-check",
        fastPreview: true,
      },
    });
    fs.writeFileSync(path.join(runtime, "app.js"), built.code);
    fs.writeFileSync(
      path.join(runtime, "index.html"),
      '<!doctype html><html><head><meta charset="utf-8"><title>Renderer check</title></head><body><script src="app.js"></script></body></html>',
    );
    const chunk = (name, data) => {
      const type = Buffer.from(name),
        head = Buffer.alloc(4),
        tail = Buffer.alloc(4);
      head.writeUInt32BE(data.length);
      tail.writeUInt32BE(crc32(Buffer.concat([type, data])));
      return Buffer.concat([head, type, data, tail]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(1);
    ihdr.writeUInt32BE(1, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    fs.writeFileSync(
      path.join(runtime, "dot.png"),
      Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", ihdr),
        chunk("IDAT", deflateSync(Buffer.from([0, 255, 255, 255, 255]))),
        chunk("IEND", Buffer.alloc(0)),
      ]),
    );
    const audit = auditRelease(runtime);
    assert.equal(audit.passed, true, JSON.stringify(audit.issues));
    server = http.createServer((req, res) => {
      const name = req.url.split("?")[0].slice(1) || "index.html",
        file = path.join(runtime, name);
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'none'; object-src 'none'",
      );
      res.setHeader(
        "Content-Type",
        name.endsWith(".js")
          ? "text/javascript"
          : name.endsWith(".png")
            ? "image/png"
            : "text/html",
      );
      if (!fs.existsSync(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.end(fs.readFileSync(file));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    browser = await playwright().chromium.launch({
      headless: true,
      ...(process.env.QA_TEST_BROWSER_CHANNEL
        ? { channel: process.env.QA_TEST_BROWSER_CHANNEL }
        : {}),
      args: ["--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.cspViolations = [];
      window.workerAttempts = 0;
      document.addEventListener("securitypolicyviolation", (e) =>
        window.cspViolations.push(e.violatedDirective),
      );
      window.Worker = class {
        constructor() {
          window.workerAttempts++;
          throw Error("Unexpected worker");
        }
      };
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForFunction(() => window.pixiResult || window.pixiFailure);
    const observed = await page.evaluate(() => ({
      result: window.pixiResult,
      failure: window.pixiFailure,
      csp: window.cspViolations,
      workers: window.workerAttempts,
    }));
    assert.equal(observed.failure, undefined);
    assert.deepEqual(observed.result.pixel, [255, 0, 0, 255]);
    assert.equal(observed.result.version, "8.24.0");
    assert.equal(observed.result.spriteReady, true);
    assert.equal(observed.result.canvases, 1);
    assert.equal(observed.result.tickerStarted, false);
    assert.deepEqual(observed.csp, []);
    assert.equal(observed.workers, 0);
    assert.deepEqual(errors, []);
    const paused = await page.evaluate(() => window.pixiControl.pause());
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(() => window.pixiControl.read()), paused);
    await page.evaluate(() => window.pixiControl.resume());
    await page.waitForFunction((n) => window.pixiControl.read() > n, paused);
    await page.evaluate(() => window.pixiControl.dispose());
    const report = path.resolve("work/platform-upgrade-20261224");
    fs.mkdirSync(report, { recursive: true });
    fs.writeFileSync(
      path.join(report, "pixi-browser.json"),
      JSON.stringify(
        {
          passed: true,
          ...observed,
          pausedDraws: paused,
          bundleBytes: Buffer.byteLength(built.code),
          auditPassed: audit.passed,
          scope:
            "Desktop Chrome/WebGL1 strict CSP and actual pixel readback; native client remains unverified.",
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await browser?.close();
    if (server) await new Promise((resolve) => server.close(resolve));
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync("work"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
