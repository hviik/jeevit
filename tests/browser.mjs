import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const browser = await chromium.launch();
const page = await browser.newPage({ reducedMotion: "reduce" });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (e) => {
  if (e.type() === "error") errors.push(e.text());
});
page.setDefaultTimeout(4500);
mkdirSync("output/playwright", { recursive: true });
const key = (k) => page.keyboard.press(k);
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(240);
  await page.screenshot({ path: "output/playwright/" + name + ".png" });
};
await page.goto("http://127.0.0.1:5173");
await page.waitForSelector(".analysis");
await page.addScriptTag({
  path: createRequire(import.meta.url).resolve("axe-core/axe.min.js"),
});
for (const width of [1440, 1024]) {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 768 });
  for (const theme of ["light", "dark"]) {
    for (const [i, view] of ["inbox", "today", "evaluation"].entries()) {
      await key(String(i + 1));
      await shot(view + "-" + width + "-" + theme);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      if (width === 1440) {
        const audit = await page.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: ["wcag2a", "wcag2aa", "wcag21aa"],
            })
          ).violations.map((v) => [
            v.id,
            v.nodes[0].target,
            v.nodes[0].failureSummary,
          ]),
        );
        console.log(theme, view, audit);
        errors.push(...audit);
      }
    }
    await key("t");
  }
}
await key("1");
await page.locator(".row.chosen").focus();
await key("j");
assert.match(await page.locator(".controls").innerText(), /E-10/);
await key("k");
await key("Control+k");
await page.waitForSelector("[cmdk-input]");
await shot("commands");
await key("Escape");
await page.waitForTimeout(120);
assert(
  await page
    .locator(".row.chosen")
    .evaluate((e) => e === document.activeElement),
);
await key("?");
await shot("shortcuts");
await key("Escape");
await key("/");
await page.keyboard.type("zzNoMatch");
await shot("no-results");
await key("Escape");
await page.locator(".row").nth(1).click();
assert.equal(await page.locator(".draft").count(), 0);
await shot("quarantine");
await page.locator(".row").nth(4).click();
await key("d");
await shot("draft");
await key("Escape");
await key("e");
await page.getByLabel("Cash fee").fill("INR 115000");
await page.route("**/api/override/*", (route) =>
  route.fulfill({ status: 200, body: "invalid response" }),
);
await page.getByText("Save changes").click();
await page.getByText(/Previous values restored/).waitFor();
assert.match(await page.locator("#fact-amount").innerText(), /1,00,000/);
await shot("rollback");
await page.route("**/api/inbox", async (route) => {
  const res = await route.fetch();
  const body = await res.json();
  body.inputs.find((x) => x.m.id === "E-11").review = "Invalid response format";
  await route.fulfill({ json: body });
});
await page.reload();
await page.getByText(/Invalid response format/).waitFor();
await shot("needs-review");
await page.unroute("**/api/inbox");
await page.setViewportSize({ width: 512, height: 384 });
await page.reload();
await page.waitForSelector(".analysis");
await shot("zoom-200");
assert(await page.locator(".scroll").evaluate((x) => x.clientHeight >= 120));
await page.locator(".row.chosen").click();
await page.getByRole("button", { name: "Show cash fee in email" }).focus();
await key("s");
await page.locator('.source-tint[data-source~="amount"]').waitFor();
assert(
  await page.evaluate(() =>
    [
      document.documentElement,
      ...document.querySelectorAll("article,.mailbox,header"),
    ].every((x) => x.scrollWidth <= x.clientWidth + 1),
  ),
);
await browser.close();
assert.deepEqual(errors, []);
