import assert from "node:assert/strict";
import { test } from "node:test";
import { browserInbox } from "../src/browserInbox.ts";
import type { Input } from "../shared/deals.ts";
import type { Store } from "../server/store.ts";

test("the static deployment runs triage and keeps decisions and corrections in browser storage", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  const call = (route: string, body?: object) =>
    browserInbox(route, body, storage);
  const inputs = () => (call("inbox") as { inputs: Input[] }).inputs;
  const triage = (route: string) => call(route, {}) as Store["progress"];
  const email = () => inputs().find((input) => input.m.id === "E-11")!;

  assert.equal((call("progress") as Store["progress"]).running, false);
  assert.equal(email().version, undefined);
  const first = triage("triage");
  assert.equal(first.done, inputs().length);
  assert.equal(first.cached, 0);
  assert.equal(triage("triage").cached, first.done);

  const version = email().version!;
  assert.equal(triage("triage/E-11").done, 1);
  assert(email().version! > version);
  call("override/E-11", { amount: "INR 115000" });
  assert.equal(email().changes?.amount, "INR 115000");
  const report = call("eval", {}) as { total: number; correct: number };
  assert.equal(report.correct, report.total);
  assert.equal(report.total, first.done);
  assert.equal(data.size, 2);
  call("override/E-11", {});
  assert.deepEqual(email().changes, {});
  call("override/E-11", { amount: "INR 115000" });
  data.set("draft:E-11", "keep");
  call("triage/reset", {});
  assert.deepEqual([...data], [["draft:E-11", "keep"]]);
  assert.equal(email().changes, undefined);
  assert.equal(email().version, undefined);
  assert.equal(triage("triage").cached, 0);
  assert.equal(triage("triage").cached, first.done);
});
