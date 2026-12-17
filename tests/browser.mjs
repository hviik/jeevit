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
await page.setViewportSize({ width: 1440, height: 1100 });
await page.emulateMedia({ reducedMotion: "no-preference" });
await page.reload();
// E-12 has overlapping deliverables and requested-action quotes.
await page.locator(".row").filter({ hasText: "Reel needed ASAP" }).click();
const pane = page.locator("article");
const field = (name) => page.locator(`#fact-${name}`);
const passage = (name) => pane.locator(`[data-source~="${name}"]`);
const tinted = (name) => pane.locator(`.source-tint[data-source~="${name}"]`);
await field("amount").waitFor();
assert.match(await pane.locator(".controls").innerText(), /E-12/);
assert.equal(
  await page.getByRole("button", { name: "Show sources" }).count(),
  0,
);
await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
const copies = [
  [
    "Copy email",
    /^From: marketing@snapmeal\.in\nSubject: Reel needed ASAP\nDate: .+\n\nHi Riya,/,
  ],
  ["Copy sender email address", /^marketing@snapmeal\.in$/],
];
for (const [label, expected] of copies) {
  const button = page.getByRole("button", { name: label, exact: true });
  await button.click();
  await button
    .locator('[role="status"]')
    .filter({ hasText: "Copied" })
    .waitFor({ state: "attached" });
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied.replaceAll("\r\n", "\n"), expected);
}

// Send both positions in one browser task to keep the sweep under 100 ms.
await field("amount").evaluate((row) => {
  const { x, y } = row.getBoundingClientRect();
  row.dispatchEvent(
    new PointerEvent("pointermove", {
      bubbles: true,
      clientX: x + 5,
      clientY: y + 5,
    }),
  );
  document.body.dispatchEvent(
    new PointerEvent("pointermove", { bubbles: true, clientX: 1, clientY: 1 }),
  );
});
await page.waitForTimeout(130);
assert.equal(await pane.locator(".source-tint").count(), 0);
await field("amount").hover();
await tinted("amount").waitFor();
await passage("amount").evaluate((span) =>
  Promise.all(span.getAnimations().map((animation) => animation.finished)),
);
assert.equal(await pane.evaluate((e) => e.scrollTop), 0);

await pane.evaluate((e) => {
  window.evidenceTransitions = [];
  e.addEventListener("transitionrun", (event) => {
    if (event.target.matches(".evidence")) {
      window.evidenceTransitions.push({
        source: event.target.dataset.source,
        property: event.propertyName,
        duration: getComputedStyle(event.target).transitionDuration,
      });
    }
  });
});
await field("request").hover();
assert.equal(await tinted("amount").count(), 1);
await tinted("request").first().waitFor();
await page.waitForFunction(() => window.evidenceTransitions.length >= 3);
const transitions = await page.evaluate(() => window.evidenceTransitions);
assert.deepEqual(
  new Set(transitions.map(({ property }) => property)),
  new Set(["background-color"]),
);
assert(
  transitions.some(
    ({ source, duration }) => source === "amount" && duration === "0.25s",
  ),
);
assert(
  transitions.some(
    ({ source, duration }) => source === "request" && duration === "0.18s",
  ),
);
await pane.evaluate((e) =>
  Promise.all(
    e.getAnimations({ subtree: true }).map((animation) => animation.finished),
  ),
);
await field("deliverables").hover();
const shared = pane.locator(
  '[data-source~="request"][data-source~="deliverables"]',
);
const sharedColor = await shared.evaluate(
  (span) => getComputedStyle(span).backgroundColor,
);
await page.waitForFunction(
  () => !document.querySelector('.source-tint[data-source="request"]'),
);
assert.equal(
  await shared.evaluate((span) => getComputedStyle(span).backgroundColor),
  sharedColor,
);
assert.equal(await shared.evaluate((span) => span.getAnimations().length), 0);
await page.mouse.move(1, 1);
await field("contact").focus();
await key("Tab");
assert(await field("amount").evaluate((row) => row === document.activeElement));
await tinted("amount").waitFor();
await key("Escape");
await tinted("amount").waitFor({ state: "detached" });

await page.setViewportSize({ width: 1440, height: 510 });
for (const reducedMotion of ["no-preference", "reduce"]) {
  await page.emulateMedia({ reducedMotion });
  await page.mouse.move(1, 1);
  const { from, to } = await passage("amount").evaluate((span) => {
    const e = span.closest("article");
    const rect = span.getBoundingClientRect();
    const paneTop = e.getBoundingClientRect().top;
    const top = rect.top - paneTop + e.scrollTop;
    const bottom = top + rect.height;
    const to = Math.max(
      0,
      Math.min(
        (top + bottom - e.clientHeight) / 2,
        e.scrollHeight - e.clientHeight,
      ),
    );
    e.scrollTop = Math.ceil(bottom + 8);
    const originalScroll = e.scrollTo;
    e.scrollTo = function (options) {
      originalScroll.call(this, options);
      this.dataset.evidenceScroll = options.behavior;
      this.dataset.immediateScrollTop = this.scrollTop;
    };
    return { from: e.scrollTop, to };
  });
  await field("amount").hover();
  await tinted("amount").waitFor();
  const expected = reducedMotion === "reduce" ? "instant" : "smooth";
  assert.equal(await pane.getAttribute("data-evidence-scroll"), expected);
  const immediate = Number(
    await pane.getAttribute("data-immediate-scroll-top"),
  );
  assert(Math.abs(immediate - (expected === "instant" ? to : from)) <= 1);
  await page.waitForFunction(
    (target) =>
      Math.abs(document.querySelector("article").scrollTop - target) <= 1,
    to,
  );
  await page.waitForTimeout(130);
  assert.equal(await pane.locator(".source-tint").count(), 1);
  assert.equal(await tinted("amount").count(), 1);
  if (reducedMotion === "reduce") {
    assert.equal(
      await tinted("amount").evaluate(
        (span) => getComputedStyle(span).transitionProperty,
      ),
      "none",
    );
  }
}
await page.setViewportSize({ width: 512, height: 384 });
await page.reload();
await page.waitForSelector(".analysis");
await shot("zoom-200");
assert(await page.locator(".scroll").evaluate((x) => x.clientHeight >= 120));
await page.locator(".row.chosen").click();
await field("amount").focus();
await tinted("amount").waitFor();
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
