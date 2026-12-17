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
await page.waitForSelector(".summary-ready");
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
let processed = false;
await page.route("**/api/inbox", async (route) => {
  const res = await route.fetch();
  const body = await res.json();
  const snapMeal = body.inputs.find((x) => x.m.id === "E-12");
  snapMeal.version = processed ? 1 : undefined;
  // Pin the overlapping passages and focus order for both local and model runs.
  snapMeal.raw.quotes.contact = "Riya";
  snapMeal.raw.quotes.request = "we need 1 Instagram reel";
  await route.fulfill({ json: body });
});
await page.route("**/api/triage/E-12", (route) => {
  processed = true;
  return route.fulfill({
    json: { running: false, done: 1, cached: 0, review: 0, calls: 0 },
  });
});
await page.reload();
// E-12 has overlapping deliverables and requested-action quotes.
const openSnapMeal = () =>
  page.locator(".row").filter({ hasText: "Reel needed ASAP" }).click();
await openSnapMeal();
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
const colors = (span) => {
  const { backgroundColor, textDecorationColor } = getComputedStyle(span);
  return [backgroundColor, textDecorationColor];
};
const transparent = "rgba(0, 0, 0, 0)";
const amount = passage("amount");
const underlineColor = (strength) =>
  amount.evaluate((span, percent) => {
    const probe = document.createElement("span");
    probe.style.color = `color-mix(in srgb, var(--green) ${percent}%, transparent)`;
    span.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, strength);
const restingColors = async () => [transparent, await underlineColor(60)];
const finishTransitions = (locator) =>
  locator.evaluate((e) =>
    Promise.all(
      e.getAnimations({ subtree: true }).map((animation) => animation.finished),
    ),
  );

assert.deepEqual(await amount.evaluate(colors), [transparent, transparent]);
await page.getByRole("button", { name: "Rerun email", exact: true }).click();
await page.locator("article.processed-evidence").waitFor();
const refreshStatus = pane.locator(
  ".rerun-action [role=status] .triage-notice",
);
await refreshStatus.filter({ hasText: "Analysis refreshed." }).waitFor();
assert.equal(await page.locator(".triage-action .triage-notice").count(), 0);
await finishTransitions(amount);
assert.deepEqual(await amount.evaluate(colors), await restingColors());
await page.reload();
await openSnapMeal();
await amount.waitFor();
assert.equal(
  await pane
    .locator(".body")
    .evaluate((e) => getComputedStyle(e).textDecorationLine),
  "none",
);

await pane.evaluate((e) => {
  e.addEventListener("transitionrun", (event) => {
    if (window.evidenceTransitions && event.target.matches(".evidence")) {
      window.evidenceTransitions.push({
        source: event.target.dataset.source,
        property: event.propertyName,
        duration: getComputedStyle(event.target).transitionDuration,
        start: event.timeStamp,
      });
    }
  });
});
for (const theme of ["light", "dark"]) {
  if (
    (await page
      .locator("html")
      .evaluate((html) => html.classList.contains("dark"))) !==
    (theme === "dark")
  ) {
    await key("t");
  }
  await finishTransitions(pane);
  assert.deepEqual(await amount.evaluate(colors), await restingColors());
  await field("amount").hover();
  await tinted("amount").waitFor();
  await finishTransitions(amount);
  assert.equal(await pane.evaluate((e) => e.scrollTop), 0);
  const shown = await amount.evaluate((span) => {
    const style = getComputedStyle(span);
    return [
      style.textDecorationLine,
      style.textDecorationStyle,
      style.textUnderlineOffset,
      style.textDecorationColor,
    ];
  });
  assert.deepEqual(shown, [
    "underline",
    "dotted",
    "4px",
    await underlineColor(85),
  ]);

  await page.evaluate(() => {
    window.evidenceTransitions = [];
  });
  await field("request").hover();
  assert.equal(await tinted("amount").count(), 1);
  await tinted("request").first().waitFor();
  await page.waitForFunction(() => window.evidenceTransitions.length >= 6);
  const transitions = await page.evaluate(() => {
    const events = window.evidenceTransitions;
    window.evidenceTransitions = null;
    return events;
  });
  const properties = ["background-color", "text-decoration-color"];
  for (const [source, duration] of [
    ["amount", "0.25s"],
    ["request", "0.18s"],
  ]) {
    const events = transitions.filter((event) => event.source === source);
    assert.deepEqual(events.map((event) => event.property).sort(), properties);
    assert(events.every((event) => event.duration === duration));
  }
  assert(
    Math.max(...transitions.map((event) => event.start)) -
      Math.min(...transitions.map((event) => event.start)) <=
      17,
  );
  await finishTransitions(pane);
  assert.deepEqual(await amount.evaluate(colors), await restingColors());
  assert(
    (await tinted("request").first().evaluate(colors)).every(
      (color) => color !== transparent,
    ),
  );
  if (theme === "light") {
    await page.mouse.move(1, 1);
    await tinted("request").first().waitFor({ state: "detached" });
  }
}
await field("deliverables").hover();
const shared = pane.locator(
  '[data-source~="request"][data-source~="deliverables"]',
);
const sharedColors = await shared.evaluate(colors);
await page.waitForFunction(
  () => !document.querySelector('.source-tint[data-source="request"]'),
);
assert.deepEqual(await shared.evaluate(colors), sharedColors);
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
    assert(
      (await tinted("amount").evaluate(colors)).every(
        (color) => color !== transparent,
      ),
    );
    assert.equal(
      await tinted("amount").evaluate(
        (span) => getComputedStyle(span).transitionProperty,
      ),
      "none",
    );
    await page.mouse.move(1, 1);
    await tinted("amount").waitFor({ state: "detached" });
    assert.deepEqual(await amount.evaluate(colors), await restingColors());
  }
}
await page.unroute("**/api/inbox");
await page.unroute("**/api/triage/E-12");
await page.setViewportSize({ width: 512, height: 384 });
await page.reload();
await page.waitForSelector(".summary-ready");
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
// Keep the email readable while its summary loads, fails, and recovers.
await page.setViewportSize({ width: 1440, height: 900 });
const pendingInbox = Promise.withResolvers();
await page.route(
  "**/api/inbox",
  async (route) => {
    await pendingInbox.promise;
    await route.fulfill({ body: "invalid response" });
  },
  { times: 1 },
);
await page.reload();
await page.locator(".summary-placeholder").waitFor();
assert(await page.locator(".body").isVisible());
assert.equal(await page.locator(".triage-notice").count(), 0);
await shot("loading-summary");
pendingInbox.resolve();
await page.locator(".summary-error").waitFor();
assert.equal(await page.locator(".summary-placeholder").count(), 0);
await page.getByRole("button", { name: "Retry" }).click();
await field("amount").waitFor();

