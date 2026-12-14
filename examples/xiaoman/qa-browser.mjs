import assert from "node:assert/strict";

async function waitForScene(page, phase) {
  await page.waitForFunction(
    (name) =>
      window.__nightStatus?.phase === name && window.__nightStatus.tapReady,
    phase,
    { timeout: 10000 },
  );
}
export async function ready(page) {
  await page.locator('canvas[role="application"]').waitFor();
  await waitForScene(page, "first");
}
async function tap(page, x, y) {
  const canvas = page.locator('canvas[role="application"]');
  // The official preview scales the entire nested frame. Use physical
  // positions in the outer page, including that scale and its letterbox.
  const rect = await canvas.boundingBox();
  assert.ok(rect);
  await page.mouse.click(rect.x + rect.width * x, rect.y + rect.height * y);
}
export const scenarios = [
  { name: "准睡后小橘帮忙", first: 0, prop: "挂我门上", ending: "无声客栈" },
  {
    name: "扣鸡腿后小橘拿出罚单",
    first: 1,
    prop: "我认罚",
    ending: "深夜食堂",
  },
].map(({ name, first, prop, ending }) => ({
  name,
  async run({ page, checkpoint }) {
    await ready(page);
    await tap(page, first ? 0.73 : 0.27, 0.625);
    await waitForScene(page, "sweep");
    for (let i = 0; i < 3; i++) await tap(page, 0.5, 0.869);
    await waitForScene(page, "nap");
    const canvas = page.locator('canvas[role="application"]');
    assert.ok((await canvas.getAttribute("aria-label")).includes(prop));
    await checkpoint(name);
    await tap(page, 0.27, 0.625);
    await waitForScene(page, "again");
    await tap(page, 0.27, 0.625);
    await waitForScene(page, "end");
    assert.ok((await canvas.getAttribute("aria-label")).includes(ending));
    await checkpoint(ending);
    await tap(page, 0.73, 0.81);
    await ready(page);
  },
}));
