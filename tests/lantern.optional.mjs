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
        const [resting] = split.inferred;
        assert(!resting.extended);
        assert(resting.palm[0] < resting.elbow[0] && resting.elbow[0] < 192);
        assert(resting.palm[1] > resting.elbow[1]);
        assert(split.inferred[1].extended);
        assert.equal(split.warnings.length, 0);
        const still = await fs.readFile(split.out, "utf8");
        assert(!still.includes("<image"));
        assert(still.includes("rigby-2d"));
        const alignment = await page.evaluate(
          async ({ still, arms }) => {
            const { bindRiggedSvg } = await import("/src/rigby-svg.mjs");
            const model = bindRiggedSvg(still);
            const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
            const start = (name) =>
              model.bones().find((b) => b.name === name).start;
            let maxError = 0;
            for (const arm of arms) {
              const suffix = "_" + arm.side.toLowerCase();
              maxError = Math.max(
                maxError,
                dist(start("upperarm" + suffix), arm.shoulder),
                dist(start("forearm" + suffix), arm.elbow),
                dist(start("hand" + suffix), arm.wrist),
              );
            }
            for (let frame = 0; frame <= 32; frame++) {
              model.sample("招手", frame * 0.05);
              maxError = Math.max(
                maxError,
                dist(start("hand_r"), start("ik_hand_r")),
              );
            }
            return maxError;
          },
          { still, arms: split.inferred },
        );
        assert(
          alignment < 0.05,
          "Original joints and animated hand must match their targets: " +
            alignment,
        );
      }
      const posture = await page.evaluate(async () => {
        const { bindRiggedSvg } = await import("/src/rigby-svg.mjs");
        const { letterPose } = await import("./play.mjs");
        const results = [];
        for (const file of ["courier", "botanist"]) {
          const model = bindRiggedSvg(
            await (await fetch("./" + file + ".svg")).text(),
          );
          const joint = (name) =>
            model.bones().find((b) => b.name === name).start;
          const left = joint("hand_l"),
            right = joint("hand_r");
          let drift = 0,
            error = 0,
            fold = 0;
          for (const action of [
            null,
            "send",
            "show",
            "open",
            "keep",
            "leave",
          ]) {
            for (let i = 0; i <= 34; i++) {
              const t = i / 60;
              const offset = letterPose(1.5 + t, true, action, t);
              model.sample(null, 0, { ik_hand_r: offset });
              const [x, y] = joint("hand_r");
              const [u, v] = joint("hand_l");
              const sx = joint("upperarm_r")[0],
                ex = joint("forearm_r")[0];
              fold = Math.max(fold, sx - ex, ex - x);
              drift = Math.max(drift, Math.hypot(u - left[0], v - left[1]));
              error = Math.max(
                error,
                Math.hypot(x - right[0] - offset[0], y - right[1] - offset[1]),
              );
            }
          }
          model.sample(null, 0);
          const reset = joint("hand_r").every((v, i) => v === right[i]);
          let rejected = 0;
          for (const bad of [{ hand_r: [1, 2] }, { ik_hand_r: [NaN, 2] }]) {
            try {
              model.sample(null, 0, bad);
            } catch {
              rejected++;
            }
          }
          results.push({ file, drift, error, fold, reset, rejected });
        }
        return {
          results,
          rest: letterPose(3, false),
          wait: letterPose(2, true),
          transfer: letterPose(2, true, "send", 0.5),
        };
      });
      for (const m of posture.results) {
        assert(
          m.drift < 0.001 &&
            m.error < 0.1 &&
            m.fold === 0 &&
            m.reset &&
            m.rejected === 2,
          JSON.stringify(m),
        );
      }
      assert.deepEqual(posture.rest, [0, 0]);
      assert(
        posture.transfer[0] > posture.wait[0] + 12 &&
          posture.transfer[1] < posture.wait[1] - 20,
      );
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
