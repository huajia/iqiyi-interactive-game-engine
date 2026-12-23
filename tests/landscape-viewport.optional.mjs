import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import { playwright } from "../tools/qa/dependencies.mjs";

test("browser: one playfield transform keeps real clicks and drag aligned across native resize", async () => {
  const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}main{position:absolute;inset:0;width:100%;height:100%}canvas{width:100%;height:100%;touch-action:none;display:block}</style><main><canvas></canvas></main><script type="module">
 import {createLandscapeViewport} from '/landscape-viewport.mjs';
 import {hostMenuLayout} from '/host-menu-layout.mjs';
 const main=document.querySelector('main'),canvas=document.querySelector('canvas');
 const controller=createLandscapeViewport({main,surface:canvas,landscape:true});
 const fixture=window.fixture={clicks:0,drag:null,controller};
 controller.connect({hasBridge:()=>true,call:()=>new Promise(resolve=>fixture.resolve=resolve)});
 function resize(){const v=controller.resize();canvas.width=v.width;canvas.height=v.height;const c=canvas.getContext('2d');c.fillStyle='#226650';c.fillRect(0,0,v.width,v.height);c.fillStyle='#ffe499';c.fillRect(500,80,70,50);}
 addEventListener('resize',resize);resize();let start;
 canvas.addEventListener('pointerdown',e=>{start={x:e.clientX,y:e.clientY};const p=controller.point(e.clientX,e.clientY);if(p.x>=500&&p.x<=570&&p.y>=80&&p.y<=130)fixture.clicks++;});
 canvas.addEventListener('pointermove',e=>{if(e.buttons&&start)fixture.drag=controller.vector(e.clientX-start.x,e.clientY-start.y);});
 fixture.read=()=>({...controller.view(),clicks:fixture.clicks,drag:fixture.drag,safe:hostMenuLayout(controller.view().width,controller.view().height,{turn:controller.view().turn})});
 fixture.ready=true;
 </script>`;
  const server = http.createServer((req, res) => {
    if (req.url === "/") {
      res.setHeader("Content-Type", "text/html");
      res.end(html);
      return;
    }
    const file = {
      "/landscape-viewport.mjs": "landscape-viewport.mjs",
      "/host-menu-layout.mjs": "host-menu-layout.mjs",
    }[req.url];
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Content-Type", "text/javascript");
    res.end(fs.readFileSync(new URL("../src/" + file, import.meta.url)));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let browser;
  try {
    browser = await playwright().chromium.launch({
      channel: process.env.QA_BROWSER_CHANNEL || undefined,
      headless: true,
    });
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await page.waitForFunction(() => window.fixture?.ready && fixture.resolve);
    await page.touchscreen.tap(285, 535);
    assert.equal(await page.evaluate(() => fixture.clicks), 1);
    await page.evaluate(() => fixture.resolve({ orientation: "landscape" }));
    await page.waitForFunction(() => fixture.read().native === "landscape");
    assert.equal(await page.evaluate(() => fixture.read().turn), 1);
    await page.mouse.move(200, 300);
    await page.mouse.down();
    await page.mouse.move(200, 380, { steps: 4 });
    await page.mouse.up();
    const drag = await page.evaluate(() => fixture.drag);
    assert.equal(drag.x, 80);
    assert.equal(Math.abs(drag.y), 0);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(
      () => fixture.read().width === 844 && fixture.read().turn === 0,
    );
    await page.touchscreen.tap(535, 105);
    assert.equal(await page.evaluate(() => fixture.clicks), 2);
    assert.equal(
      await page.evaluate(() => document.querySelector("main").style.transform),
      "",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => fixture.read().turn === 1);
    await page.touchscreen.tap(285, 535);
    assert.equal(await page.evaluate(() => fixture.clicks), 3);
    await page.evaluate(() => fixture.controller.setLandscape(false));
    assert.equal(await page.evaluate(() => fixture.read().turn), 0);
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
});
