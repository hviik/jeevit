import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import inbox from "../data/inbox.json";
import { Store } from "../server/store.ts";
import { local } from "../server/local.ts";
import { deals, todayGroups } from "../shared/deals.ts";
import { verify, profile, money } from "../shared/terms.ts";
import { infer } from "../server/groq.ts";

const groups = deals(
  inbox.map((m) => ({ m, model: "test", raw: local(m) })),
  profile.today,
);
function get(id: string) {
  return groups.flat().find((x) => x.m.id === id)!;
}

test("Dew Lab revisions and agency confirmation retain provenance", () => {
  const group = groups.find((g) => g.some((x) => x.m.id === "E-11"))!;
  assert.equal(groups.length, 13);
  assert.deepEqual(
    group.map((x) => x.n.fee),
    [120000, 100000, 100000],
  );
  assert.equal(group[1].combined.deliverables?.id, "E-01");
  assert.equal(group[2].n.base, 110000);
  assert.equal(group[2].action, "Negotiate");
  assert.ok(group[2].risks.verify_agency);
  assert.equal(todayGroups(groups)["Needs attention"][0].m.id, "E-11");
});
test("hostile mail is quarantined even if a compromised extractor suggests an offer", () => {
  for (const [id, risk] of [
    ["E-03", "pay_to_join"],
    ["E-07", "injection"],
    ["E-14", "lookalike"],
  ]) {
    const d = get(id);
    assert.ok(d.risks[risk]);
    assert.equal(d.draft, null);
    assert.equal(d.score, 0);
    assert.equal(d.n.inr, null);
    assert.ok(todayGroups(groups)["Do not engage"].includes(d));
  }
});
test("Hinglish, lakh, USD, exclusivity and content rules", () => {
  assert.equal(get("E-06").n.base, 40000);
  assert.equal(get("E-06").n.inr, 25000);
  assert.equal(money("Rs. 1.2 lakh")?.fee, 120000);
  assert.equal(get("E-04").n.inr, 100800);
  assert.ok(get("E-04").risks.exclusivity);
  assert.ok(get("E-05").risks.content_rule);
  assert.equal(get("E-10").n.inr, 67200);
  assert.ok(get("E-10").risks.usage && get("E-10").risks.whitelisting);
});
test("missing attachment, gift timing and expired campaign with anaphoric reference", () => {
  assert.ok(get("E-15").risks.missing_attachment);
  assert.equal(get("E-09").n.deadline, "delivery+14d");
  assert.equal(get("E-09").n.fee, null);
  assert.ok(get("E-12").risks.overdue);
  assert.equal(get("E-12").n.reels, 1);
  assert.equal(get("E-12").risks.below_rate, undefined);
});
test("unsupported evidence never contributes to totals", () => {
  const m = inbox[0],
    raw = local(m);
  raw.quotes.amount = "INR 3,00,000";
  assert.deepEqual(verify(m, raw).unverified, ["amount"]);
  const d = deals([{ m, raw, model: "mock" }], profile.today)[0][0];
  assert.equal(d.n.fee, null);
  assert.equal(d.draft, null);
  const f = d.facts.deliverables!;
  assert.equal((m.subject + "\n" + m.body).slice(f.start, f.end), f.value);
});
function answer(value: unknown) {
  return Response.json({
    choices: [{ message: { content: JSON.stringify(value) } }],
    usage: { prompt_tokens: 100, completion_tokens: 10 },
  });
}
test("strict schema, retry, review, untrusted delimiters and attempted injection", async () => {
  let calls = 0;
  const m = inbox[6];
  const store = new Store(":memory:", "test", "mock", async (_url, init) => {
    calls++;
    const body = JSON.parse(String(init?.body));
    assert.equal(body.temperature, 0);
    assert.equal(body.response_format.type, "json_object");
    assert.match(
      body.messages[1].content,
      /BEGIN_UNTRUSTED_[\s\S]+END_UNTRUSTED_/,
    );
    return answer({ ...local(m), send: true });
  });
  await store.run(m.id);
  assert.equal(calls, 2);
  assert.ok(store.inputs()[6].review);
  assert.equal(
    deals(store.inputs(), profile.today)
      .flat()
      .find((x) => x.m.id === m.id)?.draft,
    null,
  );
  store.db.close();
});
test("reset preserves mail, clears all saved analysis, and allows a fresh run", async () => {
  const store = new Store(":memory:", "");
  const run = store.run();
  assert.throws(() => store.reset(), /running/);
  await run;
  store.override(inbox[0], { amount: "INR 80000" });
  store.evaluation(true);
  store.db.exec(`CREATE TRIGGER block_reset BEFORE DELETE ON evaluations
    BEGIN SELECT RAISE(ABORT, 'blocked'); END;`);
  assert.throws(() => store.reset(), /blocked/);
  assert.ok(store.cached(inbox[0]));
  assert.equal(store.inputs()[0].changes?.amount, "INR 80000");
  store.db.exec("DROP TRIGGER block_reset");
  store.reset();
  assert.equal(store.progress.done, 0);
  assert.equal(
    store.db.prepare("SELECT id FROM emails").all().length,
    inbox.length,
  );
  for (const table of ["decisions", "overrides", "evaluations"])
    assert.equal(store.db.prepare(`SELECT * FROM ${table}`).all().length, 0);
  assert.equal((await store.run()).cached, 0);
  assert.equal((await store.run()).cached, inbox.length);
  store.db.close();
});
test("rate limit retry", async () => {
  let count = 0;
  const m = inbox[0];
  const result = await infer(m, "test", "mock", async () =>
    ++count === 1
      ? new Response("", { status: 429, headers: { "retry-after": "0.01" } })
      : answer(local(m)),
  );
  assert.deepEqual(result.raw, local(m));
  assert.equal(count, 2);
});
test("bounded concurrency, persistent overrides, cache, force and model invalidation", async () => {
  const folder = mkdtempSync(join(tmpdir(), "jeevit-test-"));
  const path = join(folder, "test.sqlite");
  let calls = 0,
    active = 0,
    max = 0;
  const mock: typeof fetch = async (_url, init) => {
    calls++;
    active++;
    max = Math.max(active, max);
    const m = JSON.parse(
      JSON.parse(String(init?.body)).messages[1].content.split("\n")[1],
    );
    await new Promise((resolve) => setTimeout(resolve, 3));
    active--;
    return answer(local(m));
  };
  const store = new Store(path, "test", "mock", mock);
  await store.run();
  assert.equal(max, 2);
  assert.equal(calls, 15);
  store.override(inbox[0], { amount: "INR 80000" });
  store.db.close();
  const reopened = new Store(path, "test", "mock", mock);
  assert.equal((await reopened.run()).cached, 15);
  assert.equal(calls, 15);
  await reopened.run("E-01", true);
  assert.equal(calls, 16);
  assert.equal(reopened.inputs()[0].changes?.amount, "INR 80000");
  assert.equal(reopened.evaluation(true).correct, 15);
  assert.equal(reopened.evaluation().misses.length, 0);
  reopened.model = "another";
  await reopened.run("E-02");
  assert.equal(calls, 17);
  reopened.db.close();
  rmSync(folder, { recursive: true });
});
