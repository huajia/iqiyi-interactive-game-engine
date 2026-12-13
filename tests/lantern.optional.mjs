import test from "node:test";
import assert from "node:assert/strict";
import { playwright } from "../tools/qa/dependencies.mjs";
import { story, start } from "../examples/lantern/story.mjs";
import { checkStory } from "../src/story-flow.mjs";
import { exportActor } from "../tools/paper-actor.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
test(
  "read one SVG, export a new one and play all routes in the browser",
  { timeout: 90000 },
  async () => {
    const temp = await fs.mkdtemp(path.join(root, "work/lantern-test-"));
    const browser = await playwright().chromium.launch({
      headless: true,
      channel: process.env.QA_TEST_BROWSER_CHANNEL || undefined,
    });
    try {
      const actor = await exportActor(path.join(temp, "solo.svg"));
      assert.deepEqual(await fs.readdir(temp), ["solo.svg"]);
      assert.equal(actor.ik.length, 4);
      await assert.rejects(exportActor(actor.out), /new SVG/);
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url()),
          name = url.pathname.slice(1);
        if (
          url.hostname !== "localhost" ||
          !/^(src|examples\/lantern|vendor\/rigby2d-0\.5\.0)\//.test(name)
        )
          return route.abort();
        const type = name.endsWith(".svg")
          ? "image/svg+xml"
          : name.endsWith(".html")
            ? "text/html"
            : "text/javascript";
        return route.fulfill({
          contentType: type + "; charset=utf-8",
          body: await fs.readFile(path.join(root, name)),
        });
      });
      await page.goto("http://localhost/examples/lantern/index.html");
      await page.getByText("把信交给园丁").waitFor();
      const metrics = await page.evaluate(
        async (source) => {
          const { bindRiggedSvg } = await import("/src/rigby-svg.mjs");
          const model = bindRiggedSvg(source);
          const canvas = document.createElement("canvas");
          canvas.width = 256;
          canvas.height = 288;
          const ctx = canvas.getContext("2d");
          const frames = new Set();
          let seams = 0;
          const image = new Image();
          image.src =
            "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
          await image.decode();
          ctx.drawImage(image, 0, 0);
          const reference = ctx.getImageData(0, 0, 256, 288).data;
          let difference = 0;
          for (let frame = 0; frame <= 16; frame++) {
            if (frame) model.sample("招手", frame / 10);
            ctx.clearRect(0, 0, 256, 288);
            for (const p of model.art.parts) {
              ctx.fillStyle = p.fill;
              ctx.fill(p.path, p.rule);
            }
            const pixels = ctx.getImageData(0, 0, 256, 288).data;
            if (!frame)
              for (let i = 0; i < pixels.length; i++)
                difference += Math.abs(pixels[i] - reference[i]);
            for (const b of model
              .bones()
              .filter((b) => /^(upperarm|forearm)_/.test(b.name))) {
              const [x, y] = b.start.map(Math.round);
              for (let j = -1; j <= 1; j++)
                for (let k = -1; k <= 1; k++) {
                  const i = ((y + j) * 256 + x + k) * 4;
                  if (
                    pixels[i + 3] < 180 ||
                    Math.abs(pixels[i] - 57) +
                      Math.abs(pixels[i + 1] - 40) +
                      Math.abs(pixels[i + 2] - 59) <
                      8
                  )
                    seams++;
                }
            }
            frames.add(canvas.toDataURL());
          }
          return {
            frames: frames.size,
            seams,
            difference: difference / reference.length,
          };
        },
        await fs.readFile(actor.out, "utf8"),
      );
      assert(metrics.frames > 6);
      assert(metrics.difference < 2, JSON.stringify(metrics));
      assert.equal(metrics.seams, 0, JSON.stringify(metrics));
      if (process.env.QA_TEST_RASTER === "1") {
        const split = await exportActor(path.join(temp, "inferred.svg"), {
          raster: path.join(root, "examples/lantern/flat.png"),
        });
        assert.equal(split.layers, 12);
        assert.equal(split.ik.length, 4);
        assert.equal(split.inferred.length, 2);
        assert(split.inferred[1].extended);
        assert.equal(split.warnings.length, 0);
        const still = await fs.readFile(split.out, "utf8");
        assert(!still.includes("<image"));
        assert(still.includes("rigby-2d"));
      }
      const snapshot = () =>
        page.evaluate(async () => (await import("./play.mjs")).readPlayback());
      for (const first of ["把信交给园丁", "自己去敲门"]) {
        for (const last of [
          first.startsWith("把") ? "请园丁开门" : "出示手里的信",
          "回码头",
        ]) {
          await page.getByRole("button", { name: first }).click();
          await page.getByRole("button", { name: last }).click();
          await page.getByRole("button", { name: "重新走一遍" }).waitFor();
          assert.equal(
            (await snapshot()).state.node,
            last === "回码头" ? "late" : "lit",
          );
          await page.getByRole("button", { name: "重新走一遍" }).click();
        }
      }
      await page.getByText("把信交给园丁").waitFor();
      const audit = checkStory(story, start, {
        observations: (await snapshot()).observations,
      });
      assert.equal(audit.passed, true, JSON.stringify(audit.findings));
      assert.equal(audit.routes.length, 6);
      assert.deepEqual(errors, []);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    } finally {
      await browser.close();
      if (
        path.dirname(temp) === path.join(root, "work") &&
        path.basename(temp).startsWith("lantern-test-")
      )
        await fs.rm(temp, { recursive: true, force: true });
    }
  },
);
