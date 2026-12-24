import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createPreviewServer } from "../tools/preview.mjs";
import { playwright } from "../tools/qa/dependencies.mjs";
import { browserQuality } from "../tools/qa/browser.mjs";

const launch = process.env.QA_TEST_BROWSER_CHANNEL
  ? { channel: process.env.QA_TEST_BROWSER_CHANNEL }
  : {};
test("landscape preview shows and blocks the host corner; automated QA reports covered controls", async () => {
  const root = fs.mkdtempSync(path.resolve("work/host-menu-preview-")),
    runtime = path.join(root, "runtime");
  fs.mkdirSync(runtime);
  let browser, server;
  try {
    const html =
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Corner check</title><style>html,body{margin:0;width:100%;height:100%;background:#d9efe7;font:18px system-ui}button{position:absolute;padding:8px}#covered{right:8px;top:8px;width:120px;height:36px}#safe{left:20px;bottom:20px}h1{margin:0;padding:65px 20px}</style><h1>Landscape interaction</h1><button id="covered">Covered</button><button id="safe">Play</button><script src="app.js"></script></html>';
    fs.writeFileSync(path.join(runtime, "index.html"), html);
    fs.writeFileSync(
      path.join(runtime, "app.js"),
      'window.coveredClicks=0;window.safeClicks=0;document.querySelector("#covered").onclick=()=>window.coveredClicks++;document.querySelector("#safe").onclick=()=>window.safeClicks++;',
    );
    server = createPreviewServer({ runtimes: [{ runtime }], port: 0 });
    const base = await server.start();
    browser = await playwright().chromium.launch({ headless: true, ...launch });
    const page = await browser.newPage({
        viewport: { width: 1360, height: 900 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "?mode=official-landscape&size=390x844");
    const panel = page.frameLocator("#preview"),
      work = panel.frameLocator("iframe.app-preview-phone__iframe");
    await work.locator("#safe").waitFor();
    await page.waitForFunction(() =>
      document.querySelector("#status").textContent.includes("已载入"),
    );
    assert.equal(await page.locator("#dimensions").textContent(), "844 × 390");
    assert.equal(
      await page
        .getByRole("button", { name: "▭ 横屏", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    const reserved = await panel
      .locator("#host-menu-occlusion")
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
    assert.deepEqual(reserved, { x: 696, y: 0, width: 148, height: 58 });
    assert.deepEqual(
      await work
        .locator("html")
        .evaluate(() => ({ width: innerWidth, height: innerHeight })),
      { width: 844, height: 390 },
    );
    const covered = await work.locator("#covered").boundingBox();
    await page.mouse.click(
      covered.x + covered.width / 2,
      covered.y + covered.height / 2,
    );
    assert.equal(
      await work.locator("body").evaluate(() => window.coveredClicks),
      0,
    );
    await work.locator("#safe").click();
    assert.equal(
      await work.locator("body").evaluate(() => window.safeClicks),
      1,
    );
    await page.locator("#size").selectOption("820x1180");
    await page.waitForFunction(
      () => document.querySelector("#dimensions").textContent === "1180 × 820",
    );
    await panel.locator("#host-menu-occlusion").waitFor();
    assert.equal(
      await panel
        .locator("#host-menu-occlusion")
        .evaluate((el) => el.getBoundingClientRect().right),
      1180,
    );
    const output = path.resolve("work/platform-upgrade-20261224");
    fs.mkdirSync(output, { recursive: true });
    await page.screenshot({
      path: path.join(output, "landscape-host-menu.png"),
    });
    assert.deepEqual(errors, []);
    const adapter = path.join(root, "adapter.mjs");
    fs.writeFileSync(
      adapter,
      'export async function ready(page){await page.locator("#safe").waitFor()}export async function profile(){}export const scenarios=[{name:"safe click",async run({page,checkpoint}){await page.locator("#safe").click();await checkpoint("played")}}];',
    );
    const report = await browserQuality({
      runtime,
      reportDir: path.join(root, "report"),
      adapter,
      viewports: [
        { width: 390, height: 844 },
        { width: 844, height: 390 },
        { width: 1180, height: 820 },
      ],
      hostContainers: ["official-landscape"],
      previewPage: true,
      trace: false,
      browser: launch,
    });
    assert.equal(report.runs.length, 2);
    assert.equal(report.runtimeStable, true);
    for (const run of report.runs) {
      assert.equal(run.hostContainer.simulation, true);
      assert.equal(run.hostContainer.officialPreviewCodeUsed, true);
      assert.deepEqual(run.applicationViewport, run.viewport);
      assert.ok(run.checkpoints.length >= 2, JSON.stringify(run.findings));
      assert.ok(
        run.checkpoints.every((c) =>
          c.layout.hostMenuOcclusion.blockedControls.some(
            (row) => row.id === "covered",
          ),
        ),
      );
      assert.ok(
        run.checkpoints.every((c) =>
          c.layout.findings.some((row) => row.code === "HOST_MENU_OCCLUSION"),
        ),
      );
    }
    fs.writeFileSync(
      path.join(output, "landscape-host-menu.json"),
      JSON.stringify(
        {
          passed: true,
          reserved,
          inputBlocked: true,
          runs: report.runs.map((run) => ({
            viewport: run.viewport,
            host: run.hostContainer,
            covered: run.checkpoints[0].layout.hostMenuOcclusion,
          })),
        },
        null,
        2,
      ) + "\n",
    );
    assert.equal(
      fs.readFileSync(path.join(runtime, "index.html"), "utf8"),
      html,
    );
  } finally {
    await browser?.close();
    await server?.close();
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync("work"));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
