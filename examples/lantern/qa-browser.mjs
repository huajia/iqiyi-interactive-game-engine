import assert from "node:assert/strict";

const button = (page, name) => page.getByRole("button", { name, exact: true });
export async function ready(page) {
  await button(page, "把信交给园丁").waitFor();
  await button(page, "自己去敲门").waitFor();
}

// Check the visible result of the compiled game without importing debug state.
export const scenarios = [];
for (const [first, action, next, other, feedback, bridge] of [
  [
    "把信交给园丁",
    "交信",
    "请园丁开门",
    "出示手里的信",
    "园丁接过了信。",
    "她拿着信先跑到了灯塔。",
  ],
  [
    "自己去敲门",
    "敲门",
    "出示手里的信",
    "请园丁开门",
    "我攥着信，沿石阶跑上去。",
    "我先到了灯塔门前。",
  ],
]) {
  for (const last of [next, "回码头"]) {
    const name = first + " → " + last;
    scenarios.push({
      name,
      async run({ page, checkpoint }) {
        await button(page, first).click();
        await button(page, next).waitFor();
        assert.equal(await button(page, other).count(), 0);
        assert.equal(await page.locator("#event strong").textContent(), action);
        assert.ok(
          (await page.locator("#event").textContent()).includes(feedback),
        );
        assert.equal(await page.locator("#event span").textContent(), bridge);
        if (last === next) await checkpoint(first);
        await button(page, last).click();
        await button(page, "重新走一遍").waitFor();
        assert.equal(
          await page.locator("h1").textContent(),
          last === "回码头" ? "留到明天" : "赶上了",
        );
        await checkpoint(name);
        await button(page, "重新走一遍").click();
        await ready(page);
      },
    });
  }
}