const rerun = Promise.withResolvers();
const result = {
  running: false,
  done: 15,
  total: 15,
  cached: 0,
  review: 0,
  calls: 0,
};
await page.route("**/api/triage/E-11", async (route) => {
  await rerun.promise;
  await route.fulfill({ json: { ...result, done: 1, total: 1 } });
});
await page.getByRole("button", { name: "Rerun email" }).click();
await page.getByText("Updating", { exact: true }).waitFor();
assert(await pane.locator(".rerun-action .spinner").isVisible());
assert(await field("amount").isVisible());
await key("j");
assert.equal(await page.locator(".summary-progress").count(), 0);
rerun.resolve();
await page.waitForSelector(".rerun-action button:enabled");
assert.equal(await refreshStatus.count(), 0);
await page.route("**/api/triage/E-10", (route) =>
  route.fulfill({ body: "invalid response" }),
);
await key("Shift+R");
await refreshStatus.filter({ hasText: "Refresh failed. Try again." }).waitFor();

const run = page.locator(".triage-action button");
const notice = page.locator(".triage-notice");
const firstRun = Promise.withResolvers();
await page.route("**/api/triage", async (route) => {
  await firstRun.promise;
  await route.fulfill({ json: result });
});
const before = await run.boundingBox();
await run.click();
await page.getByText("Running…", { exact: true }).waitFor();
assert.deepEqual(await run.boundingBox(), before);
assert(await page.locator(".summary-progress").isVisible());
firstRun.resolve();
await notice.filter({ hasText: "Triage complete." }).waitFor();
result.cached = result.total;
await run.click();
await notice.filter({ hasText: "Triage has already been run." }).waitFor();
await shot("triage-cached");
await page.setViewportSize({ width: 390, height: 800 });
await key("r");
await notice.filter({ hasText: "already been run" }).waitFor();
const box = await notice.boundingBox();
assert(box.x >= 0 && box.x + box.width <= 390);
assert.equal(await notice.count(), 1);
await notice.waitFor({ state: "detached" });
result.cached--;
await key("Control+k");
await page.locator("[cmdk-item]").filter({ hasText: "Run triage" }).click();
await notice.filter({ hasText: "1 new email processed." }).waitFor();
await page.route(
  "**/api/inbox",
  (route) => route.fulfill({ body: "invalid response" }),
  { times: 1 },
);
result.error = "Triage failed.";
await run.click();
await notice.filter({ hasText: "Triage failed. Try again." }).waitFor();
await page.locator(".summary-error").waitFor();
assert(await page.locator(".summary-ready").isVisible());
await page.getByRole("button", { name: "Retry" }).click();
await page.locator(".summary-error").waitFor({ state: "detached" });
// Never clear the developer's database when running browser tests.
let resets = 0;
await page.route("**/api/triage/reset", (route) => {
  resets++;
  return route.fulfill({ json: { reset: true } });
});
const reset = page.locator(".reset-trigger");
await reset.click();
await page.getByRole("button", { name: "Cancel" }).click();
assert.equal(resets, 0);
assert(await page.locator(".summary-ready").isVisible());
await reset.click();
await page
  .getByRole("dialog")
  .getByRole("button", { name: "Reset triage" })
  .click();
await page.getByText("Ready for triage").waitFor();
assert.equal(resets, 1);
assert.equal(await page.locator(".signal, .summary-ready").count(), 0);
assert.equal(await page.locator(".row").count(), 15);
assert(await page.locator(".body").isVisible());
await browser.close();
assert.deepEqual(errors, []);
